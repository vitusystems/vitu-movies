import { Router } from "express";
import { getObject } from "../lib/wasabi";

const router = Router();
const SOURCE_ID = /^[a-f0-9]{64}$/;
const ASSET = /^(?:index\.m3u8|segment-[0-9]{5}\.ts)$/;

router.get("/hls/:sourceId/:asset", async (req, res) => {
  const sourceId = typeof req.params.sourceId === "string" ? req.params.sourceId : "";
  const asset = typeof req.params.asset === "string" ? req.params.asset : "";
  if (!SOURCE_ID.test(sourceId) || !ASSET.test(asset)) {
    return res.status(400).json({ error: "Invalid media path" });
  }
  try {
    const object = await getObject(`hls/${sourceId}/${asset}`);
    res.setHeader(
      "Content-Type",
      asset.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t",
    );
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    if (object.contentLength !== undefined) res.setHeader("Content-Length", String(object.contentLength));
    object.body.on("error", () => {
      if (!res.headersSent) res.status(502);
      res.end();
    });
    return object.body.pipe(res);
  } catch {
    return res.status(404).json({ error: "Media asset not found" });
  }
});

export default router;