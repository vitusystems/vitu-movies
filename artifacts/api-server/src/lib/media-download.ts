import { createWriteStream } from "node:fs";
import { truncate, writeFile } from "node:fs/promises";
import { Transform, type Readable, type Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

export interface ObjectRange {
  body: Readable;
  contentLength?: number;
  contentRange?: string;
}

export interface RangedDownloadOptions {
  destination: string;
  totalBytes: number;
  initialBytes?: Buffer;
  readRange: (range: string, signal: AbortSignal) => Promise<ObjectRange>;
  onProgress: (downloadedBytes: number, totalBytes: number) => Promise<void>;
  onRangeDownloaded?: (range: { start: number; end: number; totalBytes: number; bytes: Buffer }) => Promise<void>;
  onRetry?: (offset: number, attempt: number, error: unknown) => void;
  chunkSize?: number;
  maxAttempts?: number;
  idleTimeoutMs?: number;
  signal?: AbortSignal;
}

const DEFAULT_CHUNK_SIZE = 32 * 1024 * 1024;
const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_IDLE_TIMEOUT_MS = 90 * 1000;

export async function downloadObjectInRanges(options: RangedDownloadOptions): Promise<void> {
  const {
    destination,
    totalBytes,
    initialBytes,
    readRange,
    onProgress,
    onRangeDownloaded,
    onRetry,
    chunkSize = DEFAULT_CHUNK_SIZE,
    maxAttempts = DEFAULT_MAX_ATTEMPTS,
    idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
    signal,
  } = options;

  if (!Number.isSafeInteger(totalBytes) || totalBytes <= 0) {
    throw new Error("Source video has no valid content length");
  }
  if (initialBytes && initialBytes.length > totalBytes) {
    throw new Error("Initial source bytes exceed the source content length");
  }
  if (!Number.isSafeInteger(chunkSize) || chunkSize <= 0) {
    throw new Error("Source video range size must be a positive integer");
  }
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts <= 0) {
    throw new Error("Source video retry limit must be a positive integer");
  }

  throwIfAborted(signal);
  await writeFile(destination, initialBytes ?? new Uint8Array());
  let downloadedBytes = initialBytes?.length ?? 0;
  if (downloadedBytes > 0) {
    await onRangeDownloaded?.({
      start: 0,
      end: downloadedBytes - 1,
      totalBytes,
      bytes: initialBytes!,
    });
    await onProgress(downloadedBytes, totalBytes);
  }

  while (downloadedBytes < totalBytes) {
    throwIfAborted(signal);
    const rangeStart = downloadedBytes;
    const rangeEnd = Math.min(totalBytes - 1, rangeStart + chunkSize - 1);
    const expectedLength = rangeEnd - rangeStart + 1;
    const range = `bytes=${rangeStart}-${rangeEnd}`;
    let completed = false;
    let verifiedRangeBytes: Buffer | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      let body: Readable | undefined;
      let idleTimer: ReturnType<typeof setTimeout> | undefined;
      let idleError: Error | undefined;
      let receivedBytes = 0;
      const rangeChunks: Buffer[] = [];
      const abortFromCaller = () => {
        const error = getAbortError(signal);
        controller.abort(error);
        body?.destroy(error);
      };
      signal?.addEventListener("abort", abortFromCaller, { once: true });
      if (signal?.aborted) abortFromCaller();

      const resetIdleTimer = () => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          idleError = new Error(`Source video range stalled at byte ${rangeStart}`);
          controller.abort(idleError);
          body?.destroy(idleError);
        }, idleTimeoutMs);
        idleTimer.unref?.();
      };

      resetIdleTimer();
      try {
        const response = await readRange(range, controller.signal);
        body = response.body;
        const contentRange = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(response.contentRange ?? "");
        if (
          !contentRange
          || Number(contentRange[1]) !== rangeStart
          || Number(contentRange[2]) !== rangeEnd
          || Number(contentRange[3]) !== totalBytes
        ) {
          throw new Error(`Wasabi returned an invalid content range for ${range}`);
        }
        if (response.contentLength !== undefined && response.contentLength !== expectedLength) {
          throw new Error(`Wasabi returned an unexpected content length for ${range}`);
        }

        const progress = new Transform({
          transform(chunk: Buffer, _encoding, callback) {
            receivedBytes += chunk.length;
            if (onRangeDownloaded) rangeChunks.push(Buffer.from(chunk));
            resetIdleTimer();
            callback(null, chunk);
          },
        });
        await pipeline(body, progress, createWriteStream(destination, { flags: "a" }));
        if (receivedBytes !== expectedLength) {
          throw new Error(`Source video range was incomplete at byte ${rangeStart}`);
        }

        if (onRangeDownloaded) verifiedRangeBytes = Buffer.concat(rangeChunks, expectedLength);
        completed = true;
        break;
      } catch (error) {
        controller.abort();
        body?.destroy();
        await truncate(destination, rangeStart).catch((truncateError: NodeJS.ErrnoException) => {
          if (truncateError.code !== "ENOENT") throw truncateError;
        });
        if (signal?.aborted) throw getAbortError(signal);
        const finalError = idleError ?? error;
        if (attempt === maxAttempts) throw finalError;
        onRetry?.(rangeStart, attempt, finalError);
        await waitBeforeRetry(attempt * 250, signal);
      } finally {
        if (idleTimer) clearTimeout(idleTimer);
        signal?.removeEventListener("abort", abortFromCaller);
      }
    }

    if (!completed) throw new Error(`Could not download source video range ${range}`);
    throwIfAborted(signal);
    if (onRangeDownloaded) {
      await onRangeDownloaded({
        start: rangeStart,
        end: rangeStart + expectedLength - 1,
        totalBytes,
        bytes: verifiedRangeBytes!,
      });
    }
    downloadedBytes += expectedLength;
    await onProgress(downloadedBytes, totalBytes);
  }
}

export async function writeChunkToWritable(
  writable: Writable,
  chunk: Buffer,
  signal?: AbortSignal,
): Promise<void> {
  throwIfAborted(signal);
  if (writable.destroyed || !writable.writable) {
    throw new Error("The FFmpeg input stream is no longer writable");
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      writable.removeListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const onError = (error: Error) => finish(error);
    const onAbort = () => finish(getAbortError(signal));

    writable.once("error", onError);
    signal?.addEventListener("abort", onAbort, { once: true });
    writable.write(chunk, (error) => finish(error ?? undefined));
  });
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw getAbortError(signal);
}

function getAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error("Source video download was cancelled");
  error.name = "AbortError";
  return error;
}

function waitBeforeRetry(milliseconds: number, signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, milliseconds);
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(getAbortError(signal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
