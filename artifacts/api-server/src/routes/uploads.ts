import { Router } from "express";
import { streamingJobFor, streamingJobId } from "../lib/streaming-playback";
import { processStreamingImmediately } from "../lib/streaming-runner";
import { db, mediaTranscodeJobsTable, moviesTable, seasonsSchema } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import {
  AbortMultipartUploadBody,
  AbortMultipartUploadResponse,
  CompleteMultipartUploadBody,
  CompleteMultipartUploadResponse,
  PresignMultipartUploadPartBody,
  PresignMultipartUploadPartResponse,
  StartMultipartUploadBody,
  StartMultipartUploadResponse,
  GetUploadedStreamingQueryParams,
  GetUploadedStreamingResponse,
  RetryUploadedStreamingBody,
  RetryUploadedStreamingResponse,
} from "@workspace/api-zod";
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  headObject,
  isValidVideoKey,
  isValidStoredVideoKey,
  isBrowserPlayableMp4Key,
  keyFromPublicUrl,
  isWasabiConfigured,
  makeKey,
  multipartVideoPartSizeForFile,
  presignPutUrl,
  presignUploadPartUrl,
  publicUrlFor,
  sourceIdForKey,
} from "../lib/wasabi";
import { requireAdmin } from "../lib/admin-auth";
import { requireSubAdmin, type SubAdminAuthedRequest } from "../lib/sub-admin-auth";

const router = Router();

// Either an admin or a VJ can request an upload URL.
function requireAdminOrSubAdmin(req: SubAdminAuthedRequest, res: any, next: any) {
  if (req.header("x-admin-token")) return requireAdmin(req, res, next);
  return requireSubAdmin(req, res, next);
}

async function canAccessPreparation(req: SubAdminAuthedRequest, key: string, owner: number | null): Promise<boolean> {
  if (!req.subAdmin || owner === req.subAdmin.id) return true;
  const movies = await db.select({ videoUrl: moviesTable.videoUrl, seasons: moviesTable.seasons })
    .from(moviesTable).where(eq(moviesTable.uploadedById, req.subAdmin.id));
  return movies.some((movie) => {
    const seasons = seasonsSchema.safeParse(movie.seasons);
    return [movie.videoUrl, ...(seasons.success ? seasons.data.flatMap((season) =>
      season.episodes.map((episode) => episode.url)) : [])].some((url) => keyFromPublicUrl(url) === key);
  });
}

function legacyPreparationResponse(job: typeof mediaTranscodeJobsTable.$inferSelect) {
  const expired = job.status === "processing" && (!job.leaseExpiresAt || job.leaseExpiresAt < new Date());
  if ((job.status === "pending" || expired) && job.sourceKey) {
    void processStreamingImmediately(job.sourceKey, job.ownerSubAdminId ?? undefined);
  }
  return {
    sourceId: job.sourceId.replace(/^stream:/, ""),
    ...GetUploadedStreamingResponse.parse({
      status: expired || job.status === "pending" ? "processing" : job.status,
      progress: job.progress, stage: expired ? "checking-streaming" : job.stage,
      playbackUrl: job.playbackUrl, error: job.error,
    }),
  };
}

function mp4ReadyResponse(key: string) {
  return {
    status: "ready" as const,
    progress: 100,
    stage: "ready-original",
    playbackUrl: publicUrlFor(key),
    error: null,
  };
}

// Old open uploader tabs still use these endpoints. Keep their wire contract,
// but move stuck historical jobs to the isolated, recoverable streaming queue.
router.post("/transcode", requireAdminOrSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  const parsed = RetryUploadedStreamingBody.safeParse(req.body);
  const key = parsed.success ? parsed.data.key : "";
  if (!isValidStoredVideoKey(key)) { res.status(400).json({ error: "Invalid video key" }); return; }
  if (isBrowserPlayableMp4Key(key)) {
    res.status(202).json({ sourceId: sourceIdForKey(key), ...mp4ReadyResponse(key) });
    return;
  }
  const existing = await streamingJobFor(key);
  if (existing && !await canAccessPreparation(req, key, existing.ownerSubAdminId)) {
    res.status(404).json({ error: "Transcode job not found" }); return;
  }
  if (!existing) {
    const [historical] = await db.select().from(mediaTranscodeJobsTable)
      .where(eq(mediaTranscodeJobsTable.sourceId, sourceIdForKey(key))).limit(1);
    if (historical && !await canAccessPreparation(req, key, historical.ownerSubAdminId)) {
      res.status(404).json({ error: "Transcode job not found" }); return;
    }
    try { await headObject(key); }
    catch { res.status(503).json({ error: "Uploaded video could not be verified. Please retry." }); return; }
  }
  await processStreamingImmediately(key, req.subAdmin?.id);
  const job = await streamingJobFor(key);
  if (!job) { res.status(503).json({ error: "Unable to queue streaming preparation" }); return; }
  res.setHeader("Cache-Control", "no-store");
  res.status(202).json(legacyPreparationResponse(job));
});

router.get("/transcode/:sourceId", requireAdminOrSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  const sourceId = String(req.params.sourceId);
  if (!/^[a-f0-9]{64}$/.test(sourceId)) { res.status(400).json({ error: "Invalid sourceId" }); return; }
  const [sourceJob] = await db.select().from(mediaTranscodeJobsTable)
    .where(eq(mediaTranscodeJobsTable.sourceId, `stream:${sourceId}`)).limit(1);
  if (!sourceJob) {
    const [mp4Job] = await db.select().from(mediaTranscodeJobsTable)
      .where(eq(mediaTranscodeJobsTable.sourceId, sourceId)).limit(1);
    if (mp4Job?.sourceKey && isBrowserPlayableMp4Key(mp4Job.sourceKey)) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ sourceId, ...mp4ReadyResponse(mp4Job.sourceKey) });
      return;
    }
  }
  let job = sourceJob;
  if (!job) {
    const [historical] = await db.select().from(mediaTranscodeJobsTable)
      .where(eq(mediaTranscodeJobsTable.sourceId, sourceId)).limit(1);
    if (historical?.sourceKey && isValidStoredVideoKey(historical.sourceKey)
      && await canAccessPreparation(req, historical.sourceKey, historical.ownerSubAdminId)) {
      if (isBrowserPlayableMp4Key(historical.sourceKey)) {
        res.setHeader("Cache-Control", "no-store");
        res.json({ sourceId, ...mp4ReadyResponse(historical.sourceKey) });
        return;
      }
      await processStreamingImmediately(historical.sourceKey, historical.ownerSubAdminId ?? undefined);
      job = (await streamingJobFor(historical.sourceKey))!;
    }
  }
  if (!job?.sourceKey || !await canAccessPreparation(req, job.sourceKey, job.ownerSubAdminId)) {
    res.status(404).json({ error: "Transcode job not found" }); return;
  }
  res.setHeader("Cache-Control", "no-store");
  res.json(legacyPreparationResponse(job));
});

router.post("/presign", requireAdminOrSubAdmin, async (req, res) => {
  if (!isWasabiConfigured) {
    return res.status(503).json({ error: "Storage not configured" });
  }
  const { filename, contentType, kind } = req.body ?? {};
  if (!filename || typeof filename !== "string") return res.status(400).json({ error: "filename required" });
  if (!contentType || typeof contentType !== "string") return res.status(400).json({ error: "contentType required" });
  const safeKind = kind === "image" ? "images" : "videos";
  const key = makeKey(safeKind, filename);
  try {
    const uploadUrl = await presignPutUrl({ key, contentType });
    return res.json({ uploadUrl, key, publicUrl: publicUrlFor(key) });
  } catch (err) {
    req.log?.error?.({ err }, "presign failed");
    return res.status(500).json({ error: "Failed to presign upload" });
  }
});

router.post("/multipart/start", requireAdminOrSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  if (!isWasabiConfigured) {
    res.status(503).json({ error: "Storage not configured" });
    return;
  }
  const parsed = StartMultipartUploadBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (!Number.isSafeInteger(parsed.data.size)) {
    res.status(400).json({ error: "Video size must be a valid integer" });
    return;
  }
  const key = makeKey("videos", parsed.data.filename);
  try {
    const uploadId = await createMultipartUpload(key, parsed.data.contentType);
    res.status(200).json(StartMultipartUploadResponse.parse({
      uploadId,
      key,
      publicUrl: publicUrlFor(key),
      partSize: multipartVideoPartSizeForFile(parsed.data.size),
    }));
  } catch (err) {
    req.log?.error?.({ err }, "multipart upload start failed");
    res.status(500).json({ error: "Failed to start video upload" });
  }
});

router.post("/multipart/part-url", requireAdminOrSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  if (!isWasabiConfigured) {
    res.status(503).json({ error: "Storage not configured" });
    return;
  }
  const parsed = PresignMultipartUploadPartBody.safeParse(req.body);
  if (!parsed.success || !isValidVideoKey(parsed.data?.key ?? "")) {
    res.status(400).json({ error: parsed.success ? "Invalid video key" : parsed.error.message });
    return;
  }
  if (!Number.isInteger(parsed.data.partNumber)) {
    res.status(400).json({ error: "Part number must be a valid integer" });
    return;
  }
  try {
    const uploadUrl = await presignUploadPartUrl(
      parsed.data.key,
      parsed.data.uploadId,
      parsed.data.partNumber,
    );
    res.json(PresignMultipartUploadPartResponse.parse({ uploadUrl }));
  } catch (err) {
    req.log?.error?.({ err }, "multipart part presign failed");
    res.status(500).json({ error: "Failed to prepare video part upload" });
  }
});

router.post("/multipart/complete", requireAdminOrSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  if (!isWasabiConfigured) {
    res.status(503).json({ error: "Storage not configured" });
    return;
  }
  const parsed = CompleteMultipartUploadBody.safeParse(req.body);
  if (!parsed.success || !isValidVideoKey(parsed.data?.key ?? "")) {
    res.status(400).json({ error: parsed.success ? "Invalid video key" : parsed.error.message });
    return;
  }
  const { key, uploadId, expectedSize, parts } = parsed.data;
  if (!Number.isSafeInteger(expectedSize) || parts.some((part) => !Number.isInteger(part.partNumber))) {
    res.status(400).json({ error: "Video size and part numbers must be valid integers" });
    return;
  }
  const expectedPartCount = Math.ceil(expectedSize / multipartVideoPartSizeForFile(expectedSize));
  if (
    parts.length !== expectedPartCount
    || parts.some((part, index) => part.partNumber !== index + 1)
  ) {
    res.status(400).json({ error: "Uploaded video parts are incomplete or out of order" });
    return;
  }
  try {
    await completeMultipartUpload(
      key,
      uploadId,
      parts.map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })),
    );
  } catch (err) {
    let alreadyCompleted = false;
    try {
      const existing = await headObject(key);
      alreadyCompleted = existing.ContentLength === expectedSize;
    } catch {
      // The completion request itself is the authoritative failure if no object is present.
    }
    if (!alreadyCompleted) {
      req.log?.error?.({ err }, "multipart upload completion failed");
      res.status(500).json({ error: "Failed to complete video upload" });
      return;
    }
  }

  try {
    const uploaded = await headObject(key);
    if (uploaded.ContentLength !== expectedSize) {
      res.status(409).json({ error: "Uploaded video size did not match" });
      return;
    }
    if (!isBrowserPlayableMp4Key(key)) await processStreamingImmediately(key, req.subAdmin?.id);
    res.json(CompleteMultipartUploadResponse.parse({
      key,
      publicUrl: publicUrlFor(key),
      size: uploaded.ContentLength,
    }));
  } catch (err) {
    req.log?.error?.({ err }, "completed video upload could not be verified");
    res.status(500).json({ error: "Could not verify completed video upload" });
  }
});

router.get("/streaming", requireAdminOrSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  const parsed = GetUploadedStreamingQueryParams.safeParse(req.query);
  const key = parsed.success ? parsed.data.key : "";
  if (!isValidStoredVideoKey(key)) { res.status(400).json({ error: "Invalid video key" }); return; }
  if (isBrowserPlayableMp4Key(key)) {
    res.setHeader("Cache-Control", "no-store");
    res.json(GetUploadedStreamingResponse.parse(mp4ReadyResponse(key)));
    return;
  }
  let job = await streamingJobFor(key);
  if (!job) {
    // Recover legacy uploads that predate the persisted queue. VJs can only
    // recreate jobs for sources already attached to one of their own movies.
    if (!await canAccessPreparation(req, key, null)) {
      res.status(404).json({ error: "Streaming preparation not found" }); return;
    }
    try {
      await headObject(key);
      await processStreamingImmediately(key, req.subAdmin?.id);
      job = await streamingJobFor(key);
    } catch (error) {
      req.log?.warn?.({ err: error }, "Legacy video could not start streaming preparation");
      res.status(503).json({ error: "Uploaded video could not be verified. Please retry." }); return;
    }
  }
  if (!job) { res.status(503).json({ error: "Streaming preparation could not start. Retry this video." }); return; }
  if (!job || !await canAccessPreparation(req, key, job.ownerSubAdminId)) {
    res.status(404).json({ error: "Streaming preparation not found" }); return;
  }
  const expired = job.status === "processing" && (!job.leaseExpiresAt || job.leaseExpiresAt < new Date());
  if (job.status === "pending" || expired) await processStreamingImmediately(key, job.ownerSubAdminId ?? undefined);
  res.setHeader("Cache-Control", "no-store");
  res.json(GetUploadedStreamingResponse.parse({
    status: expired ? "pending" : job.status, progress: job.progress,
    stage: expired ? "recovering" : job.stage, error: job.error, playbackUrl: job.playbackUrl,
  }));
});

router.post("/streaming/retry", requireAdminOrSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  const parsed = RetryUploadedStreamingBody.safeParse(req.body);
  const key = parsed.success ? parsed.data.key : "";
  if (!isValidStoredVideoKey(key)) { res.status(400).json({ error: "Invalid video key" }); return; }
  const job = await streamingJobFor(key);
  if (!job || !await canAccessPreparation(req, key, job.ownerSubAdminId)) {
    res.status(404).json({ error: "Streaming preparation not found" }); return;
  }
  if (job.status !== "failed") { res.status(409).json({ error: "Only failed preparation can be retried" }); return; }
  await processStreamingImmediately(key, req.subAdmin?.id);
  res.json(RetryUploadedStreamingResponse.parse({ success: true }));
});

router.post("/multipart/abort", requireAdminOrSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  if (!isWasabiConfigured) {
    res.status(503).json({ error: "Storage not configured" });
    return;
  }
  const parsed = AbortMultipartUploadBody.safeParse(req.body);
  if (!parsed.success || !isValidVideoKey(parsed.data?.key ?? "")) {
    res.status(400).json({ error: parsed.success ? "Invalid video key" : parsed.error.message });
    return;
  }
  try {
    await abortMultipartUpload(parsed.data.key, parsed.data.uploadId);
    res.json(AbortMultipartUploadResponse.parse({ aborted: true }));
  } catch (err) {
    const errorName = err && typeof err === "object" && "name" in err ? String(err.name) : "";
    if (errorName === "NoSuchUpload") {
      res.json(AbortMultipartUploadResponse.parse({ aborted: false }));
      return;
    }
    req.log?.error?.({ err }, "multipart upload abort failed");
    res.status(500).json({ error: "Failed to cancel video upload" });
  }
});

export default router;
