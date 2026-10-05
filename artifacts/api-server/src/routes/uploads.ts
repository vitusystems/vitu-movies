import { Router } from "express";
import {
  AbortMultipartUploadBody,
  AbortMultipartUploadResponse,
  CompleteMultipartUploadBody,
  CompleteMultipartUploadResponse,
  PresignMultipartUploadPartBody,
  PresignMultipartUploadPartResponse,
  StartMultipartUploadBody,
  StartMultipartUploadResponse,
} from "@workspace/api-zod";
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  headObject,
  isValidVideoKey,
  isWasabiConfigured,
  makeKey,
  multipartVideoPartSizeForFile,
  presignPutUrl,
  presignUploadPartUrl,
  publicUrlFor,
} from "../lib/wasabi";
import { requireAdmin } from "../lib/admin-auth";
import { requireSubAdmin, type SubAdminAuthedRequest } from "../lib/sub-admin-auth";
import {
  getTranscodeStatusForApi,
  startTranscode,
  TranscodeJobAccessError,
} from "../lib/media-transcode";

const router = Router();

// Either an admin or a VJ can request an upload URL.
function requireAdminOrSubAdmin(req: SubAdminAuthedRequest, res: any, next: any) {
  if (req.header("x-admin-token")) return requireAdmin(req, res, next);
  return requireSubAdmin(req, res, next);
}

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
    void startTranscode(key, req.subAdmin?.id).catch((err) => {
      req.log?.error?.({ err }, "uploaded video stream preparation could not be queued");
    });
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

router.post("/transcode", requireAdminOrSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const key = req.body?.key;
  if (typeof key !== "string") return res.status(400).json({ error: "key required" });
  try {
    const job = await startTranscode(key, req.subAdmin?.id);
    return res.status(202).json({
      sourceId: job.sourceId,
      status: job.status,
      progress: job.progress,
      stage: job.stage,
      playbackUrl: job.playbackUrl,
      error: job.error,
    });
  } catch (err) {
    if (err instanceof TranscodeJobAccessError) {
      return res.status(404).json({ error: "Transcode job not found" });
    }
    const message = err instanceof Error ? err.message : "Invalid video key";
    if (message.includes("valid videos/")) return res.status(400).json({ error: message });
    req.log?.error?.({ err }, "transcode request failed");
    return res.status(503).json({ error: "Unable to start transcoding" });
  }
});

router.get("/transcode/:sourceId", requireAdminOrSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const sourceId = typeof req.params.sourceId === "string" ? req.params.sourceId : "";
  if (!/^[a-f0-9]{64}$/.test(sourceId)) {
    return res.status(400).json({ error: "Invalid sourceId" });
  }
  res.setHeader("Cache-Control", "no-store");
  const job = await getTranscodeStatusForApi(sourceId, req.subAdmin?.id);
  if (!job) return res.status(404).json({ error: "Transcode job not found" });
  return res.json({
    sourceId: job.sourceId,
    status: job.status,
    progress: job.progress,
    stage: job.stage,
    playbackUrl: job.playbackUrl,
    error: job.error,
  });
});

export default router;
