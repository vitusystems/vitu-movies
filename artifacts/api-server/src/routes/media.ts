import { Router } from "express";
import { and, eq, or, sql } from "drizzle-orm";
import { db, moviesTable, seasonsSchema, mediaTranscodeJobsTable } from "@workspace/db";
import {
  getObject,
  isValidImageKey,
  isValidStoredVideoKey,
  keyFromPublicUrl,
  sourceIdForKey,
  publicUrlFor,
} from "../lib/wasabi";
import { hasMp4PlaybackCopy, mp4ObjectKey, queueMp4PlaybackCopy } from "../lib/mp4-playback";

const router = Router();
const SOURCE_ID = /^[a-f0-9]{64}$/;
const ASSET = /^(?:index\.m3u8|segment-[0-9]{5}\.ts)$/;
const IMAGE_CONTENT_TYPES = new Set([
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

router.get(["/movie/:movieId/:sourceId", "/movie/:movieId/:sourceId/playback.mp4"], async (req, res): Promise<void> => {
  const movieId = Number(req.params.movieId);
  const sourceId = typeof req.params.sourceId === "string" ? req.params.sourceId : "";
  if (!Number.isSafeInteger(movieId) || movieId <= 0 || !SOURCE_ID.test(sourceId)) {
    res.status(400).json({ error: "Invalid movie video path" });
    return;
  }

  const [movie] = await db.select({
    videoUrl: moviesTable.videoUrl,
    seasons: moviesTable.seasons,
  })
    .from(moviesTable)
    .where(and(eq(moviesTable.id, movieId), eq(moviesTable.isPublished, true)))
    .limit(1);
  if (!movie) {
    res.status(404).json({ error: "Movie not found" });
    return;
  }

  const parsedSeasons = seasonsSchema.safeParse(movie.seasons);
  const episodeUrls = parsedSeasons.success
    ? parsedSeasons.data.flatMap((season) => season.episodes.map((episode) => episode.url))
    : [];
  const key = [movie.videoUrl, ...episodeUrls]
    .map(keyFromPublicUrl)
    .find((candidate): candidate is string =>
      Boolean(candidate && isValidStoredVideoKey(candidate) && sourceIdForKey(candidate) === sourceId),
    );
  if (!key) {
    res.status(404).json({ error: "Movie video not found" });
    return;
  }

  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abortController.abort();
  });
  try {
    // Originals and copies have separate URLs, so byte ranges cannot switch files mid-playback.
    const compatiblePlayback = req.path.endsWith("/playback.mp4");
    if (compatiblePlayback && !await hasMp4PlaybackCopy(key)) {
      await queueMp4PlaybackCopy(key);
      res.setHeader("Retry-After", "15");
      res.setHeader("Cache-Control", "no-store");
      res.status(503).json({ error: "The browser-compatible playback copy is not ready yet" });
      return;
    }
    const playbackKey = compatiblePlayback ? mp4ObjectKey(key) : key;
    const object = await getObject(playbackKey, abortController.signal, req.header("range") ?? undefined);
    const contentType = object.contentType?.split(";")[0]?.trim().toLowerCase()
      || (key.toLowerCase().endsWith(".mp4") ? "video/mp4" : "application/octet-stream");
    res.setHeader("Content-Type", contentType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=3600");
    if (object.contentLength !== undefined) res.setHeader("Content-Length", String(object.contentLength));
    if (object.contentRange) {
      res.status(206);
      res.setHeader("Content-Range", object.contentRange);
    }
    object.body.on("error", (err) => {
      if (abortController.signal.aborted || res.destroyed) return;
      req.log?.error?.({ err, movieId, sourceId }, "Progressive video stream failed");
      if (!res.headersSent) res.status(502);
      res.end();
    });
    if (req.method === "HEAD") {
      object.body.destroy();
      res.end();
      return;
    }
    object.body.pipe(res);
  } catch (err) {
    if (abortController.signal.aborted) return;
    req.log?.error?.({ err, movieId, sourceId }, "Progressive video stream failed");
    res.status(502).json({ error: "Video stream is temporarily unavailable" });
  }
});

router.get("/image", async (req, res) => {
  const key = typeof req.query.key === "string" ? req.query.key : "";
  if (!isValidImageKey(key)) return res.status(400).json({ error: "Invalid image path" });

  try {
    const object = await getObject(key);
    const contentType = object.contentType?.split(";")[0]?.trim().toLowerCase();
    if (!contentType || !IMAGE_CONTENT_TYPES.has(contentType)) {
      object.body.destroy();
      return res.status(415).json({ error: "Unsupported image type" });
    }

    res.setHeader("Content-Type", contentType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400, immutable");
    if (object.contentLength !== undefined) res.setHeader("Content-Length", String(object.contentLength));
    object.body.on("error", () => {
      if (!res.headersSent) res.status(502);
      res.end();
    });
    return object.body.pipe(res);
  } catch (err) {
    req.log?.error?.({ err }, "Image proxy failed");
    return res.status(404).json({ error: "Image not found" });
  }
});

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
    res.setHeader(
      "Cache-Control",
      asset === "index.m3u8" ? "no-store" : "public, max-age=31536000, immutable",
    );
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

router.get("/streaming/:sourceId/:attempt/:asset", async (req, res): Promise<void> => {
  const sourceId = String(req.params.sourceId);
  const attempt = String(req.params.attempt);
  const asset = String(req.params.asset);
  if (!SOURCE_ID.test(sourceId) || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(attempt) || !ASSET.test(asset)) {
    res.status(400).json({ error: "Invalid streaming path" }); return;
  }
  const [job] = await db.select().from(mediaTranscodeJobsTable).where(and(
    eq(mediaTranscodeJobsTable.sourceId, `stream:${sourceId}`),
    eq(mediaTranscodeJobsTable.status, "ready"),
    eq(mediaTranscodeJobsTable.playbackUrl, `/api/media/streaming/${sourceId}/${attempt}/index.m3u8`),
  )).limit(1);
  if (!job?.sourceKey) { res.status(404).json({ error: "Streaming video not ready" }); return; }
  const originalUrl = publicUrlFor(job.sourceKey);
  const [published] = await db.select({ id: moviesTable.id }).from(moviesTable).where(and(
    eq(moviesTable.isPublished, true),
    or(eq(moviesTable.videoUrl, originalUrl), sql`EXISTS (
      SELECT 1 FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(${moviesTable.seasons}) = 'array' THEN ${moviesTable.seasons} ELSE '[]'::jsonb END
      ) AS season
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(season->'episodes') = 'array' THEN season->'episodes' ELSE '[]'::jsonb END
      ) AS episode WHERE episode->>'url' = ${originalUrl}
    )`),
  )).limit(1);
  if (!published) { res.status(404).json({ error: "Movie not published" }); return; }
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableEnded) controller.abort(); });
  try {
    const object = await getObject(`streaming-hls/${sourceId}/${attempt}/${asset}`, controller.signal, req.header("range"));
    res.setHeader("Content-Type", asset.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Accept-Ranges", "bytes");
    if (object.contentLength !== undefined) res.setHeader("Content-Length", object.contentLength);
    if (object.contentRange) { res.status(206); res.setHeader("Content-Range", object.contentRange); }
    object.body.on("error", (error) => {
      if (controller.signal.aborted) return;
      req.log.error({ err: error, sourceId, asset }, "Streaming chunk delivery failed");
      res.destroy();
    });
    if (req.method === "HEAD") { object.body.destroy(); res.end(); return; }
    object.body.pipe(res);
  } catch (error) {
    if (controller.signal.aborted) return;
    req.log.error({ err: error, sourceId, asset }, "Streaming asset could not be loaded");
    res.status(502).json({ error: "Streaming asset temporarily unavailable" });
  }
});

export default router;