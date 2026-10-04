import { Router } from "express";
import { isWasabiConfigured, makeKey, presignPutUrl, publicUrlFor } from "../lib/wasabi";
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
