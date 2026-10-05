import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { and, asc, eq, isNull, lt, or } from "drizzle-orm";
import { db, mediaTranscodeJobsTable } from "@workspace/db";
import { downloadObjectInRanges } from "./media-download";
import {
  canStreamCopyVideo,
  probeStreamingInput,
  runStreamingHlsEncode,
  writeSourceChunkToFfmpeg,
} from "./media-stream-transcode";
import {
  deleteObject,
  getObject,
  headObject,
  hlsPublicUrl,
  isValidStoredVideoKey,
  keyFromPublicUrl,
  putObject,
  sourceIdForKey,
} from "./wasabi";
import { logger } from "./logger";
import { publishReadyDraftMovies } from "./movie-publication";

export type TranscodeStatus = "pending" | "processing" | "ready" | "failed";
export interface TranscodeJob {
  sourceId: string;
  status: TranscodeStatus;
  progress: number;
  stage: string;
  ownerSubAdminId: number | null;
  playbackUrl: string | null;
  error: string | null;
}

const jobs = new Map<string, TranscodeJob>();
const MAX_RETAINED_COMPLETED = 128;
const WORKER_LEASE_MS = 2 * 60 * 1000;
const WORKER_HEARTBEAT_MS = 30 * 1000;
const SEGMENT_UPLOAD_CONCURRENCY = 8;
const MAX_FFMPEG_THREADS = 2;
const STREAMING_SOURCE_MIN_BYTES = 8 * 1024 * 1024;
const STREAMING_PROBE_BYTES = 4 * 1024 * 1024;
const TARGET_TRANSCODE_DURATION_MS = 20 * 60 * 1000;
let activeEncodingWorkers = 0;

export function sourceIdForVideoKey(key: string): string {
  if (!isValidStoredVideoKey(key)) throw new Error("Only valid stored video objects can be transcoded");
  return sourceIdForKey(key);
}

export class InvalidVideoSourceError extends Error {}
export class TranscodeJobAccessError extends Error {}
export class TranscodeJobNotFoundError extends Error {}
export class TranscodeJobStateError extends Error {}

export function videoKeysForUrls(videoUrls: string[]): string[] {
  const keys = new Set<string>();
  for (const url of videoUrls) {
    const key = keyFromPublicUrl(url);
    if (!key) continue;
    if (!isValidStoredVideoKey(key)) {
      throw new InvalidVideoSourceError("The Wasabi object is not a supported video source.");
    }
    keys.add(key);
  }
  return [...keys];
}

export async function prepareVideoUrls(
  videoUrls: string[],
  ownerSubAdminId?: number,
): Promise<TranscodeJob[]> {
  return Promise.all(videoKeysForUrls(videoUrls).map((key) => startTranscode(key, ownerSubAdminId)));
}

/** Returns cached state; status lookup should be used by API callers. */
export function getTranscodeStatus(sourceId: string): TranscodeJob | null {
  return jobs.get(sourceId) ?? null;
}

function toTranscodeJob(row: typeof mediaTranscodeJobsTable.$inferSelect): TranscodeJob {
  return {
    sourceId: row.sourceId,
    status: row.status,
    progress: row.progress,
    stage: row.stage,
    ownerSubAdminId: row.ownerSubAdminId,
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
    progress: 100,
    stage: "ready",
    ownerSubAdminId: null,
    playbackUrl: hlsPublicUrl(sourceId),
    error: null,
  }).onConflictDoNothing();
  return readTranscodeJob(sourceId);
}

export async function getTranscodeSourceKey(sourceId: string): Promise<string | null> {
  if (!/^[a-f0-9]{64}$/.test(sourceId)) return null;
  const [row] = await db
    .select({ sourceKey: mediaTranscodeJobsTable.sourceKey })
    .from(mediaTranscodeJobsTable)
    .where(eq(mediaTranscodeJobsTable.sourceId, sourceId))
    .limit(1);
  return row?.sourceKey ?? null;
}

function evictCompleted(): void {
  const completed = [...jobs.values()].filter((job) => job.status === "ready" || job.status === "failed");
  while (completed.length > MAX_RETAINED_COMPLETED) {
    const old = completed.shift();
    if (old) jobs.delete(old.sourceId);
  }
}

export async function startTranscode(key: string, ownerSubAdminId?: number): Promise<TranscodeJob> {
  const sourceId = sourceIdForVideoKey(key);
  const existing = await lookupTranscodeStatus(sourceId);
  if (ownerSubAdminId !== undefined && existing && existing.ownerSubAdminId !== ownerSubAdminId) {
    throw new TranscodeJobAccessError("This video processing job belongs to another account.");
  }
  if (existing?.status === "ready") return existing;

  if (!existing || existing.status === "failed") {
    await headObject(key);
    if (existing?.status === "failed") {
      await db.update(mediaTranscodeJobsTable)
        .set({
          sourceKey: key,
          status: "pending",
          progress: 0,
          stage: "starting",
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
        progress: 0,
        stage: "starting",
        ownerSubAdminId: ownerSubAdminId ?? null,
        playbackUrl: null,
        error: null,
      }).onConflictDoNothing();
    }
  }

  const current = await lookupTranscodeStatus(sourceId);
  if (ownerSubAdminId !== undefined && current && current.ownerSubAdminId !== ownerSubAdminId) {
    throw new TranscodeJobAccessError("This video processing job belongs to another account.");
  }
  await claimJob(sourceId);
  const job = await lookupTranscodeStatus(sourceId);
  if (!job) throw new Error("Transcode job could not be created");
  return job;
}

/** A poll on any API instance can claim a pending or abandoned job. */
export async function getTranscodeStatusForApi(
  sourceId: string,
  ownerSubAdminId?: number,
): Promise<TranscodeJob | null> {
  const job = await lookupTranscodeStatus(sourceId);
  if (ownerSubAdminId !== undefined && job && job.ownerSubAdminId !== ownerSubAdminId) return null;
  if (job?.status === "pending" || job?.status === "processing") {
    await claimJob(sourceId);
  }
  return lookupTranscodeStatus(sourceId);
}

export function removeTranscodeJobCache(sourceId: string): void {
  jobs.delete(sourceId);
}

export async function retryFailedTranscode(
  sourceId: string,
  ownerSubAdminId?: number,
): Promise<TranscodeJob> {
  if (!/^[a-f0-9]{64}$/.test(sourceId)) throw new TranscodeJobNotFoundError("Transcode job not found");
  const [row] = await db
    .select({
      sourceKey: mediaTranscodeJobsTable.sourceKey,
      status: mediaTranscodeJobsTable.status,
      ownerSubAdminId: mediaTranscodeJobsTable.ownerSubAdminId,
    })
    .from(mediaTranscodeJobsTable)
    .where(eq(mediaTranscodeJobsTable.sourceId, sourceId))
    .limit(1);
  if (!row) throw new TranscodeJobNotFoundError("Transcode job not found");
  if (ownerSubAdminId !== undefined && row.ownerSubAdminId !== ownerSubAdminId) {
    throw new TranscodeJobAccessError("Transcode job not found");
  }
  if (row.status !== "failed" || !row.sourceKey) {
    throw new TranscodeJobStateError("Only failed jobs with an uploaded source can be retried");
  }
  return startTranscode(row.sourceKey, ownerSubAdminId);
}

export async function deleteFailedTranscode(
  sourceId: string,
  ownerSubAdminId?: number,
): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(sourceId)) return false;
  const conditions = [
    eq(mediaTranscodeJobsTable.sourceId, sourceId),
    eq(mediaTranscodeJobsTable.status, "failed"),
  ];
  if (ownerSubAdminId !== undefined) {
    conditions.push(eq(mediaTranscodeJobsTable.ownerSubAdminId, ownerSubAdminId));
  }
  const [deleted] = await db
    .delete(mediaTranscodeJobsTable)
    .where(and(...conditions))
    .returning({ sourceId: mediaTranscodeJobsTable.sourceId });
  if (!deleted) return false;
  removeTranscodeJobCache(sourceId);
  return true;
}

async function claimJob(sourceId: string): Promise<void> {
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

  const job = toTranscodeJob(row);
  jobs.set(sourceId, job);
  const queueWaitMs = Math.max(0, Date.now() - row.createdAt.getTime());
  void runTranscode(row.sourceKey, job, owner, queueWaitMs)
    .catch((error) => logger.error({ err: error, sourceId }, "Transcode worker failed unexpectedly"))
    .finally(async () => {
      try {
        await pumpPendingJobs();
      } catch (error) {
        logger.error({ err: error }, "Could not resume pending transcode jobs");
      }
    });
}

async function pumpPendingJobs(): Promise<void> {
  const now = new Date();
  const pending = await db
    .select({ sourceId: mediaTranscodeJobsTable.sourceId })
    .from(mediaTranscodeJobsTable)
    .where(or(
      eq(mediaTranscodeJobsTable.status, "pending"),
      and(
        eq(mediaTranscodeJobsTable.status, "processing"),
        or(
          isNull(mediaTranscodeJobsTable.leaseExpiresAt),
          lt(mediaTranscodeJobsTable.leaseExpiresAt, now),
        ),
      ),
    ))
    .orderBy(asc(mediaTranscodeJobsTable.createdAt));
  for (const job of pending) {
    await claimJob(job.sourceId);
  }
}

export async function resumePendingTranscodes(): Promise<void> {
  await pumpPendingJobs();
}

async function runTranscode(key: string, job: TranscodeJob, owner: string, queueWaitMs: number): Promise<void> {
  const workDir = join("/tmp", `vitu-hls-${randomUUID()}`);
  const startedAt = performance.now();
  const stageDurationsMs: Record<string, number> = {};
  let stage = "download";
  let stageStartedAt = performance.now();
  let cleanupPublishedHls = async () => undefined;
  const reportProgress = createProgressReporter(job, owner);
  let heartbeatInFlight = false;
  const renewLease = async () => {
    if (heartbeatInFlight) return;
    heartbeatInFlight = true;
    try {
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
          const [renewed] = await db.update(mediaTranscodeJobsTable)
            .set({
              leaseExpiresAt: new Date(Date.now() + WORKER_LEASE_MS),
              updatedAt: new Date(),
            })
            .where(and(
              eq(mediaTranscodeJobsTable.sourceId, job.sourceId),
              eq(mediaTranscodeJobsTable.leaseOwner, owner),
              eq(mediaTranscodeJobsTable.status, "processing"),
            ))
            .returning({ sourceId: mediaTranscodeJobsTable.sourceId });
          if (!renewed) {
            logger.warn({ sourceId: job.sourceId }, "Transcode worker no longer owns its lease");
            return;
          }
          return;
        } catch (error) {
          if (attempt === 3) {
            logger.error({ err: error, sourceId: job.sourceId }, "Could not renew transcode worker lease after retries");
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, attempt * 500));
        }
      }
    } finally {
      heartbeatInFlight = false;
    }
  };
  const heartbeat = setInterval(() => {
    void renewLease();
  }, WORKER_HEARTBEAT_MS);

  try {
    await mkdir(workDir, { recursive: true });
    const sourcePath = join(workDir, "source.mp4");
    await reportProgress(2, "downloading");
    const sourceMetadata = await headObject(key);
    const outputDir = join(workDir, "hls");
    await mkdir(outputDir, { recursive: true });
    const uploadedSegments = new Set<string>();
    let partialPlaylistPublished = false;
    let streamedPlaybackStarted = false;
    const publishPartialPlaylist = async (playlist: string) => {
      const assets = playlist
        .split(/\r?\n/)
        .filter((line) => /^segment-[0-9]{5}\.ts$/.test(line));
      if (assets.length === 0) return;

      await uploadSegments(outputDir, job.sourceId, assets, async () => undefined, uploadedSegments);
      await putObject(
        `hls/${job.sourceId}/index.m3u8`,
        Buffer.from(playlist),
        "application/vnd.apple.mpegurl",
      );
      partialPlaylistPublished = true;
      if (job.playbackUrl === null) {
        const [streaming] = await db.update(mediaTranscodeJobsTable)
          .set({ playbackUrl: hlsPublicUrl(job.sourceId), updatedAt: new Date() })
          .where(and(
            eq(mediaTranscodeJobsTable.sourceId, job.sourceId),
            eq(mediaTranscodeJobsTable.leaseOwner, owner),
            eq(mediaTranscodeJobsTable.status, "processing"),
          ))
          .returning();
        if (streaming) Object.assign(job, toTranscodeJob(streaming));
      }
      streamedPlaybackStarted = true;
      await reportProgress(8, "encoding");
    };

    cleanupPublishedHls = async () => {
      if (!partialPlaylistPublished && uploadedSegments.size === 0) return;
      const keys = [
        `hls/${job.sourceId}/index.m3u8`,
        ...[...uploadedSegments].map((asset) => `hls/${job.sourceId}/${asset}`),
      ];
      const results = await Promise.allSettled(keys.map((assetKey) => deleteObject(assetKey)));
      for (const result of results) {
        if (result.status === "rejected") {
          logger.warn({ err: result.reason, sourceId: job.sourceId }, "Could not remove a partial HLS asset");
        }
      }
      uploadedSegments.clear();
      partialPlaylistPublished = false;
      try {
        const [cleared] = await db.update(mediaTranscodeJobsTable)
          .set({ playbackUrl: null, updatedAt: new Date() })
          .where(and(
            eq(mediaTranscodeJobsTable.sourceId, job.sourceId),
            eq(mediaTranscodeJobsTable.leaseOwner, owner),
            eq(mediaTranscodeJobsTable.status, "processing"),
          ))
          .returning();
        if (cleared) Object.assign(job, toTranscodeJob(cleared));
      } catch (error) {
        logger.warn({ err: error, sourceId: job.sourceId }, "Could not clear the partial HLS playback URL");
      }
    };

    let downloadComplete = false;
    let streamingEncodeSucceeded = false;
    if ((sourceMetadata.ContentLength ?? 0) >= STREAMING_SOURCE_MIN_BYTES) {
      stage = "ffmpeg";
      stageStartedAt = performance.now();
      const initialBytes = await readStreamingProbePrefix(key, sourceMetadata.ContentLength ?? 0);
      const initialProbe = initialBytes ? await probeStreamingInput(initialBytes) : null;
      const initialVideo = initialProbe?.streams.find(
        (stream) => stream.codec_type === "video" && !stream.disposition?.attached_pic,
      );
      const initialAudio = initialProbe?.streams.find((stream) => stream.codec_type === "audio");
      const videoMode = canStreamCopyVideo(initialVideo) ? "copy" : "encode";
      const copyAudio = videoMode === "copy" && initialAudio?.codec_name === "aac";
      if (videoMode === "copy") {
        logger.info(
          {
            sourceId: job.sourceId,
            videoCodec: initialVideo?.codec_name,
            pixelFormat: initialVideo?.pix_fmt,
            copyAudio,
          },
          "Streaming HLS using compatible source video",
        );
      } else {
        logger.info(
          {
            sourceId: job.sourceId,
            videoCodec: initialVideo?.codec_name,
            pixelFormat: initialVideo?.pix_fmt,
            width: initialVideo?.width,
            height: initialVideo?.height,
          },
          "Streaming HLS with compatibility encoding",
        );
      }
      const threadCount = Math.max(
        1,
        Math.min(MAX_FFMPEG_THREADS, Math.floor(availableParallelism() / (activeEncodingWorkers + 1))),
      );
      activeEncodingWorkers += 1;
      try {
        await runStreamingHlsEncode({
          outputDir,
          onPlaylistUpdate: publishPartialPlaylist,
          threadCount,
          videoMode,
          copyAudio,
          downloadTo: async (input, signal) => {
            let acceptingInput = true;
            await downloadObjectInRanges({
              destination: sourcePath,
              totalBytes: sourceMetadata.ContentLength ?? 0,
              chunkSize: 4 * 1024 * 1024,
              initialBytes,
              readRange: (range, rangeSignal) => getObject(key, rangeSignal, range),
              onRangeDownloaded: async ({ bytes }) => {
                if (acceptingInput) {
                  acceptingInput = await writeSourceChunkToFfmpeg(input, bytes, signal);
                }
              },
              onProgress: (downloadedBytes, totalBytes) => reportProgress(
                2 + Math.floor((downloadedBytes / totalBytes) * 3),
                streamedPlaybackStarted ? "encoding" : "downloading",
              ),
              onRetry: (offset, attempt, error) => {
                logger.warn(
                  { err: error, sourceId: job.sourceId, offset, attempt },
                  "Retrying a stalled source video range",
                );
              },
              signal,
            });
            downloadComplete = true;
            if (!acceptingInput) {
              throw new Error("FFmpeg stopped reading before the complete source had arrived");
            }
          },
        });
        streamingEncodeSucceeded = true;
        logger.info({ sourceId: job.sourceId, sourceBytes: sourceMetadata.ContentLength }, "Transcoded HLS while downloading source");
      } catch (error) {
        if (!downloadComplete) throw error;
        logger.warn(
          { err: error, sourceId: job.sourceId },
          "Could not transcode source as a stream; retrying with the completed local file",
        );
        await cleanupPublishedHls();
        await rm(outputDir, { recursive: true, force: true });
        await mkdir(outputDir, { recursive: true });
      } finally {
        activeEncodingWorkers = Math.max(0, activeEncodingWorkers - 1);
      }
      stageDurationsMs.downloadAndStreamEncode = Math.round(performance.now() - stageStartedAt);
    } else {
      await downloadObjectInRanges({
        destination: sourcePath,
        totalBytes: sourceMetadata.ContentLength ?? 0,
        readRange: (range, signal) => getObject(key, signal, range),
        onProgress: (downloadedBytes, totalBytes) =>
          reportProgress(2 + Math.floor((downloadedBytes / totalBytes) * 3), "downloading"),
        onRetry: (offset, attempt, error) => {
          logger.warn(
            { err: error, sourceId: job.sourceId, offset, attempt },
            "Retrying a stalled source video range",
          );
        },
      });
      downloadComplete = true;
      stageDurationsMs.download = Math.round(performance.now() - stageStartedAt);
    }

    if (!streamingEncodeSucceeded) {
      stage = "probe";
      stageStartedAt = performance.now();
      await reportProgress(6, "probing");
      const probe = await probeMedia(sourcePath);
      const streams = probe.streams;
      const video = streams.find(
        (stream) => stream.codec_type === "video" && !stream.disposition?.attached_pic,
      );
      const audio = streams.find((stream) => stream.codec_type === "audio");
      if (!video) throw new Error("Uploaded file contains no video stream");

      stageDurationsMs.probe = Math.round(performance.now() - stageStartedAt);
      const scaleFilter = scaleFilterFor1080p(video);
      stage = "ffmpeg";
      stageStartedAt = performance.now();
      await reportProgress(8, "encoding");
      const onEncodeProgress = (fraction: number) =>
        reportProgress(8 + Math.min(1, Math.max(0, fraction)) * 68, "encoding");
      if (
        !scaleFilter &&
        video.codec_name === "h264" &&
        ["yuv420p", "yuvj420p"].includes(video.pix_fmt ?? "")
      ) {
        try {
          await runFfmpeg(sourcePath, outputDir, "copy", audio, undefined, probe.durationSeconds, onEncodeProgress);
          logger.info({ sourceId: job.sourceId, videoCodec: video.codec_name }, "Created HLS using stream copy");
        } catch (error) {
          logger.warn({ err: error, sourceId: job.sourceId }, "Stream copy failed; retrying with fast encoding");
          await rm(outputDir, { recursive: true, force: true });
          await mkdir(outputDir, { recursive: true });
          await runAdaptiveEncode(
            sourcePath,
            outputDir,
            audio,
            scaleFilter,
            probe.durationSeconds,
            onEncodeProgress,
            job.sourceId,
            publishPartialPlaylist,
          );
        }
      } else {
        logger.info(
          {
            sourceId: job.sourceId,
            videoCodec: video.codec_name,
            pixelFormat: video.pix_fmt,
            width: video.width,
            height: video.height,
            scaledTo1080p: Boolean(scaleFilter),
          },
          "Re-encoding video for HLS compatibility",
        );
        await runAdaptiveEncode(
          sourcePath,
          outputDir,
          audio,
          scaleFilter,
          probe.durationSeconds,
          onEncodeProgress,
          job.sourceId,
          publishPartialPlaylist,
        );
      }
      stageDurationsMs.ffmpeg = Math.round(performance.now() - stageStartedAt);
    }

    stage = "segment-upload";
    stageStartedAt = performance.now();
    const assets = (await readdir(outputDir)).filter((asset) => asset.endsWith(".ts")).sort();
    // Publish segments before the manifest: a manifest is the atomic readiness marker.
    await reportProgress(78, "uploading-segments");
    await uploadSegments(outputDir, job.sourceId, assets, (completed, total) =>
      reportProgress(78 + (completed / total) * 20, "uploading-segments"), uploadedSegments);
    stageDurationsMs.segmentUpload = Math.round(performance.now() - stageStartedAt);
    stage = "manifest-upload";
    stageStartedAt = performance.now();
    await reportProgress(99, "publishing-playlist");
    const playlist = await readFile(join(outputDir, "index.m3u8"));
    await putObject(`hls/${job.sourceId}/index.m3u8`, playlist, "application/vnd.apple.mpegurl");
    stageDurationsMs.manifestUpload = Math.round(performance.now() - stageStartedAt);
    const [ready] = await db.update(mediaTranscodeJobsTable)
      .set({
        status: "ready",
        progress: 100,
        stage: "ready",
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
    if (ready) {
      await publishReadyDraftMovies().catch((error) =>
        logger.error({ err: error, sourceId: job.sourceId }, "Could not publish ready movie drafts after transcoding"),
      );
    }
    const totalDurationMs = Math.round(performance.now() - startedAt);
    const endToEndMs = queueWaitMs + totalDurationMs;
    const timing = {
      sourceId: job.sourceId,
      queueWaitMs,
      ...stageDurationsMs,
      totalDurationMs,
      endToEndMs,
    };
    if (endToEndMs > TARGET_TRANSCODE_DURATION_MS) {
      logger.warn(timing, "HLS preparation exceeded the 20-minute target");
    } else {
      logger.info(timing, "HLS preparation met the 20-minute target");
    }
  } catch (error) {
    await cleanupPublishedHls();
    logger.error({
      err: error,
      sourceId: job.sourceId,
      stage,
      stageElapsedMs: Math.round(performance.now() - stageStartedAt),
      totalElapsedMs: Math.round(performance.now() - startedAt),
      stageDurationsMs,
    }, "Media transcoding failed");
    const [failed] = await db.update(mediaTranscodeJobsTable)
      .set({
        status: "failed",
        stage: "failed",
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

async function runAdaptiveEncode(
  input: string,
  outputDir: string,
  audio: ProbeStream | undefined,
  scaleFilter: string | undefined,
  durationSeconds: number,
  onProgress: (fraction: number) => Promise<void>,
  sourceId: string,
  onPlaylistUpdate?: (playlist: string) => Promise<void>,
): Promise<void> {
  activeEncodingWorkers += 1;
  const threadCount = Math.max(
    1,
    Math.min(MAX_FFMPEG_THREADS, Math.floor(availableParallelism() / activeEncodingWorkers)),
  );
  logger.info({ sourceId, activeEncodingWorkers, threadCount }, "Starting adaptive HLS video encode");
  try {
    await runFfmpeg(
      input,
      outputDir,
      "encode",
      audio,
      scaleFilter,
      durationSeconds,
      onProgress,
      threadCount,
      onPlaylistUpdate,
    );
  } finally {
    activeEncodingWorkers = Math.max(0, activeEncodingWorkers - 1);
  }
}

function createProgressReporter(
  job: TranscodeJob,
  owner: string,
): (progress: number, stage: string) => Promise<void> {
  let queuedProgress = job.progress;
  let queuedStage = job.stage;
  let writes = Promise.resolve();
  return (progress, stage) => {
    const nextProgress = Math.max(queuedProgress, Math.min(99, Math.round(progress)));
    if (nextProgress === queuedProgress && stage === queuedStage) return writes;
    queuedProgress = nextProgress;
    queuedStage = stage;
    writes = writes.then(async () => {
      const [row] = await db.update(mediaTranscodeJobsTable)
        .set({ progress: nextProgress, stage, updatedAt: new Date() })
        .where(and(
          eq(mediaTranscodeJobsTable.sourceId, job.sourceId),
          eq(mediaTranscodeJobsTable.leaseOwner, owner),
          eq(mediaTranscodeJobsTable.status, "processing"),
        ))
        .returning();
      if (row) Object.assign(job, toTranscodeJob(row));
    }).catch((error) => {
      logger.error({ err: error, sourceId: job.sourceId }, "Could not update transcode progress");
    });
    return writes;
  };
}

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  pix_fmt?: string;
  width?: number;
  height?: number;
  disposition?: { attached_pic?: number };
}

interface ProbeResult {
  streams: ProbeStream[];
  durationSeconds: number;
}

function scaleFilterFor1080p(video: ProbeStream): string | undefined {
  const { width, height } = video;
  if (!width || !height) return undefined;
  const landscape = width >= height;
  const maxWidth = landscape ? 1920 : 1080;
  const maxHeight = landscape ? 1080 : 1920;
  if (width <= maxWidth && height <= maxHeight) return undefined;
  return `scale=${maxWidth}:${maxHeight}:force_original_aspect_ratio=decrease:force_divisible_by=2`;
}

async function probeMedia(input: string): Promise<ProbeResult> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffprobe", [
      "-v", "error",
      "-show_entries", "stream=codec_type,codec_name,pix_fmt,width,height:stream_disposition=attached_pic:format=duration",
      "-of", "json",
      input,
    ], { stdio: ["ignore", "pipe", "ignore"] });
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.once("error", reject);
    child.once("close", (code) => {
      if (code !== 0) {
        reject(new Error(`ffprobe exited with ${code}`));
        return;
      }
      try {
        const result = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
          streams?: ProbeStream[];
          format?: { duration?: string };
        };
        const durationSeconds = Number(result.format?.duration ?? 0);
        resolve({
          streams: result.streams ?? [],
          durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : 0,
        });
      } catch (error) {
        reject(error);
      }
    });
  });
}

async function readStreamingProbePrefix(key: string, totalBytes: number): Promise<Buffer | undefined> {
  const prefixLength = Math.min(totalBytes, STREAMING_PROBE_BYTES);
  const rangeEnd = prefixLength - 1;
  try {
    const response = await getObject(key, undefined, `bytes=0-${rangeEnd}`);
    const contentRange = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(response.contentRange ?? "");
    if (
      !contentRange
      || Number(contentRange[1]) !== 0
      || Number(contentRange[2]) !== rangeEnd
      || Number(contentRange[3]) !== totalBytes
      || (response.contentLength !== undefined && response.contentLength !== prefixLength)
    ) {
      response.body.destroy();
      throw new Error("Source video returned an invalid probe byte range");
    }
    const chunks: Buffer[] = [];
    let receivedBytes = 0;
    for await (const chunk of response.body) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      chunks.push(bytes);
      receivedBytes += bytes.length;
    }
    if (receivedBytes !== prefixLength) throw new Error("Source video probe range was incomplete");
    return Buffer.concat(chunks, prefixLength);
  } catch (error) {
    logger.warn(
      { err: error, sourceBytes: totalBytes },
      "Could not inspect the initial source range; using compatibility encoding",
    );
    return undefined;
  }
}

async function uploadSegments(
  outputDir: string,
  sourceId: string,
  assets: string[],
  onProgress: (completed: number, total: number) => Promise<void>,
  uploadedAssets: Set<string> = new Set(),
): Promise<void> {
  const pendingAssets = assets.filter((asset) => !uploadedAssets.has(asset));
  if (pendingAssets.length === 0) return;
  let nextIndex = 0;
  let completed = assets.length - pendingAssets.length;
  const workers = Array.from(
    { length: Math.min(SEGMENT_UPLOAD_CONCURRENCY, pendingAssets.length) },
    async () => {
      while (nextIndex < pendingAssets.length) {
        const asset = pendingAssets[nextIndex++];
        await putObject(
          `hls/${sourceId}/${asset}`,
          await readFile(join(outputDir, asset)),
          "video/mp2t",
        );
        uploadedAssets.add(asset);
        completed += 1;
        await onProgress(completed, assets.length);
      }
    },
  );
  const results = await Promise.allSettled(workers);
  const failed = results.find((result) => result.status === "rejected");
  if (failed?.status === "rejected") throw failed.reason;
}

function runFfmpeg(
  input: string,
  outputDir: string,
  mode: "copy" | "encode",
  audio?: ProbeStream,
  scaleFilter?: string,
  durationSeconds = 0,
  onProgress: (fraction: number) => Promise<void> = async () => undefined,
  threadCount = 1,
  onPlaylistUpdate?: (playlist: string) => Promise<void>,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const args = ["-y", "-i", input, "-map", "0:V:0"];
    if (audio) args.push("-map", "0:a:0");
    if (mode === "copy") {
      args.push("-c:v", "copy", "-bsf:v", "h264_mp4toannexb");
    } else {
      if (scaleFilter) args.push("-vf", scaleFilter);
      args.push(
        "-c:v", "libx264",
        "-preset", "ultrafast",
        "-threads", String(threadCount),
        "-pix_fmt", "yuv420p",
        "-sc_threshold", "0",
        "-force_key_frames", "expr:gte(t,n_forced*10)",
      );
    }
    if (audio?.codec_name === "aac") {
      args.push("-c:a", "copy");
    } else if (audio) {
      args.push("-c:a", "aac", "-b:a", "128k");
    } else {
      args.push("-an");
    }
    args.push(
      "-f", "hls", "-hls_time", "10", "-hls_list_size", "0",
      "-hls_playlist_type", "event",
    );
    if (mode === "encode") args.push("-hls_flags", "independent_segments+temp_file");
    args.push(
      "-progress", "pipe:1", "-nostats",
      "-hls_segment_filename", join(outputDir, "segment-%05d.ts"),
      join(outputDir, "index.m3u8"),
    );
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "ignore"] });
    let progressBuffer = "";
    let lastPublishedPlaylist = "";
    let playlistPublishInFlight = false;
    let playlistPublishQueue = Promise.resolve();
    const queuePlaylistPublish = () => {
      if (!onPlaylistUpdate || playlistPublishInFlight) return;
      playlistPublishInFlight = true;
      playlistPublishQueue = playlistPublishQueue.then(async () => {
        try {
          const playlist = await readFile(join(outputDir, "index.m3u8"), "utf8");
          if (playlist === lastPublishedPlaylist) return;
          await onPlaylistUpdate(playlist);
          lastPublishedPlaylist = playlist;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
            logger.warn({ err: error }, "Could not publish an in-progress HLS playlist");
          }
        }
      }).finally(() => {
        playlistPublishInFlight = false;
      });
    };
    const playlistWatcher = onPlaylistUpdate
      ? setInterval(queuePlaylistPublish, 750)
      : undefined;
    child.stdout?.on("data", (chunk: Buffer) => {
      progressBuffer += chunk.toString("utf8");
      const lines = progressBuffer.split(/\r?\n/);
      progressBuffer = lines.pop() ?? "";
      for (const line of lines) {
        const match = /^out_time_(?:us|ms)=(-?\d+)$/.exec(line);
        if (!match || durationSeconds <= 0) continue;
        const timeValue = Number(match[1]);
        if (!Number.isFinite(timeValue) || timeValue < 0) continue;
        // FFmpeg reports both keys in microseconds despite the out_time_ms name.
        const elapsedSeconds = timeValue / 1_000_000;
        void onProgress(Math.min(1, elapsedSeconds / durationSeconds));
      }
    });
    child.once("error", (error) => {
      if (playlistWatcher) clearInterval(playlistWatcher);
      reject(error);
    });
    child.once("exit", async (code) => {
      if (playlistWatcher) clearInterval(playlistWatcher);
      queuePlaylistPublish();
      await playlistPublishQueue;
      if (code !== 0) return reject(new Error(`ffmpeg exited with ${code}`));
      try {
        const playlist = await readFile(join(outputDir, "index.m3u8"), "utf8");
        const durations = [...playlist.matchAll(/#EXTINF:([0-9.]+)/g)].map((match) => Number(match[1]));
        const invalidDuration = durations.some((duration) => !Number.isFinite(duration) || duration <= 0);
        const badEncodedSegments = mode === "encode"
          && durations.slice(0, -1).some((duration) => duration < 9 || duration > 11);
        if (!durations.length || invalidDuration || badEncodedSegments) {
          return reject(new Error("HLS playlist does not contain valid segment durations"));
        }
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  });
}