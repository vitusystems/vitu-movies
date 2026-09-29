import { createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, lt, or } from "drizzle-orm";
import { db, mediaTranscodeJobsTable } from "@workspace/db";
import {
  getObject,
  headObject,
  hlsPublicUrl,
  isValidVideoKey,
  putObject,
  sourceIdForKey,
} from "./wasabi";
import { logger } from "./logger";

export type TranscodeStatus = "pending" | "processing" | "ready" | "failed";
export interface TranscodeJob {
  sourceId: string;
  status: TranscodeStatus;
  playbackUrl: string | null;
  error: string | null;
}

const jobs = new Map<string, TranscodeJob>();
const MAX_CONCURRENT = 1;
const MAX_RETAINED_COMPLETED = 128;
const WORKER_LEASE_MS = 2 * 60 * 1000;
const WORKER_HEARTBEAT_MS = 30 * 1000;
let active = 0;

export function sourceIdForVideoKey(key: string): string {
  if (!isValidVideoKey(key)) throw new Error("Only valid videos/ object keys can be transcoded");
  return sourceIdForKey(key);
}

/** Returns cached state; status lookup should be used by API callers. */
export function getTranscodeStatus(sourceId: string): TranscodeJob | null {
  return jobs.get(sourceId) ?? null;
}

function toTranscodeJob(row: typeof mediaTranscodeJobsTable.$inferSelect): TranscodeJob {
  return {
    sourceId: row.sourceId,
    status: row.status,
    playbackUrl: row.playbackUrl,
    error: row.error,
  };
}

async function readTranscodeJob(sourceId: string): Promise<TranscodeJob | null> {
  const [row] = await db
    .select()
    .from(mediaTranscodeJobsTable)
    .where(eq(mediaTranscodeJobsTable.sourceId, sourceId))
    .limit(1);
  if (!row) return null;
  const job = toTranscodeJob(row);
  jobs.set(sourceId, job);
  evictCompleted();
  return job;
}

/** Recover a ready job left by an earlier deployment before the shared job table existed. */
export async function lookupTranscodeStatus(sourceId: string): Promise<TranscodeJob | null> {
  if (!/^[a-f0-9]{64}$/.test(sourceId)) return null;
  const existing = await readTranscodeJob(sourceId);
  if (existing) return existing;
  try {
    await headObject(`hls/${sourceId}/index.m3u8`);
  } catch {
    return null;
  }
  await db.insert(mediaTranscodeJobsTable).values({
    sourceId,
    sourceKey: null,
    status: "ready",
    playbackUrl: hlsPublicUrl(sourceId),
    error: null,
  }).onConflictDoNothing();
  return readTranscodeJob(sourceId);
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

  if (!existing || existing.status === "failed") {
    await headObject(key);
    if (existing?.status === "failed") {
      await db.update(mediaTranscodeJobsTable)
        .set({
          sourceKey: key,
          status: "pending",
          playbackUrl: null,
          error: null,
          leaseOwner: null,
          leaseExpiresAt: null,
          updatedAt: new Date(),
        })
        .where(and(
          eq(mediaTranscodeJobsTable.sourceId, sourceId),
          eq(mediaTranscodeJobsTable.status, "failed"),
        ));
    } else {
      await db.insert(mediaTranscodeJobsTable).values({
        sourceId,
        sourceKey: key,
        status: "pending",
        playbackUrl: null,
        error: null,
      }).onConflictDoNothing();
    }
  }

  await claimJob(sourceId);
  const job = await lookupTranscodeStatus(sourceId);
  if (!job) throw new Error("Transcode job could not be created");
  return job;
}

/** A poll on any API instance can claim a pending or abandoned job. */
export async function getTranscodeStatusForApi(sourceId: string): Promise<TranscodeJob | null> {
  const job = await lookupTranscodeStatus(sourceId);
  if (job?.status === "pending" || job?.status === "processing") {
    await claimJob(sourceId);
  }
  return lookupTranscodeStatus(sourceId);
}

async function claimJob(sourceId: string): Promise<void> {
  if (active >= MAX_CONCURRENT) return;
  const now = new Date();
  const owner = randomUUID();
  const [row] = await db
    .update(mediaTranscodeJobsTable)
    .set({
      status: "processing",
      leaseOwner: owner,
      leaseExpiresAt: new Date(now.getTime() + WORKER_LEASE_MS),
      updatedAt: now,
    })
    .where(and(
      eq(mediaTranscodeJobsTable.sourceId, sourceId),
      or(
        eq(mediaTranscodeJobsTable.status, "pending"),
        and(
          eq(mediaTranscodeJobsTable.status, "processing"),
          or(
            isNull(mediaTranscodeJobsTable.leaseExpiresAt),
            lt(mediaTranscodeJobsTable.leaseExpiresAt, now),
          ),
        ),
      ),
    ))
    .returning();
  if (!row?.sourceKey) return;

  active += 1;
  const job = toTranscodeJob(row);
  jobs.set(sourceId, job);
  void runTranscode(row.sourceKey, job, owner)
    .catch((error) => logger.error({ err: error, sourceId }, "Transcode worker failed unexpectedly"))
    .finally(async () => {
      active -= 1;
      try {
        await pumpPendingJobs();
      } catch (error) {
        logger.error({ err: error }, "Could not resume pending transcode jobs");
      }
    });
}

async function pumpPendingJobs(): Promise<void> {
  if (active >= MAX_CONCURRENT) return;
  const pending = await db
    .select({ sourceId: mediaTranscodeJobsTable.sourceId })
    .from(mediaTranscodeJobsTable)
    .where(eq(mediaTranscodeJobsTable.status, "pending"))
    .orderBy(asc(mediaTranscodeJobsTable.createdAt))
    .limit(8);
  for (const job of pending) {
    if (active >= MAX_CONCURRENT) break;
    await claimJob(job.sourceId);
  }
}

async function runTranscode(key: string, job: TranscodeJob, owner: string): Promise<void> {
  const workDir = join("/tmp", `vitu-hls-${randomUUID()}`);
  const heartbeat = setInterval(() => {
    const now = new Date();
    void db.update(mediaTranscodeJobsTable)
      .set({
        leaseExpiresAt: new Date(now.getTime() + WORKER_LEASE_MS),
        updatedAt: now,
      })
      .where(and(
        eq(mediaTranscodeJobsTable.sourceId, job.sourceId),
        eq(mediaTranscodeJobsTable.leaseOwner, owner),
        eq(mediaTranscodeJobsTable.status, "processing"),
      ))
      .catch((error) => logger.error({ err: error, sourceId: job.sourceId }, "Could not renew transcode worker lease"));
  }, WORKER_HEARTBEAT_MS);

  try {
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
    const [ready] = await db.update(mediaTranscodeJobsTable)
      .set({
        status: "ready",
        playbackUrl: hlsPublicUrl(job.sourceId),
        error: null,
        leaseOwner: null,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(and(
        eq(mediaTranscodeJobsTable.sourceId, job.sourceId),
        eq(mediaTranscodeJobsTable.leaseOwner, owner),
      ))
      .returning();
    if (ready) Object.assign(job, toTranscodeJob(ready));
  } catch (error) {
    logger.error({ err: error, sourceId: job.sourceId }, "Media transcoding failed");
    const [failed] = await db.update(mediaTranscodeJobsTable)
      .set({
        status: "failed",
        playbackUrl: null,
        error: "Media transcoding failed",
        leaseOwner: null,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(and(
        eq(mediaTranscodeJobsTable.sourceId, job.sourceId),
        eq(mediaTranscodeJobsTable.leaseOwner, owner),
      ))
      .returning();
    if (failed) Object.assign(job, toTranscodeJob(failed));
  } finally {
    clearInterval(heartbeat);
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