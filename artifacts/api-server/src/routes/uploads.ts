import { Router } from "express";
import { isWasabiConfigured, makeKey, presignPutUrl, publicUrlFor } from "../lib/wasabi";
import { requireAdmin } from "../lib/admin-auth";
import { requireSubAdmin, type SubAdminAuthedRequest } from "../lib/sub-admin-auth";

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

export default router;
