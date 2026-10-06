import { and, eq, inArray } from "drizzle-orm";
import { db, mediaTranscodeJobsTable, moviesTable, seasonsSchema } from "@workspace/db";
import { headObject, keyFromPublicUrl, isValidStoredVideoKey } from "./wasabi";
import { streamingJobId } from "./streaming-playback";
import { processStreamingImmediately } from "./streaming-runner";
import { isBrowserPlayableMp4Key, publicUrlFor } from "./wasabi";
import { sendPushToAll } from "./push-helpers";
import { logger } from "./logger";

export class InvalidMovieVideoSourceError extends Error {}

function videoKeysFromUrls(videoUrls: string[]): string[] {
  const keys = new Set<string>();
  for (const url of videoUrls) {
    const key = keyFromPublicUrl(url);
    if (!key) continue;
    if (!isValidStoredVideoKey(key) || key.startsWith("playback-mp4/")) {
      throw new InvalidMovieVideoSourceError("Videos stored in Wasabi must be uploaded through the video uploader.");
    }
    keys.add(key);
  }
  return [...keys];
}

function movieVideoKeys(movie: typeof moviesTable.$inferSelect): string[] {
  const episodeUrls = seasonsSchema.safeParse(movie.seasons).success
    ? seasonsSchema.parse(movie.seasons).flatMap((season) => season.episodes.map((episode) => episode.url))
    : [];
  return videoKeysFromUrls([movie.videoUrl, ...episodeUrls]);
}

/** Verify originals, queue browser-compatible streams, and report current readiness. */
export async function verifyUploadedVideoUrls(videoUrls: string[], ownerSubAdminId?: number): Promise<boolean> {
  const keys = videoKeysFromUrls(videoUrls);
  return prepareVideoKeys(keys, ownerSubAdminId);
}

async function prepareVideoKeys(keys: string[], ownerSubAdminId?: number): Promise<boolean> {
  await Promise.all(keys.map((key) => headObject(key)));
  for (const key of keys) {
    if (!isBrowserPlayableMp4Key(key)) await processStreamingImmediately(key, ownerSubAdminId);
  }
  return (await movieStreamingReadinessForKeys(keys)).every(Boolean);
}

async function movieStreamingReadinessForKeys(keys: string[]): Promise<boolean[]> {
  if (!keys.length) return [];
  const processedKeys = keys.filter((key) => !isBrowserPlayableMp4Key(key));
  if (processedKeys.length === 0) return keys.map(() => true);
  const ids = [...new Set(processedKeys.map(streamingJobId))];
  const jobs = await db.select({
    sourceId: mediaTranscodeJobsTable.sourceId,
    status: mediaTranscodeJobsTable.status,
    progress: mediaTranscodeJobsTable.progress,
    playbackUrl: mediaTranscodeJobsTable.playbackUrl,
  }).from(mediaTranscodeJobsTable).where(inArray(mediaTranscodeJobsTable.sourceId, ids));
  const ready = new Set(jobs.filter((job) =>
    job.status === "ready" && job.progress === 100 && Boolean(job.playbackUrl),
  ).map((job) => job.sourceId));
  return keys.map((key) => isBrowserPlayableMp4Key(key) || ready.has(streamingJobId(key)));
}

export async function getMovieStreamingReadiness(
  movies: Array<typeof moviesTable.$inferSelect>,
): Promise<Map<number, boolean>> {
  const result = new Map<number, boolean>();
  const keysByMovie = new Map<number, string[]>();
  const allKeys = new Set<string>();
  for (const movie of movies) {
    try {
      const keys = movieVideoKeys(movie);
      keysByMovie.set(movie.id, keys);
      keys.forEach((key) => allKeys.add(key));
    } catch {
      keysByMovie.set(movie.id, []);
      result.set(movie.id, false);
    }
  }
  const keys = [...allKeys];
  const states = await movieStreamingReadinessForKeys(keys);
  const readyByKey = new Map(keys.map((key, index) => [key, states[index]]));
  for (const movie of movies) {
    if (result.has(movie.id)) continue;
    result.set(movie.id, (keysByMovie.get(movie.id) ?? []).every((key) => readyByKey.get(key) === true));
  }
  return result;
}

export async function notifyPublishedMovie(movie: typeof moviesTable.$inferSelect): Promise<void> {
  const tagline = [movie.genre, movie.year ? String(movie.year) : null, movie.isFree ? "FREE" : null]
    .filter(Boolean)
    .join(" • ");
  const body = movie.description
    ? movie.description.length > 140
      ? `${movie.description.slice(0, 137)}...`
      : movie.description
    : tagline;
  const image = movie.imageUrl.startsWith("https://") ? movie.imageUrl : undefined;

  await sendPushToAll({
    title: `🎬 New Movie: ${movie.title}`,
    body,
    url: `/movie/${movie.id}`,
    image,
    tag: `movie-${movie.id}`,
    data: { movieId: movie.id, kind: "new-movie" },
    actions: [
      { action: "watch", title: "Watch Now" },
      { action: "dismiss", title: "Dismiss" },
    ],
  });
}

/** Publish saved drafts as soon as the last required non-MP4 stream is ready. */
export async function publishDraftMoviesForVideo(key: string): Promise<void> {
  const drafts = await db.select().from(moviesTable).where(eq(moviesTable.isPublished, false));
  const sourceUrl = publicUrlFor(key);
  for (const movie of drafts) {
    const urls = movieVideoKeys(movie);
    if (!urls.includes(key) && movie.videoUrl !== sourceUrl) continue;
    await publishMovieWhenReady(movie.id);
  }
}

/** Keep old drafts in the recoverable queue without publishing them automatically. */
export async function prepareDraftMovieStreamsImmediately(): Promise<void> {
  const drafts = await db.select().from(moviesTable).where(eq(moviesTable.isPublished, false));
  if (drafts.length === 0) return;

  for (const movie of drafts) {
    try {
      await prepareVideoKeys(movieVideoKeys(movie), movie.uploadedById ?? undefined);
    } catch (error) {
      logger.warn({ err: error, movieId: movie.id }, "Uploaded video source is not available; keeping movie unpublished");
    }
  }
}

export async function publishMovieWhenReady(movieId: number): Promise<"not-found" | "not-ready" | "already-published" | "published"> {
  const [movie] = await db.select().from(moviesTable).where(eq(moviesTable.id, movieId)).limit(1);
  if (!movie) return "not-found";
  if (movie.isPublished) return "already-published";
  if ((await getMovieStreamingReadiness([movie])).get(movie.id) !== true) return "not-ready";

  const [published] = await db.update(moviesTable)
    .set({ isPublished: true })
    .where(and(
      eq(moviesTable.id, movieId),
      eq(moviesTable.isPublished, false),
    ))
    .returning();
  if (!published) return "already-published";

  await notifyPublishedMovie(published).catch((error) =>
    logger.error({ err: error, movieId: published.id }, "Failed to broadcast published movie"),
  );
  return "published";
}
