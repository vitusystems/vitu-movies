import { and, eq, isNotNull } from "drizzle-orm";
import { db, movieSearchesTable, moviesTable, seasonsSchema, usersTable } from "@workspace/db";
import { headObject, keyFromPublicUrl, isValidStoredVideoKey } from "./wasabi";
import { normalizeMovieSearchText } from "./movie-search-normalization";
import { sendPushToAllExcept, sendPushToUser } from "./push-helpers";
import { logger } from "./logger";
import { sendWhatsAppMovieAnnouncement } from "./whatsapp-movie-announcements";

export class InvalidMovieVideoSourceError extends Error {}

function videoKeysFromUrls(videoUrls: string[]): string[] {
  const keys = new Set<string>();
  for (const url of videoUrls) {
    const key = keyFromPublicUrl(url);
    if (!key) {
      let externalUrl: URL;
      try { externalUrl = new URL(url); }
      catch { throw new InvalidMovieVideoSourceError("Movie links must be direct HTTPS video-file URLs."); }
      if (externalUrl.protocol !== "https:" || externalUrl.username || externalUrl.password) {
        throw new InvalidMovieVideoSourceError("Movie links must be direct HTTPS video-file URLs. Use the file URL, not a webpage or share link.");
      }
      continue;
    }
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

/** Verify uploaded source objects; HLS copies are prepared only when a TV requests them. */
export async function verifyUploadedVideoUrls(videoUrls: string[], _ownerSubAdminId?: number): Promise<boolean> {
  const keys = videoKeysFromUrls(videoUrls);
  await Promise.all(keys.map((key) => headObject(key)));
  return true;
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
      result.set(movie.id, false);
    }
  }
  const objectChecks = await Promise.all([...allKeys].map(async (key) => {
    try { await headObject(key); return [key, true] as const; }
    catch { return [key, false] as const; }
  }));
  const exists = new Map(objectChecks);
  for (const movie of movies) {
    if (!result.has(movie.id)) {
      result.set(movie.id, (keysByMovie.get(movie.id) ?? []).every((key) => exists.get(key) === true));
    }
  }
  return result;
}

export async function notifyPublishedMovie(movie: typeof moviesTable.$inferSelect): Promise<void> {
  const whatsappAnnouncement = movie.uploadedById === null
    ? sendWhatsAppMovieAnnouncement(movie).catch((error) => {
      logger.error({ err: error, movieId: movie.id }, "Failed to send WhatsApp movie announcement");
    })
    : Promise.resolve();

  const tagline = [movie.genre, movie.year ? String(movie.year) : null, movie.isFree ? "FREE" : null]
    .filter(Boolean)
    .join(" • ");
  const body = movie.description
    ? movie.description.length > 140
      ? `${movie.description.slice(0, 137)}...`
      : movie.description
    : tagline;
  const image = movie.imageUrl.startsWith("https://") ? movie.imageUrl : undefined;

  const broadcast = {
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
  };

  let personalizedRecipients: string[] = [];
  try {
    personalizedRecipients = await notifySearchersOfPublishedMovie(movie, image);
  } catch (error) {
    logger.error({ err: error, movieId: movie.id }, "Failed to notify viewers who searched for this movie");
  }
  await Promise.all([
    sendPushToAllExcept(personalizedRecipients, broadcast),
    whatsappAnnouncement,
  ]);
}

async function notifySearchersOfPublishedMovie(
  movie: typeof moviesTable.$inferSelect,
  image: string | undefined,
): Promise<string[]> {
  const searches = await db
    .selectDistinct({
      normalizedQuery: movieSearchesTable.normalizedQuery,
      clerkUserId: usersTable.clerkUserId,
    })
    .from(movieSearchesTable)
    .innerJoin(usersTable, eq(movieSearchesTable.userId, usersTable.id))
    .where(and(
      eq(movieSearchesTable.isFound, false),
      isNotNull(usersTable.clerkUserId),
    ));

  const searchableFields = [
    movie.title,
    movie.actors ?? "",
    movie.vj ?? "",
    movie.description,
    String(movie.year),
  ].map(normalizeMovieSearchText);
  const matchingUsers = Array.from(new Set(
    searches
      .filter((search) => searchableFields.some((field) => field.includes(search.normalizedQuery)))
      .map((search) => search.clerkUserId)
      .filter((clerkUserId): clerkUserId is string => Boolean(clerkUserId)),
  ));

  const results = await Promise.all(matchingUsers.map(async (clerkUserId) => {
    const result = await sendPushToUser(clerkUserId, {
      title: `Available now: ${movie.title}`,
      body: "A movie you searched for is now available on Vitu Movies.",
      url: `/movie/${movie.id}`,
      image,
      tag: `movie-availability-${movie.id}`,
      data: { movieId: movie.id, kind: "search-availability" },
    });
    return result.sent > 0 ? clerkUserId : null;
  }));

  return results.filter((clerkUserId): clerkUserId is string => clerkUserId !== null);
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
