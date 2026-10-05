import { and, eq } from "drizzle-orm";
import { db, moviesTable, seasonsSchema } from "@workspace/db";
import { headObject, keyFromPublicUrl, isValidVideoKey } from "./wasabi";
import { sendPushToAll } from "./push-helpers";
import { logger } from "./logger";

export class InvalidMovieVideoSourceError extends Error {}

function videoKeysFromUrls(videoUrls: string[]): string[] {
  const keys = new Set<string>();
  for (const url of videoUrls) {
    const key = keyFromPublicUrl(url);
    if (!key) continue;
    if (!isValidVideoKey(key)) {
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

/** Confirm that every uploaded Wasabi source exists before a movie is made public. */
export async function verifyUploadedVideoUrls(videoUrls: string[]): Promise<void> {
  const keys = videoKeysFromUrls(videoUrls);
  await Promise.all(keys.map((key) => headObject(key)));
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

/**
 * Publishes uploaded drafts once their source objects exist; HLS jobs are not required.
 * The conditional update is the single-winner gate for subscriber notifications.
 */
export async function publishReadyDraftMovies(): Promise<void> {
  const drafts = await db.select().from(moviesTable).where(eq(moviesTable.isPublished, false));
  if (drafts.length === 0) return;

  for (const movie of drafts) {
    try {
      await Promise.all(movieVideoKeys(movie).map((key) => headObject(key)));
    } catch (error) {
      logger.warn({ err: error, movieId: movie.id }, "Uploaded video source is not available; keeping movie unpublished");
      continue;
    }

    const [published] = await db.update(moviesTable)
      .set({ isPublished: true })
      .where(and(
        eq(moviesTable.id, movie.id),
        eq(moviesTable.isPublished, false),
      ))
      .returning();
    if (!published) continue;

    await notifyPublishedMovie(published).catch((error) =>
      logger.error({ err: error, movieId: published.id }, "Failed to broadcast published movie"),
    );
  }
}