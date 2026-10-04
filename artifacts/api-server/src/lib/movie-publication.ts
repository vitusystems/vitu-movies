import { and, eq, inArray } from "drizzle-orm";
import { db, mediaTranscodeJobsTable, moviesTable, seasonsSchema } from "@workspace/db";
import { keyFromPublicUrl, isValidVideoKey, sourceIdForKey } from "./wasabi";
import { sendPushToAll } from "./push-helpers";
import { logger } from "./logger";

function movieVideoKeys(movie: typeof moviesTable.$inferSelect): string[] {
  const episodeUrls = seasonsSchema.safeParse(movie.seasons).success
    ? seasonsSchema.parse(movie.seasons).flatMap((season) => season.episodes.map((episode) => episode.url))
    : [];
  return [...new Set([movie.videoUrl, ...episodeUrls]
    .map(keyFromPublicUrl)
    .filter((key): key is string => Boolean(key && isValidVideoKey(key))))];
}

/**
 * Publishes complete drafts only after every Wasabi video has a ready HLS job.
 * The conditional update is the single-winner gate for subscriber notifications.
 */
export async function publishReadyDraftMovies(): Promise<void> {
  const drafts = await db.select().from(moviesTable).where(eq(moviesTable.isPublished, false));
  if (drafts.length === 0) return;

  const keysByMovie = new Map(drafts.map((movie) => [movie.id, movieVideoKeys(movie)]));
  const sourceIds = [...new Set([...keysByMovie.values()].flat().map(sourceIdForKey))];
  const jobs = sourceIds.length
    ? await db
      .select({ sourceId: mediaTranscodeJobsTable.sourceId, status: mediaTranscodeJobsTable.status })
      .from(mediaTranscodeJobsTable)
      .where(inArray(mediaTranscodeJobsTable.sourceId, sourceIds))
    : [];
  const statusBySourceId = new Map(jobs.map((job) => [job.sourceId, job.status]));

  for (const movie of drafts) {
    const sourceIdsForMovie = (keysByMovie.get(movie.id) ?? []).map(sourceIdForKey);
    if (sourceIdsForMovie.some((sourceId) => statusBySourceId.get(sourceId) !== "ready")) continue;

    const [published] = await db.update(moviesTable)
      .set({ isPublished: true })
      .where(and(
        eq(moviesTable.id, movie.id),
        eq(moviesTable.isPublished, false),
      ))
      .returning();
    if (!published) continue;

    const tagline = [published.genre, published.year ? String(published.year) : null, published.isFree ? "FREE" : null]
      .filter(Boolean)
      .join(" • ");
    const body = published.description
      ? published.description.length > 140
        ? `${published.description.slice(0, 137)}...`
        : published.description
      : tagline;
    const image = published.imageUrl.startsWith("https://") ? published.imageUrl : undefined;

    void sendPushToAll({
      title: `🎬 New Movie: ${published.title}`,
      body,
      url: `/movie/${published.id}`,
      image,
      tag: `movie-${published.id}`,
      data: { movieId: published.id, kind: "new-movie" },
      actions: [
        { action: "watch", title: "Watch Now" },
        { action: "dismiss", title: "Dismiss" },
      ],
    }).catch((error) => logger.error({ err: error, movieId: published.id }, "Failed to broadcast ready movie"));
  }
}