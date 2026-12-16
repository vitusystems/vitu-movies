import express, { Router } from "express";
import {
  AbortMultipartUploadBody,
  AbortMultipartUploadResponse,
  CompleteMultipartUploadBody,
  CompleteMultipartUploadResponse,
  PresignMultipartUploadPartBody,
  PresignMultipartUploadPartResponse,
  CheckVideoUploadDuplicateBody,
  CheckVideoUploadDuplicateResponse,
  StartMultipartUploadBody,
  StartMultipartUploadResponse,
} from "@workspace/api-zod";
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  findVideoDuplicate,
  findHashIndexedVideoDuplicate,
  headObject,
  isValidVideoKey,
  isWasabiConfigured,
  LEGACY_MULTIPART_VIDEO_PART_SIZE,
  makeKey,
  multipartVideoPartSizeForFile,
  presignPutUrl,
  presignUploadPartUrl,
  putObject,
  publicUrlFor,
} from "../lib/wasabi";
import { requireAdmin } from "../lib/admin-auth";
import { requireSubAdmin, type SubAdminAuthedRequest } from "../lib/sub-admin-auth";
import { imageUrlForClient } from "../lib/media-url";

const router = Router();
const MAX_IMAGE_UPLOAD_BYTES = 20 * 1024 * 1024;
const IMAGE_CONTENT_TYPES = new Set([
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function detectImageContentType(body: Buffer): string | null {
  if (body.length >= 8 && body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return "image/png";
  }
  if (body.length >= 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) {
    return "image/jpeg";
  }
  if (body.subarray(0, 6).toString("ascii").match(/^GIF8[79]a$/)) {
    return "image/gif";
  }
  if (body.length >= 2 && body[0] === 0x42 && body[1] === 0x4d) {
    return "image/bmp";
  }
  if (
    body.length >= 12
    && body.subarray(0, 4).toString("ascii") === "RIFF"
    && body.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (
    body.length >= 12
    && body.subarray(4, 8).toString("ascii") === "ftyp"
    && /^(?:avif|avis)$/.test(body.subarray(8, 12).toString("ascii"))
  ) {
    return "image/avif";
  }
  return null;
}

router.post(
  "/image",
  requireAdminOrSubAdmin,
  express.raw({
    type: [...IMAGE_CONTENT_TYPES, "application/octet-stream"],
    limit: MAX_IMAGE_UPLOAD_BYTES,
  }),
  async (req, res): Promise<void> => {
    if (!isWasabiConfigured) {
      res.status(503).json({ error: "Storage not configured" });
      return;
    }

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: "An image file is required" });
      return;
    }

    const contentType = detectImageContentType(req.body);
    if (!contentType || !IMAGE_CONTENT_TYPES.has(contentType)) {
      res.status(415).json({ error: "Choose a supported image file (AVIF, BMP, GIF, JPEG, PNG, or WebP)" });
      return;
    }

    const extension = contentType === "image/jpeg" ? "jpg" : contentType.slice("image/".length);
    const key = makeKey("images", `announcement.${extension}`);
    try {
      await putObject(key, req.body, contentType);
      res.status(201).json({
        key,
        publicUrl: publicUrlFor(key),
        previewUrl: imageUrlForClient(publicUrlFor(key), req) ?? publicUrlFor(key),
        contentType,
        size: req.body.length,
      });
    } catch (err) {
      req.log?.error?.({ err }, "image upload failed");
      res.status(500).json({ error: "Could not save the image. Please retry." });
    }
  },
);

// Either an admin or a VJ can request an upload URL.
function requireAdminOrSubAdmin(req: SubAdminAuthedRequest, res: any, next: any) {
  if (req.header("x-admin-token")) return requireAdmin(req, res, next);
  return requireSubAdmin(req, res, next);
}

const conversionDisabled = (_req: SubAdminAuthedRequest, res: any) =>
  res.status(410).json({ error: "Video conversion is disabled. Use the uploaded source file." });
router.post("/transcode", requireAdminOrSubAdmin, conversionDisabled);
router.get("/transcode/:sourceId", requireAdminOrSubAdmin, conversionDisabled);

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

router.post("/duplicates/check", requireAdminOrSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  if (!isWasabiConfigured) {
    res.status(503).json({ error: "Storage not configured" });
    return;
  }
  const parsed = CheckVideoUploadDuplicateBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  try {
    const duplicate = await findVideoDuplicate(
      parsed.data.sha256,
      parsed.data.size,
      parsed.data.filename,
    );
    res.json(CheckVideoUploadDuplicateResponse.parse(duplicate
      ? { duplicate: true, ...duplicate }
      : { duplicate: false }));
  } catch (err) {
    req.log?.error?.({ err }, "video duplicate check failed");
    res.status(500).json({ error: "Could not check storage for an identical video" });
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
  try {
    const duplicate = await findHashIndexedVideoDuplicate(parsed.data.sha256, parsed.data.size);
    if (duplicate) {
      res.json(StartMultipartUploadResponse.parse({
        duplicate: true,
        key: duplicate.key,
        publicUrl: duplicate.publicUrl,
      }));
      return;
    }
    const extension = parsed.data.filename.match(/\.([a-zA-Z0-9]{1,8})$/)?.[1]?.toLowerCase() ?? "mp4";
    const hashedKey = `videos/by-hash/${parsed.data.sha256}/source.${extension}`;
    const uploadId = await createMultipartUpload(hashedKey, parsed.data.contentType);
    res.status(200).json(StartMultipartUploadResponse.parse({
      duplicate: false,
      uploadId,
      key: hashedKey,
      publicUrl: publicUrlFor(hashedKey),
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
  const allowedPartCounts = new Set([
    Math.ceil(expectedSize / multipartVideoPartSizeForFile(expectedSize)),
    Math.ceil(expectedSize / multipartVideoPartSizeForFile(expectedSize, LEGACY_MULTIPART_VIDEO_PART_SIZE)),
  ]);
  if (
    !allowedPartCounts.has(parts.length)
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

router.get("/streaming", requireAdminOrSubAdmin, conversionDisabled);
router.post("/streaming/retry", requireAdminOrSubAdmin, conversionDisabled);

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
