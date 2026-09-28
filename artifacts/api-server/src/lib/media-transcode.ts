import { createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  getObject,
  headObject,
  hlsPublicUrl,
  isValidVideoKey,
  putObject,
  sourceIdForKey,
} from "./wasabi";

export type TranscodeStatus = "pending" | "processing" | "ready" | "failed";
export interface TranscodeJob {
  sourceId: string;
  status: TranscodeStatus;
  playbackUrl: string | null;
  error: string | null;
}

const jobs = new Map<string, TranscodeJob>();
const queue: Array<{ key: string; job: TranscodeJob }> = [];
const MAX_CONCURRENT = 1;
const MAX_PENDING = 128;
const MAX_RETAINED_COMPLETED = 128;
let active = 0;

export function sourceIdForVideoKey(key: string): string {
  if (!isValidVideoKey(key)) throw new Error("Only valid videos/ object keys can be transcoded");
  return sourceIdForKey(key);
}

/** Returns cached state; status lookup should be used by API callers. */
export function getTranscodeStatus(sourceId: string): TranscodeJob | null {
  return jobs.get(sourceId) ?? null;
}

/** Recover ready state after a process restart by checking the private manifest. */
export async function lookupTranscodeStatus(sourceId: string): Promise<TranscodeJob | null> {
  if (!/^[a-f0-9]{64}$/.test(sourceId)) return null;
  const cached = jobs.get(sourceId);
  if (cached && (cached.status === "pending" || cached.status === "processing")) return cached;
  try {
    await headObject(`hls/${sourceId}/index.m3u8`);
    const ready: TranscodeJob = {
      sourceId,
      status: "ready",
      playbackUrl: hlsPublicUrl(sourceId),
      error: null,
    };
    jobs.set(sourceId, ready);
    evictCompleted();
    return ready;
  } catch {
    return cached?.status === "failed" ? cached : null;
  }
}

function evictCompleted(): void {
  const completed = [...jobs.values()].filter((job) => job.status === "ready" || job.status === "failed");
  while (completed.length > MAX_RETAINED_COMPLETED) {
    const old = completed.shift();
    if (old) jobs.delete(old.sourceId);
  }
}

export async function startTranscode(key: string): Promise<TranscodeJob> {
  const sourceId = sourceIdForVideoKey(key);
  const existing = await lookupTranscodeStatus(sourceId);
  if (existing?.status === "ready") return existing;
  if (existing && (existing.status === "pending" || existing.status === "processing")) return existing;
  const raced = jobs.get(sourceId);
  if (raced && (raced.status === "pending" || raced.status === "processing" || raced.status === "ready")) {
    return raced;
  }
  evictCompleted();
  if (queue.length >= MAX_PENDING) throw new Error("Transcode queue is full");
  const job: TranscodeJob = { sourceId, status: "pending", playbackUrl: null, error: null };
  jobs.set(sourceId, job);
  // Reserve the source before awaiting S3 so concurrent requests cannot enqueue it twice.
  try {
    await headObject(key);
  } catch (error) {
    job.status = "failed";
    job.error = "Source video is not available";
    throw error;
  }
  queue.push({ key, job });
  pump();
  return job;
}

function pump(): void {
  while (active < MAX_CONCURRENT && queue.length) {
    const next = queue.shift()!;
    active += 1;
    void runTranscode(next.key, next.job).finally(() => {
      active -= 1;
      pump();
    });
  }
}

async function runTranscode(key: string, job: TranscodeJob): Promise<void> {
  const workDir = join("/tmp", `vitu-hls-${randomUUID()}`);
  try {
    job.status = "processing";
    await mkdir(workDir, { recursive: true });
    const sourcePath = join(workDir, "source.mp4");
    const source = await getObject(key);
    await pipeline(source.body, createWriteStream(sourcePath));
    await runFfmpeg(sourcePath, workDir);
    const assets = (await readdir(workDir)).filter((asset) => asset !== "source.mp4");
    // Publish segments before the manifest: a manifest is the atomic readiness marker.
    for (const asset of assets.filter((name) => name.endsWith(".ts")).sort()) {
      await putObject(`hls/${job.sourceId}/${asset}`, await readFile(join(workDir, asset)), "video/mp2t");
    }
    const playlist = await readFile(join(workDir, "index.m3u8"));
    await putObject(`hls/${job.sourceId}/index.m3u8`, playlist, "application/vnd.apple.mpegurl");
    job.playbackUrl = hlsPublicUrl(job.sourceId);
    job.status = "ready";
    job.error = null;
  } catch {
    job.status = "failed";
    job.playbackUrl = null;
    job.error = "Media transcoding failed";
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function runFfmpeg(input: string, outputDir: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-y", "-i", input,
      "-c:v", "libx264", "-preset", "veryfast", "-threads", "2", "-sc_threshold", "0",
      "-force_key_frames", "expr:gte(t,n_forced*10)",
      "-c:a", "aac",
      "-f", "hls", "-hls_time", "10", "-hls_list_size", "0",
      "-hls_playlist_type", "vod", "-hls_flags", "independent_segments",
      "-hls_segment_filename", join(outputDir, "segment-%05d.ts"),
      join(outputDir, "index.m3u8"),
    ], { stdio: ["ignore", "ignore", "ignore"] });
    child.once("error", reject);
    child.once("exit", async (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg exited with ${code}`));
      try {
        const playlist = await readFile(join(outputDir, "index.m3u8"), "utf8");
        const durations = [...playlist.matchAll(/#EXTINF:([0-9.]+)/g)].map((match) => Number(match[1]));
        if (!durations.length || durations.slice(0, -1).some((duration) => duration < 9 || duration > 11)) {
          return reject(new Error("HLS segments are not approximately ten seconds"));
        }
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  });
}