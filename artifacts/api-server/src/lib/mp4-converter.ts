import { spawn } from "node:child_process";
import { mkdtemp, rm, statfs } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { headObject, presignReadObject, uploadPlaybackFile } from "./wasabi";
import { mp4ObjectKey } from "./mp4-playback";

export interface VideoStream {
  index: number;
  codec_type: string;
  codec_name?: string;
  pix_fmt?: string;
  profile?: string;
  disposition?: { attached_pic?: number; default?: number };
}
interface Probe { streams: VideoStream[]; format?: { duration?: string }; }

export function canCopyVideo(stream: VideoStream): boolean {
  return stream.codec_name === "h264"
    && stream.pix_fmt === "yuv420p"
    && stream.disposition?.attached_pic !== 1;
}

export function conversionArguments(probe: Probe, input: string, output: string): string[] {
  const video = probe.streams.find((s) => s.codec_type === "video" && s.disposition?.attached_pic !== 1);
  if (!video) throw new Error("Uploaded source contains no video stream");
  const audio = probe.streams.find((s) => s.codec_type === "audio" && s.disposition?.default === 1)
    ?? probe.streams.find((s) => s.codec_type === "audio");
  return [
    "-nostdin", "-hide_banner", "-loglevel", "error",
    "-rw_timeout", "60000000", "-i", input,
    "-map", `0:${video.index}`, ...(audio ? ["-map", `0:${audio.index}`] : ["-an"]),
    "-sn", "-dn", "-map_metadata", "-1",
    ...(canCopyVideo(video)
      ? ["-c:v", "copy"]
      : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-threads", "2"]),
    ...(audio
      ? audio.codec_name === "aac" && audio.profile === "LC"
        ? ["-c:a", "copy"]
        : ["-c:a", "aac", "-b:a", "128k", "-ac", "2"]
      : []),
    "-movflags", "+faststart", "-progress", "pipe:1", "-y", output,
  ];
}

// FFmpeg can include its signed input URL in diagnostics. Strip URLs before persistence/logging.
export function safeMediaDiagnostic(text: string): string {
  return text.replace(/https?:\/\/[^\s'"]+/g, "[storage source]").slice(-3000);
}

export function runMediaCommand(
  command: string,
  args: string[],
  signal: AbortSignal,
  onOutput?: (text: string) => void,
  timeoutMs = 12 * 60 * 60 * 1000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], signal });
    let output = "";
    let diagnostic = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (data: Buffer) => {
      const text = data.toString();
      output = `${output}${text}`.slice(-1_000_000);
      onOutput?.(text);
    });
    child.stderr.on("data", (data: Buffer) => {
      diagnostic = `${diagnostic}${data.toString()}`.slice(-10_000);
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(new Error(`Media preparation could not start (${error.name})`));
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      if (signal.aborted) reject(new Error("Media preparation interrupted"));
      else if (code === 0) resolve(output);
      else reject(new Error(`Media preparation exited with ${code}: ${safeMediaDiagnostic(diagnostic)}`));
    });
  });
}

export async function probeMedia(input: string, signal: AbortSignal): Promise<Probe> {
  const text = await runMediaCommand("ffprobe", [
    "-v", "error", "-rw_timeout", "60000000", "-show_streams", "-show_format", "-of", "json", input,
  ], signal, undefined, 120_000);
  return JSON.parse(text) as Probe;
}

/** Produce a standalone, fast-start H.264/AAC MP4. No playlists, segments, or source mutations. */
export async function createMp4PlaybackCopy(
  key: string,
  signal: AbortSignal,
  onProgress: (stage: string, percent: number) => void,
): Promise<void> {
  const original = await headObject(key);
  const space = await statfs(tmpdir());
  if (Number(space.bavail) * Number(space.bsize) < Number(original.ContentLength ?? 0) * 1.25 + 512 * 1024 * 1024) {
    throw new Error("Insufficient temporary disk space for MP4 preparation");
  }
  const directory = await mkdtemp(join(tmpdir(), "vitu-mp4-"));
  try {
    onProgress("checking-mp4", 1);
    const input = await presignReadObject(key);
    const probe = await probeMedia(input, signal);
    const duration = Number(probe.format?.duration);
    const output = join(directory, "video.mp4");
    onProgress("preparing-mp4", 3);
    await runMediaCommand("ffmpeg", conversionArguments(probe, input, output), signal, (text) => {
      const matches = [...text.matchAll(/out_time_us=(\d+)/g)];
      const elapsed = Number(matches.at(-1)?.[1]) / 1_000_000;
      if (Number.isFinite(duration) && duration > 0 && Number.isFinite(elapsed)) {
        onProgress("preparing-mp4", Math.min(84, 3 + Math.round((elapsed / duration) * 81)));
      }
    });
    const verified = await probeMedia(output, signal);
    const video = verified.streams.find((s) => s.codec_type === "video");
    if (!video || !canCopyVideo(video) || verified.streams.some((s) => s.codec_type === "audio" && s.codec_name !== "aac")) {
      throw new Error("Prepared MP4 failed codec verification");
    }
    onProgress("uploading-mp4", 85);
    await uploadPlaybackFile(mp4ObjectKey(key), output, signal, (percent) =>
      onProgress("uploading-mp4", 85 + Math.round(percent * 0.14)),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
