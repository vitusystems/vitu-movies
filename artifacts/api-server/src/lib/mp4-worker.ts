import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, pool, mediaTranscodeJobsTable } from "@workspace/db";
import { logger } from "./logger";
import { isWasabiConfigured, isValidStoredVideoKey, publicUrlFor } from "./wasabi";
import { hasMp4PlaybackCopy, invalidateMp4Readiness, mp4JobId, mp4ObjectKey } from "./mp4-playback";
import { createMp4PlaybackCopy, safeMediaDiagnostic } from "./mp4-converter";
import { createStreamingPlayback } from "./streaming-converter";
import { streamingJobId } from "./streaming-playback";

const owner = randomUUID();
let busy = false;
let stopping = false;
let current: AbortController | null = null;
let scheduler: ReturnType<typeof setInterval> | null = null;

/** Global DB advisory lock bounds media preparation to one film across API replicas. */
async function runOnePlaybackJob(kind: "streaming" | "mp4", sourceKey?: string): Promise<boolean> {
  if (sourceKey && (!isValidStoredVideoKey(sourceKey) || sourceKey.startsWith("playback-mp4/"))) {
    throw new Error("Invalid original video source");
  }
  if (busy || stopping || !isWasabiConfigured) return false;
  busy = true;
  const connection = await pool.connect().catch((error) => { busy = false; throw error; });
  let locked = false;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  try {
    if (stopping) return false;
    const result = await connection.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock(hashtext('vitu-streaming-playback')) AS locked",
    );
    locked = result.rows[0]?.locked ?? false;
    if (!locked || stopping) return false;
    const jobPrefix = kind === "streaming" ? "stream-tv:%" : "mp4:%";
    const requestedJobId = sourceKey
      ? kind === "streaming" ? streamingJobId(sourceKey) : mp4JobId(sourceKey)
      : null;
    const claimed = await db.execute<{ source_id: string; source_key: string }>(sql`
      UPDATE media_transcode_jobs SET
        status = 'processing', stage = 'starting', progress = 0, error = NULL,
        lease_owner = ${owner}, lease_expires_at = NOW() + INTERVAL '2 minutes', updated_at = NOW()
      WHERE source_id = (
        SELECT source_id FROM media_transcode_jobs
        WHERE source_id LIKE ${jobPrefix} AND source_key IS NOT NULL
          ${requestedJobId ? sql`AND source_id = ${requestedJobId}` : sql``}
          AND (status = 'pending' OR (status = 'processing' AND (lease_expires_at IS NULL OR lease_expires_at < NOW())))
        ORDER BY created_at ASC LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING source_id, source_key
    `);
    const job = claimed.rows[0];
    if (!job) return false;
    if (!isValidStoredVideoKey(job.source_key) || job.source_key.startsWith("playback-mp4/")) {
      await db.update(mediaTranscodeJobsTable).set({
        status: "failed", stage: "failed", error: "Invalid original video source",
        leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date(),
      }).where(eq(mediaTranscodeJobsTable.sourceId, job.source_id));
      return false;
    }
    const controller = new AbortController();
    current = controller;
    // A signal may have arrived while the claim query was in flight.
    if (stopping) controller.abort();
    const streaming = kind === "streaming";
    let stage = streaming ? "starting-streaming" : "starting-mp4";
    let progress = 0;
    let lastActivityAt = Date.now();
    let lastPersistAt = 0;
    let persistenceFailedSince: number | null = null;
    let persistenceInFlight = false;
    let leaseLost = false;
    const ownedJob = and(
      eq(mediaTranscodeJobsTable.sourceId, job.source_id),
      eq(mediaTranscodeJobsTable.leaseOwner, owner),
      eq(mediaTranscodeJobsTable.status, "processing"),
    );
    const persistProgress = () => {
      if (persistenceInFlight) return;
      persistenceInFlight = true;
      lastPersistAt = Date.now();
      logger.info(
        { sourceId: job.source_id, stage, progress },
        `${kind === "streaming" ? "HLS" : "MP4"} playback preparation progress`,
      );
      void db.update(mediaTranscodeJobsTable).set({
        stage, progress: sql`GREATEST(progress, ${progress})`, updatedAt: new Date(),
        leaseExpiresAt: new Date(Date.now() + 120_000),
      }).where(ownedJob).returning({ id: mediaTranscodeJobsTable.sourceId }).then((rows) => {
        if (!rows.length) {
          leaseLost = true;
          controller.abort(new Error("Preparation lease was lost; it will resume automatically."));
          return;
        }
        persistenceFailedSince = null;
      }).catch((error) => {
        const firstFailure = persistenceFailedSince === null;
        persistenceFailedSince ??= Date.now();
        if (firstFailure) logger.warn({ err: error, sourceId: job.source_id }, "Playback progress could not be saved; retrying");
        if (Date.now() - persistenceFailedSince > 60_000) {
          leaseLost = true;
          controller.abort(new Error("Queue updates are unavailable; preparation will resume automatically."));
        }
      }).finally(() => {
        persistenceInFlight = false;
      });
    };
    heartbeat = setInterval(() => {
      if (Date.now() - lastActivityAt > 15 * 60_000) {
        controller.abort(new Error("Preparation stopped receiving encoder progress for 15 minutes. Retry this video."));
      }
      persistProgress();
    }, 5_000);
    const onProgress = (nextStage: string, percent: number) => {
      // FFmpeg reports output time more often than whole-number progress advances,
      // especially when converting long or high-resolution films.
      lastActivityAt = Date.now();
      stage = nextStage;
      progress = Math.max(progress, percent);
      if (Date.now() - lastPersistAt >= 2000) persistProgress();
    };
    logger.info(
      { sourceId: job.source_id },
      `${streaming ? "HLS" : "MP4"} playback preparation started`,
    );
    try {
      controller.signal.throwIfAborted();
      let playbackUrl: string;
      if (streaming) {
        playbackUrl = await createStreamingPlayback(job.source_key, controller.signal, onProgress);
      } else {
        if (!await hasMp4PlaybackCopy(job.source_key)) {
          controller.signal.throwIfAborted();
          await createMp4PlaybackCopy(job.source_key, controller.signal, onProgress);
        }
        playbackUrl = publicUrlFor(mp4ObjectKey(job.source_key));
      }
      controller.signal.throwIfAborted();
      invalidateMp4Readiness(job.source_key);
      await db.update(mediaTranscodeJobsTable).set({
        status: "ready", stage: streaming ? "ready-streaming" : "ready-mp4", progress: 100, error: null,
        playbackUrl,
        leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date(),
      }).where(ownedJob);
      logger.info({ sourceId: job.source_id }, `${streaming ? "HLS" : "MP4"} playback stream is ready`);
    } catch (error) {
      const reason = controller.signal.reason instanceof Error ? controller.signal.reason : error;
      const message = safeMediaDiagnostic(reason instanceof Error ? reason.message : "Playback preparation failed");
      await db.update(mediaTranscodeJobsTable).set({
        status: stopping || leaseLost ? "pending" : "failed",
        stage: stopping || leaseLost ? `queued-${streaming ? "streaming" : "mp4"}` : "failed",
        error: stopping || leaseLost ? null : message,
        leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date(),
      }).where(ownedJob);
      if (stopping || leaseLost) {
        logger.info({ sourceId: job.source_id }, `${streaming ? "HLS" : "MP4"} preparation interrupted; job requeued`);
      } else {
        logger.error({ sourceId: job.source_id, message }, `${streaming ? "HLS" : "MP4"} playback preparation did not complete`);
      }
    }
    return !stopping;
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    current = null;
    if (locked) await connection.query("SELECT pg_advisory_unlock(hashtext('vitu-streaming-playback'))").catch(() => {});
    connection.release();
    busy = false;
  }
}

export function runOneStreamingJob(): Promise<boolean> {
  return runOnePlaybackJob("streaming");
}

export function runOneMp4Job(sourceKey?: string): Promise<boolean> {
  return runOnePlaybackJob("mp4", sourceKey);
}

export function startStreamingPlaybackWorker(): void {
  if (scheduler) return;
  stopping = false;
  if (!isWasabiConfigured) {
    logger.warn("HLS streaming preparation is unavailable because storage is not configured");
    return;
  }

  logger.info("HLS streaming preparation worker started");
  const run = () => {
    void runOneStreamingJob().catch((error: unknown) => {
      logger.error({ err: error }, "HLS streaming preparation worker failed");
    });
  };
  run();
  scheduler = setInterval(run, 5_000);
  scheduler.unref();
}

export async function stopStreamingPlaybackWorker(): Promise<void> {
  stopping = true;
  current?.abort();
  if (scheduler) clearInterval(scheduler);
  scheduler = null;
  const deadline = Date.now() + 20_000;
  while (busy && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
}
