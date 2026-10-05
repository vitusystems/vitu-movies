import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, pool, mediaTranscodeJobsTable, moviesTable, seasonsSchema } from "@workspace/db";
import { logger } from "./logger";
import { isWasabiConfigured, isValidStoredVideoKey, keyFromPublicUrl, publicUrlFor } from "./wasabi";
import { hasMp4PlaybackCopy, invalidateMp4Readiness, mp4JobId, mp4ObjectKey, queueMp4PlaybackCopy } from "./mp4-playback";
import { createMp4PlaybackCopy, safeMediaDiagnostic } from "./mp4-converter";
import { publishReadyDraftMovies } from "./movie-publication";
import { createStreamingPlayback } from "./streaming-converter";
import { setStreamingWorkerWakeUp } from "./streaming-playback";

const owner = randomUUID();
let busy = false;
let stopping = false;
let current: AbortController | null = null;
let scheduler: ReturnType<typeof setInterval> | null = null;
let lastDiscoveryAt = 0;
let ticking = false;
let currentIsStreaming = false;
let preempted = false;

export async function discoverMoviePlaybackCopies(): Promise<void> {
  if (stopping) return;
  const movies = await db.select({ videoUrl: moviesTable.videoUrl, seasons: moviesTable.seasons }).from(moviesTable);
  const keys = new Set<string>();
  for (const movie of movies) {
    const seasons = seasonsSchema.safeParse(movie.seasons);
    const urls = [movie.videoUrl, ...(seasons.success ? seasons.data.flatMap((s) => s.episodes.map((e) => e.url)) : [])];
    for (const url of urls) {
      const key = keyFromPublicUrl(url);
      if (key && isValidStoredVideoKey(key) && !key.startsWith("playback-mp4/")) keys.add(key);
    }
  }
  for (const key of keys) {
    if (stopping) return;
    await queueMp4PlaybackCopy(key);
  }
}

/** Global DB advisory lock bounds preparation to one film across API replicas. */
export async function runOneMp4Job(sourceKey?: string): Promise<boolean> {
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
      "SELECT pg_try_advisory_lock(hashtext('vitu-mp4-playback')) AS locked",
    );
    locked = result.rows[0]?.locked ?? false;
    if (!locked || stopping) return false;
    const claimed = await db.execute<{ source_id: string; source_key: string }>(sql`
      UPDATE media_transcode_jobs SET
        status = 'processing', stage = 'starting', progress = 0, error = NULL,
        lease_owner = ${owner}, lease_expires_at = NOW() + INTERVAL '2 minutes', updated_at = NOW()
      WHERE source_id = (
        SELECT source_id FROM media_transcode_jobs
        WHERE (source_id LIKE 'mp4:%' OR source_id LIKE 'stream:%') AND source_key IS NOT NULL
          ${sourceKey ? sql`AND source_id = ${mp4JobId(sourceKey)}` : sql``}
          AND (status = 'pending' OR (status = 'processing' AND (lease_expires_at IS NULL OR lease_expires_at < NOW())))
        ORDER BY CASE WHEN source_id LIKE 'stream:%' THEN 0 ELSE 1 END, created_at ASC LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING source_id, source_key
    `);
    const job = claimed.rows[0];
    if (!job) return false;
    const controller = new AbortController();
    current = controller;
    // A signal may have arrived while the claim query was in flight.
    if (stopping) controller.abort();
    let stage = "starting-mp4";
    let progress = 0;
    let lastAdvanceAt = Date.now();
    let lastPersistAt = 0;
    const streaming = job.source_id.startsWith("stream:");
    currentIsStreaming = streaming;
    preempted = false;
    const ownedJob = and(
      eq(mediaTranscodeJobsTable.sourceId, job.source_id),
      eq(mediaTranscodeJobsTable.leaseOwner, owner),
      eq(mediaTranscodeJobsTable.status, "processing"),
    );
    const persistProgress = () => {
      lastPersistAt = Date.now();
      logger.info({ sourceId: job.source_id, stage, progress }, "MP4 playback preparation progress");
      void db.update(mediaTranscodeJobsTable).set({
        stage, progress: sql`GREATEST(progress, ${progress})`, updatedAt: new Date(),
        leaseExpiresAt: new Date(Date.now() + 120_000),
      }).where(ownedJob).returning({ id: mediaTranscodeJobsTable.sourceId }).then((rows) => {
        if (!rows.length) controller.abort();
      }).catch((error) => {
        logger.error({ err: error, sourceId: job.source_id }, "Playback progress could not be saved");
        controller.abort();
      });
    };
    heartbeat = setInterval(() => {
      if (Date.now() - lastAdvanceAt > 15 * 60_000) {
        controller.abort(new Error("Preparation stopped making progress for 15 minutes. Retry this video."));
      }
      persistProgress();
    }, 5_000);
    const onProgress = (nextStage: string, percent: number) => {
      if (nextStage !== stage || percent > progress) lastAdvanceAt = Date.now();
      stage = nextStage;
      progress = Math.max(progress, percent);
      if (Date.now() - lastPersistAt >= 2000) persistProgress();
    };
    logger.info({ sourceId: job.source_id }, "MP4 playback preparation started");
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
      logger.info({ sourceId: job.source_id }, "MP4 playback copy is ready");
      if (!stopping) {
        await publishReadyDraftMovies().catch((error) =>
          logger.error({ err: error }, "MP4 is ready but draft publication could not complete"),
        );
      }
    } catch (error) {
      const reason = controller.signal.reason instanceof Error ? controller.signal.reason : error;
      const message = safeMediaDiagnostic(reason instanceof Error ? reason.message : "Playback preparation failed");
      await db.update(mediaTranscodeJobsTable).set({
        status: stopping || preempted ? "pending" : "failed",
        stage: stopping || preempted ? "queued" : "failed",
        error: stopping || preempted ? null : message, leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date(),
      }).where(ownedJob);
      if (stopping || preempted) {
        logger.info({ sourceId: job.source_id }, "MP4 preparation interrupted; job requeued");
      } else {
        logger.error({ sourceId: job.source_id, message }, "MP4 playback preparation did not complete");
      }
    }
    return !stopping;
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    current = null;
    if (locked) await connection.query("SELECT pg_advisory_unlock(hashtext('vitu-mp4-playback'))").catch(() => {});
    connection.release();
    busy = false;
  }
}

export function startMp4PlaybackWorker(): void {
  if (scheduler || !isWasabiConfigured) return;
  const tick = async () => {
    if (ticking || busy || stopping) return;
    ticking = true;
    try {
      if (Date.now() - lastDiscoveryAt > 300_000) {
        await discoverMoviePlaybackCopies();
        if (stopping) return;
        await publishReadyDraftMovies();
        lastDiscoveryAt = Date.now();
      }
      // Drain serially rather than waiting another interval between short jobs.
      while (!stopping && await runOneMp4Job()) {}
    } catch (error) {
      logger.error({ err: error }, "MP4 playback worker failed");
    } finally {
      ticking = false;
    }
  };
  scheduler = setInterval(() => { void tick(); }, 15_000);
  setStreamingWorkerWakeUp(() => {
    // A new upload must not wait behind hours of optional MP4 backfill.
    if (current && !currentIsStreaming) {
      preempted = true;
      current.abort();
    }
    void tick();
  });
  scheduler.unref();
  void tick();
}

export async function stopMp4PlaybackWorker(): Promise<void> {
  stopping = true;
  current?.abort();
  if (scheduler) clearInterval(scheduler);
  const deadline = Date.now() + 20_000;
  while (busy && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
}
