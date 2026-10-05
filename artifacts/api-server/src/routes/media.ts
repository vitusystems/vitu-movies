import { Router } from "express";
import { and, eq } from "drizzle-orm";
import { db, moviesTable, seasonsSchema } from "@workspace/db";
import {
  PrepareMoviePlaybackParams,
  PrepareMoviePlaybackResponse,
} from "@workspace/api-zod";
import {
  getTranscodeSourceKey,
  lookupTranscodeStatus,
  startTranscode,
} from "../lib/media-transcode";
import {
  getObject,
  isValidImageKey,
  isValidStoredVideoKey,
  keyFromPublicUrl,
  sourceIdForKey,
} from "../lib/wasabi";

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

router.get("/movie/:movieId/:sourceId", async (req, res): Promise<void> => {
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
    const object = await getObject(key, abortController.signal, req.header("range") ?? undefined);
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
      req.log?.error?.({ err, movieId, sourceId }, "Progressive video stream failed");
      if (!res.headersSent) res.status(502);
      res.end();
    });
    object.body.pipe(res);
  } catch (err) {
    if (abortController.signal.aborted) return;
    req.log?.error?.({ err, movieId, sourceId }, "Progressive video stream failed");
    res.status(502).json({ error: "Video stream is temporarily unavailable" });
  }
});

router.post("/movie/:movieId/:sourceId/prepare", async (req, res): Promise<void> => {
  const params = PrepareMoviePlaybackParams.safeParse({
    movieId: Number(req.params.movieId),
    sourceId: req.params.sourceId,
  });
  if (!params.success) {
    res.status(400).json({ error: "Invalid movie playback path" });
    return;
  }

  const [movie] = await db.select({
    videoUrl: moviesTable.videoUrl,
    seasons: moviesTable.seasons,
  })
    .from(moviesTable)
    .where(and(
      eq(moviesTable.id, params.data.movieId),
      eq(moviesTable.isPublished, true),
    ))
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
      Boolean(
        candidate
        && isValidStoredVideoKey(candidate)
        && sourceIdForKey(candidate) === params.data.sourceId,
      ),
    );
  if (!key) {
    res.status(404).json({ error: "Movie video not found" });
    return;
  }

  try {
    const existingJob = await lookupTranscodeStatus(sourceIdForKey(key));
    const job = existingJob?.status === "failed"
      ? existingJob
      : await startTranscode(key);
    const response = PrepareMoviePlaybackResponse.parse({
      sourceId: job.sourceId,
      status: job.status,
      progress: job.progress,
      stage: job.stage,
      playbackUrl: job.playbackUrl,
      error: job.error,
    });
    res.status(job.status === "pending" || job.status === "processing" ? 202 : 200).json(response);
  } catch (err) {
    req.log?.error?.(
      { err, movieId: params.data.movieId, sourceId: params.data.sourceId },
      "Compatible movie playback preparation failed",
    );
    res.status(503).json({ error: "Unable to prepare movie playback" });
  }
});

router.get("/source/:sourceId", async (req, res): Promise<void> => {
  const sourceId = typeof req.params.sourceId === "string" ? req.params.sourceId : "";
  if (!SOURCE_ID.test(sourceId)) {
    res.status(400).json({ error: "Invalid source ID" });
    return;
  }
  const key = await getTranscodeSourceKey(sourceId);
  if (!key || !isValidStoredVideoKey(key)) {
    res.status(404).json({ error: "Original video not found" });
    return;
  }

  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abortController.abort();
  });
  try {
    const object = await getObject(key, abortController.signal, req.header("range") ?? undefined);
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
      req.log?.error?.({ err, sourceId }, "Original video proxy failed");
      if (!res.headersSent) res.status(502);
      res.end();
    });
    object.body.pipe(res);
  } catch (err) {
    if (abortController.signal.aborted) return;
    req.log?.error?.({ err, sourceId }, "Original video proxy failed");
    res.status(404).json({ error: "Original video not found" });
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

export default router;