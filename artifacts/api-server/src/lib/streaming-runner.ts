import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, mediaTranscodeJobsTable, pool } from "@workspace/db";
import { createStreamingPlayback } from "./streaming-converter";
import { logger } from "./logger";
import { safeMediaDiagnostic } from "./mp4-converter";
import { isBrowserPlayableMp4Key, isValidStoredVideoKey } from "./wasabi";
import { streamingJobId, streamingJobFor } from "./streaming-playback";

const active = new Set<string>();
type AdvisoryConnection = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: Array<{ locked?: boolean }> }>;
  release: () => void;
};

/** Start this upload immediately in-process; the row records progress but is never queued. */
export async function processStreamingImmediately(key: string, ownerSubAdminId?: number): Promise<void> {
  if (!isValidStoredVideoKey(key)) throw new Error("Invalid uploaded video source");
  if (isBrowserPlayableMp4Key(key)) return;
  const sourceId = streamingJobId(key);
  if (active.has(sourceId)) return;

  const existing = await streamingJobFor(key);
  if (existing?.status === "ready" && existing.progress === 100 && existing.playbackUrl) return;
  if (existing?.status === "processing" && existing.leaseExpiresAt && existing.leaseExpiresAt > new Date()) return;

  const connection = await pool.connect();
  let locked = false;
  try {
    const lock = await connection.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock(hashtext($1)) AS locked",
      [sourceId],
    );
    locked = lock.rows[0]?.locked ?? false;
    if (!locked) return;

    const latest = await streamingJobFor(key);
    if (latest?.status === "ready" && latest.progress === 100 && latest.playbackUrl) return;
    if (latest?.status === "processing" && latest.leaseExpiresAt && latest.leaseExpiresAt > new Date()) return;

    const leaseOwner = randomUUID();
    await db.insert(mediaTranscodeJobsTable).values({
      sourceId, sourceKey: key, ownerSubAdminId,
      status: "processing", progress: 1, stage: "checking-streaming", error: null,
      leaseOwner, leaseExpiresAt: new Date(Date.now() + 120_000),
    }).onConflictDoUpdate({
      target: mediaTranscodeJobsTable.sourceId,
      set: {
        sourceKey: key, ownerSubAdminId, status: "processing", progress: 1,
        stage: "checking-streaming", error: null, playbackUrl: null,
        leaseOwner, leaseExpiresAt: new Date(Date.now() + 120_000), updatedAt: new Date(),
      },
    });
    active.add(sourceId);
    void runConversion(connection, sourceId, key, leaseOwner);
    locked = false;
  } catch (error) {
    logger.error({ err: error, sourceId }, "Could not start immediate streaming preparation");
  } finally {
    if (locked) await connection.query("SELECT pg_advisory_unlock(hashtext($1))", [sourceId]).catch(() => {});
    if (!active.has(sourceId)) connection.release();
  }
}

async function runConversion(connection: AdvisoryConnection, sourceId: string, key: string, leaseOwner: string) {
  const controller = new AbortController();
  let stage = "checking-streaming";
  let progress = 1;
  let lastAdvance = Date.now();
  let lastWrite = 0;
  let writeInFlight = false;
  let storageErrorSince: number | null = null;
  const ownedJob = eq(mediaTranscodeJobsTable.leaseOwner, leaseOwner);

  const persist = async () => {
    if (writeInFlight) return;
    writeInFlight = true;
    lastWrite = Date.now();
    try {
      const rows = await db.update(mediaTranscodeJobsTable).set({
        stage, progress, leaseExpiresAt: new Date(Date.now() + 120_000), updatedAt: new Date(),
      }).where(ownedJob).returning({ id: mediaTranscodeJobsTable.sourceId });
      if (!rows.length) controller.abort(new Error("Streaming preparation ownership changed."));
      storageErrorSince = null;
    } catch (error) {
      storageErrorSince ??= Date.now();
      if (Date.now() - storageErrorSince > 60_000) controller.abort(new Error("Progress could not be saved."));
      logger.warn({ err: error, sourceId }, "Streaming progress update failed");
    } finally {
      writeInFlight = false;
    }
  };

  const heartbeat = setInterval(() => {
    if (Date.now() - lastAdvance > 15 * 60_000) {
      controller.abort(new Error("Streaming preparation made no progress for 15 minutes."));
    }
    void persist();
  }, 5_000);
  const onProgress = (nextStage: string, nextProgress: number) => {
    if (nextStage !== stage || nextProgress > progress) lastAdvance = Date.now();
    stage = nextStage;
    progress = Math.max(progress, nextProgress);
    if (Date.now() - lastWrite >= 2_000) void persist();
  };

  try {
    const playbackUrl = await createStreamingPlayback(key, controller.signal, onProgress);
    controller.signal.throwIfAborted();
    await db.update(mediaTranscodeJobsTable).set({
      status: "ready", progress: 100, stage: "ready-streaming", error: null, playbackUrl,
      leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date(),
    }).where(ownedJob);
    try {
      const publication = await import("./movie-publication");
      await publication.publishDraftMoviesForVideo(key);
    } catch (error) {
      logger.error({ err: error, sourceId }, "Stream is ready but automatic draft publication failed");
    }
    logger.info({ sourceId }, "Streaming conversion completed immediately after upload");
  } catch (error) {
    const reason = controller.signal.reason instanceof Error ? controller.signal.reason : error;
    const message = safeMediaDiagnostic(reason instanceof Error ? reason.message : "Streaming preparation failed");
    await db.update(mediaTranscodeJobsTable).set({
      status: "failed", stage: "failed", error: message,
      leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date(),
    }).where(ownedJob);
    logger.error({ sourceId, message }, "Immediate streaming preparation failed");
  } finally {
    clearInterval(heartbeat);
    connection.query("SELECT pg_advisory_unlock(hashtext($1))", [sourceId])
      .catch((error: unknown) => logger.warn({ err: error, sourceId }, "Could not release streaming lock"))
      .finally(() => connection.release());
    active.delete(sourceId);
  }
}
