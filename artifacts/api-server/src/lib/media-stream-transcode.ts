import { readFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { join } from "node:path";
import type { Writable } from "node:stream";
import { logger } from "./logger";
import { writeChunkToWritable } from "./media-download";

export interface StreamingHlsOptions {
  outputDir: string;
  downloadTo: (input: Writable, signal: AbortSignal) => Promise<void>;
  onPlaylistUpdate?: (playlist: string) => Promise<void>;
  signal?: AbortSignal;
  threadCount?: number;
}

/** Feed a source into FFmpeg as it arrives and validate the finalized event playlist. */
export async function runStreamingHlsEncode(options: StreamingHlsOptions): Promise<void> {
  const { outputDir, downloadTo, onPlaylistUpdate, signal, threadCount = 1 } = options;
  const abortController = new AbortController();
  const abortFromCaller = () => abortController.abort(getAbortError(signal));
  signal?.addEventListener("abort", abortFromCaller, { once: true });
  if (signal?.aborted) abortFromCaller();

  const args = [
    "-y",
    "-i", "pipe:0",
    "-map", "0:V:0",
    "-map", "0:a:0?",
    "-vf", "scale=w='if(gte(iw,ih),min(1920,iw),min(1080,iw))':h='if(gte(iw,ih),min(1080,ih),min(1920,ih))':force_original_aspect_ratio=decrease:force_divisible_by=2",
    "-c:v", "libx264",
    "-preset", "ultrafast",
    "-threads", String(threadCount),
    "-pix_fmt", "yuv420p",
    "-sc_threshold", "0",
    "-force_key_frames", "expr:gte(t,n_forced*10)",
    "-c:a", "aac",
    "-b:a", "128k",
    "-f", "hls",
    "-hls_time", "10",
    "-hls_list_size", "0",
    "-hls_playlist_type", "event",
    "-hls_flags", "independent_segments+temp_file",
    "-hls_segment_filename", join(outputDir, "segment-%05d.ts"),
    join(outputDir, "index.m3u8"),
  ];
  const child = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "ignore"] });
  const killOnAbort = () => {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  };
  abortController.signal.addEventListener("abort", killOnAbort, { once: true });

  let playlistPublishTimer: ReturnType<typeof setInterval> | undefined;
  let lastPublishedPlaylist = "";
  let playlistPublishRequested = false;
  let playlistPublishing = false;
  let playlistPublishQueue = Promise.resolve();
  const queuePlaylistPublish = () => {
    if (!onPlaylistUpdate) return playlistPublishQueue;
    playlistPublishRequested = true;
    if (playlistPublishing) return playlistPublishQueue;
    playlistPublishing = true;
    playlistPublishQueue = playlistPublishQueue.then(async () => {
      do {
        playlistPublishRequested = false;
        try {
          const playlist = await readFile(join(outputDir, "index.m3u8"), "utf8");
          if (playlist !== lastPublishedPlaylist) {
            await onPlaylistUpdate(playlist);
            lastPublishedPlaylist = playlist;
          }
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
            logger.warn({ err: error }, "Could not publish an in-progress HLS playlist");
          }
        }
      } while (playlistPublishRequested);
    }).finally(() => {
      playlistPublishing = false;
    });
    return playlistPublishQueue;
  };

  if (onPlaylistUpdate) {
    playlistPublishTimer = setInterval(() => void queuePlaylistPublish(), 750);
    playlistPublishTimer.unref?.();
  }

  const ffmpegDone = new Promise<void>((resolve, reject) => {
    child.once("error", (error) => {
      if (playlistPublishTimer) clearInterval(playlistPublishTimer);
      reject(error);
    });
    child.once("close", async (code) => {
      if (playlistPublishTimer) clearInterval(playlistPublishTimer);
      await queuePlaylistPublish();
      if (code !== 0) {
        reject(new Error(`ffmpeg exited with ${code}`));
        return;
      }
      try {
        const playlist = await readFile(join(outputDir, "index.m3u8"), "utf8");
        const durations = [...playlist.matchAll(/#EXTINF:([0-9.]+)/g)].map((match) => Number(match[1]));
        const invalidDuration = durations.some((duration) => !Number.isFinite(duration) || duration <= 0);
        if (!durations.length || invalidDuration || !playlist.includes("#EXT-X-ENDLIST")) {
          reject(new Error("HLS playlist does not contain a valid finalized stream"));
          return;
        }
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  });

  const input = child.stdin;
  if (!input) {
    child.kill("SIGTERM");
    signal?.removeEventListener("abort", abortFromCaller);
    throw new Error("FFmpeg did not open its source input stream");
  }

  const inputDone = Promise.resolve()
    .then(() => downloadTo(input, abortController.signal))
    .then(() => {
      if (!input.destroyed && !input.writableEnded) input.end();
    })
    .catch((error: unknown) => {
      abortController.abort(error);
      if (!child.killed) child.kill("SIGTERM");
      throw error;
    });

  try {
    const completion = Promise.allSettled([inputDone, ffmpegDone]).then((results) => ({
      kind: "completed" as const,
      results,
    }));
    const inputFailure = inputDone.then(
      () => new Promise<never>(() => undefined),
      async (error: unknown) => {
        await stopFfmpeg(child, ffmpegDone);
        return { kind: "input-failed" as const, error };
      },
    );
    const result = await Promise.race([completion, inputFailure]);
    if (result.kind === "input-failed") throw result.error;
    const [inputResult, ffmpegResult] = result.results;
    if (inputResult.status === "rejected") throw inputResult.reason;
    if (ffmpegResult.status === "rejected") throw ffmpegResult.reason;
  } catch (error) {
    abortController.abort(error);
    await stopFfmpeg(child, ffmpegDone);
    await rm(outputDir, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  } finally {
    signal?.removeEventListener("abort", abortFromCaller);
    abortController.signal.removeEventListener("abort", killOnAbort);
  }
}

export async function writeSourceChunkToFfmpeg(
  input: Writable,
  bytes: Buffer,
  signal: AbortSignal,
): Promise<boolean> {
  if (input.destroyed || !input.writable) return false;
  try {
    await writeChunkToWritable(input, bytes, signal);
    return true;
  } catch (error) {
    if (signal.aborted) throw getAbortError(signal);
    if (input.destroyed || !input.writable) return false;
    throw error;
  }
}

function getAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error("FFmpeg source streaming was cancelled");
  error.name = "AbortError";
  return error;
}

async function stopFfmpeg(
  child: ReturnType<typeof spawn>,
  completion: Promise<void>,
): Promise<void> {
  const processClosed = completion.then(() => true, () => true);
  if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  const terminated = await Promise.race([processClosed, timeout(1_000).then(() => false)]);
  if (!terminated && child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  await Promise.race([processClosed, timeout(1_000)]);
}

function timeout(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
