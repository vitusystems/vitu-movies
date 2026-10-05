import { createWriteStream } from "node:fs";
import { truncate, writeFile } from "node:fs/promises";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export interface ObjectRange {
  body: Readable;
  contentLength?: number;
  contentRange?: string;
}

export interface RangedDownloadOptions {
  destination: string;
  totalBytes: number;
  readRange: (range: string, signal: AbortSignal) => Promise<ObjectRange>;
  onProgress: (downloadedBytes: number, totalBytes: number) => Promise<void>;
  onRetry?: (offset: number, attempt: number, error: unknown) => void;
  chunkSize?: number;
  maxAttempts?: number;
  idleTimeoutMs?: number;
}

const DEFAULT_CHUNK_SIZE = 32 * 1024 * 1024;
const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_IDLE_TIMEOUT_MS = 90 * 1000;

export async function downloadObjectInRanges(options: RangedDownloadOptions): Promise<void> {
  const {
    destination,
    totalBytes,
    readRange,
    onProgress,
    onRetry,
    chunkSize = DEFAULT_CHUNK_SIZE,
    maxAttempts = DEFAULT_MAX_ATTEMPTS,
    idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
  } = options;

  if (!Number.isSafeInteger(totalBytes) || totalBytes <= 0) {
    throw new Error("Source video has no valid content length");
  }

  await writeFile(destination, new Uint8Array());
  let downloadedBytes = 0;

  while (downloadedBytes < totalBytes) {
    const rangeStart = downloadedBytes;
    const rangeEnd = Math.min(totalBytes - 1, rangeStart + chunkSize - 1);
    const expectedLength = rangeEnd - rangeStart + 1;
    const range = `bytes=${rangeStart}-${rangeEnd}`;
    let completed = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      let body: Readable | undefined;
      let idleTimer: ReturnType<typeof setTimeout> | undefined;
      let idleError: Error | undefined;
      let receivedBytes = 0;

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
            resetIdleTimer();
            callback(null, chunk);
          },
        });
        await pipeline(body, progress, createWriteStream(destination, { flags: "a" }));
        if (receivedBytes !== expectedLength) {
          throw new Error(`Source video range was incomplete at byte ${rangeStart}`);
        }

        downloadedBytes += receivedBytes;
        await onProgress(downloadedBytes, totalBytes);
        completed = true;
        break;
      } catch (error) {
        controller.abort();
        body?.destroy();
        await truncate(destination, rangeStart).catch((truncateError: NodeJS.ErrnoException) => {
          if (truncateError.code !== "ENOENT") throw truncateError;
        });
        const finalError = idleError ?? error;
        if (attempt === maxAttempts) throw finalError;
        onRetry?.(rangeStart, attempt, finalError);
        await new Promise((resolve) => setTimeout(resolve, attempt * 250));
      } finally {
        if (idleTimer) clearTimeout(idleTimer);
      }
    }

    if (!completed) throw new Error(`Could not download source video range ${range}`);
  }
}
