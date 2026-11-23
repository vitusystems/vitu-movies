import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, statfs } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { conversionArguments, canCopyVideo, downloadSourceToFile, probeMedia, runMediaCommand } from "./mp4-converter";
import { headObject, putObjectFile, sourceIdForKey, deleteStreamingAssets } from "./wasabi";
import { logger } from "./logger";

export function playlistSegments(playlist: string): string[] {
  if (!playlist.includes("#EXT-X-ENDLIST")) throw new Error("Streaming playlist is incomplete");
  const segments = playlist.split(/\r?\n/).map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  if (!segments.length || segments.some((name) => !/^segment-\d{5}\.ts$/.test(name))) {
    throw new Error("Streaming playlist contains invalid chunks");
  }
  return segments;
}

export function streamingArguments(probe: Parameters<typeof conversionArguments>[0], input: string, directory: string): string[] {
  const mp4Args = conversionArguments(probe, input, join(directory, "index.m3u8"));
  const args = mp4Args.slice(0, mp4Args.indexOf("-movflags"));
  const codec = args.indexOf("-c:v");
  // Short independent chunks keep native HLS players close to the requested buffer window.
  if (args[codec + 1] === "copy") args.splice(codec, 2,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-threads", "2");
  args.push("-force_key_frames", "expr:gte(t,n_forced*2)", "-progress", "pipe:1",
    "-stats_period", "1", "-f", "hls", "-hls_time", "2", "-hls_list_size", "0",
    "-hls_playlist_type", "vod", "-hls_flags", "independent_segments",
    "-hls_segment_filename", join(directory, "segment-%05d.ts"), "-y", join(directory, "index.m3u8"));
  return args;
}

export async function createStreamingPlayback(
  key: string, signal: AbortSignal, onProgress: (stage: string, percent: number) => void,
): Promise<string> {
  onProgress("checking-streaming", 1);
  const source = await headObject(key, signal);
  const space = await statfs(tmpdir());
  if (!source.ContentLength || Number(space.bavail) * Number(space.bsize) < source.ContentLength * 2 + 512 * 1024 * 1024) {
    throw new Error("Insufficient temporary disk space for streaming preparation");
  }
  const directory = await mkdtemp(join(tmpdir(), "vitu-streaming-"));
  const sourceId = sourceIdForKey(key);
  const attempt = randomUUID();
  const prefix = `streaming-hls/${sourceId}/${attempt}`;
  let assets: string[] = [];
  try {
    const input = join(directory, "source-video");
    onProgress("downloading-source", 2);
    await downloadSourceToFile(key, source.ContentLength, input, signal, undefined, undefined, (downloaded, total) =>
      onProgress("downloading-source", Math.min(3, 1 + Math.floor((downloaded / total) * 2))),
    );
    const probe = await probeMedia(input, signal);
    const duration = Number(probe.format?.duration);
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("Cannot determine uploaded video duration");
    const playlistPath = join(directory, "index.m3u8");
    const args = streamingArguments(probe, input, directory);
    let lines = "";
    onProgress("creating-chunks", 3);
    await runMediaCommand("ffmpeg", args, signal, (text) => {
      lines += text;
      const end = lines.lastIndexOf("\n");
      if (end < 0) return;
      const complete = lines.slice(0, end + 1);
      lines = lines.slice(end + 1);
      for (const match of complete.matchAll(/out_time_us=(\d+)/g)) {
        const elapsed = Number(match[1]) / 1_000_000;
        onProgress("creating-chunks", Math.min(80, 3 + Math.floor(elapsed / duration * 77)));
      }
    });
    signal.throwIfAborted();
    const playlist = await readFile(playlistPath, "utf8");
    const segments = playlistSegments(playlist);
    assets = [...segments, "index.m3u8"].map((name) => `${prefix}/${name}`);
    const files = new Set(await readdir(directory));
    if (segments.some((name) => !files.has(name))) throw new Error("A streaming chunk is missing");
    const verified = await probeMedia(playlistPath, signal);
    const video = verified.streams.find((stream) => stream.codec_type === "video");
    if (!video || !canCopyVideo(video)
      || verified.streams.some((stream) => stream.codec_type === "audio" && stream.codec_name !== "aac")) {
      throw new Error("Streaming chunks failed browser codec verification");
    }
    onProgress("uploading-chunks", 81);
    let next = 0;
    let completed = 0;
    const uploads = new AbortController();
    const uploadSignal = AbortSignal.any([signal, uploads.signal]);
    const upload = async () => {
      try {
        while (next < segments.length) {
          uploadSignal.throwIfAborted();
          const name = segments[next++];
          await putObjectFile(`${prefix}/${name}`, join(directory, name), "video/mp2t", uploadSignal);
          completed++;
          onProgress("uploading-chunks", 81 + Math.floor(completed / segments.length * 17));
        }
      } catch (error) { uploads.abort(); throw error; }
    };
    // Settle all uploads before deleting temporary files on failure.
    const results = await Promise.allSettled(Array.from({ length: Math.min(4, segments.length) }, upload));
    const failure = results.find((result) => result.status === "rejected");
    if (failure?.status === "rejected") throw failure.reason;
    onProgress("verifying-streaming", 99);
    // The playlist is the commit marker: it is never available before all referenced chunks.
    await putObjectFile(`${prefix}/index.m3u8`, playlistPath, "application/vnd.apple.mpegurl", signal);
    await Promise.all([headObject(`${prefix}/index.m3u8`, signal),
      headObject(`${prefix}/${segments[0]}`, signal), headObject(`${prefix}/${segments.at(-1)}`, signal)]);
    return `/api/media/streaming/${sourceId}/${attempt}/index.m3u8`;
  } catch (error) {
    await deleteStreamingAssets(assets).catch((cleanupError) =>
      logger.warn({ err: cleanupError, sourceId }, "Could not clean incomplete streaming attempt"));
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
