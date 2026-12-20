import { Router, type Request } from "express";
import { randomUUID } from "node:crypto";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { moviesTable, downloadsTable, usersTable, likesTable, vjDailyViewsTable, movieWatchSessionsTable, movieDeviceViewsTable, seasonsSchema } from "@workspace/db";
import { eq, ilike, and, gte, sql, or, desc, inArray, ne, count } from "drizzle-orm";
import {
  ListMoviesQueryParams,
  CreateMovieBody,
  UpdateMovieBody,
  GetMovieParams,
  UpdateMovieParams,
  DeleteMovieParams,
  IncrementMovieViewBody,
  StartMovieWatchSessionBody,
  UpdateMovieWatchSessionBody,
  RecordMovieDownloadBody,
  RecordMovieDownloadParams,
  RecordMovieDownloadResponse,
} from "@workspace/api-zod";
import { canDownloadWithPlan, canEarnVjWatchHours, isSubscriptionActive } from "../lib/subscription-entitlements";
import { requireAdmin } from "../lib/admin-auth";
import { isValidStoredVideoKey, keyFromPublicUrl, presignDownloadUrl, presignPlaybackUrl } from "../lib/wasabi";
import { imageUrlForClient } from "../lib/media-url";
import { movieDescriptionPreview } from "../lib/movie-description-preview";
import { queueStreamingPlayback, streamingJobFor } from "../lib/streaming-playback";
import {
  InvalidMovieVideoSourceError,
  getMovieStreamingReadiness,
  publishMovieWhenReady,
  verifyUploadedVideoUrls,
} from "../lib/movie-publication";

const router = Router();
const MAX_WATCH_HEARTBEAT_SECONDS = 30;

function decodeMovieShareToken(token: string): number | null {
  const match = /^v1_([A-Za-z0-9_-]+)$/.exec(token);
  if (!match) return null;
  try {
    const base64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
    const decoded = Buffer.from(base64 + "=".repeat((4 - (base64.length % 4)) % 4), "base64").toString("utf8");
    if (!/^[1-9]\d*$/.test(decoded)) return null;
    const id = Number(decoded);
    return Number.isSafeInteger(id) ? id : null;
  } catch {
    return null;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]!);
}

router.get("/share/:token", async (req, res) => {
  const movieId = decodeMovieShareToken(req.params.token);
  if (!movieId) return res.status(404).send("Movie not found");

  const [movie] = await db.select({
    title: moviesTable.title,
    description: moviesTable.description,
    imageUrl: moviesTable.imageUrl,
  }).from(moviesTable).where(and(
    eq(moviesTable.id, movieId),
    eq(moviesTable.isPublished, true),
  )).limit(1);
  if (!movie) return res.status(404).send("Movie not found");

  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : req.protocol;
  const host = (req.get("x-forwarded-host") ?? req.get("host"))?.split(",")[0]?.trim();
  if (!host || /[\\/?#@\s]/.test(host)) return res.status(400).send("Invalid host");
  const origin = new URL(`${protocol}://${host}`).origin;
  const appUrl = new URL(`/m/${encodeURIComponent(req.params.token)}`, origin).toString();
  const posterUrl = imageUrlForClient(movie.imageUrl, req);
  const poster = posterUrl ? new URL(posterUrl, origin) : null;
  if (poster?.pathname === "/api/media/image") {
    poster.protocol = `${protocol}:`;
    poster.host = host;
  }
  const absolutePosterUrl = poster?.toString() ?? "";
  const title = escapeHtml(movie.title);
  const description = escapeHtml(movieDescriptionPreview(movie.description));
  const image = escapeHtml(absolutePosterUrl);
  const safeAppUrl = escapeHtml(appUrl);

  res.set({
    "Cache-Control": "public, max-age=300",
    "Content-Type": "text/html; charset=utf-8",
    "X-Robots-Tag": "noindex",
  });
  return res.send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | Vitu Movies</title><meta name="description" content="${description}">
<meta property="og:type" content="website"><meta property="og:title" content="${title}">
<meta property="og:description" content="${description}"><meta property="og:image" content="${image}">
<meta property="og:url" content="${safeAppUrl}"><meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${image}"><meta http-equiv="refresh" content="0;url=${safeAppUrl}">
<link rel="canonical" href="${safeAppUrl}"><script>location.replace(${JSON.stringify(appUrl)})</script>
</head><body><p>Opening <a href="${safeAppUrl}">${title}</a> in Vitu Movies…</p></body></html>`);
});

function episodeVideoUrls(seasons: unknown): string[] {
  const parsed = seasonsSchema.safeParse(seasons);
  return parsed.success ? parsed.data.flatMap((season) => season.episodes.map((episode) => episode.url)) : [];
}

async function getLikeCounts(movieIds: number[]): Promise<Map<number, number>> {
  if (movieIds.length === 0) return new Map();
  const rows = await db
    .select({ movieId: likesTable.movieId, likeCount: count() })
    .from(likesTable)
    .where(inArray(likesTable.movieId, movieIds))
    .groupBy(likesTable.movieId);
  return new Map(rows.map((row) => [row.movieId, Number(row.likeCount)]));
}

function normalizeMatchText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function matchTerms(value: string | null | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(/[,;|\/\n•]+|\s+(?:and|&)\s+/i)
      .map(normalizeMatchText)
      .filter(Boolean),
  );
}

function relatedMovieScore(
  current: typeof moviesTable.$inferSelect,
  candidate: typeof moviesTable.$inferSelect,
): number {
  let score = 0;
  const currentGenres = matchTerms(current.genre);
  const candidateGenres = matchTerms(candidate.genre);
  if ([...currentGenres].some((genre) => candidateGenres.has(genre))) score += 4;

  const currentActors = matchTerms(current.actors);
  const candidateActors = matchTerms(candidate.actors);
  const sharedActors = [...currentActors].filter((actor) => candidateActors.has(actor)).length;
  score += Math.min(sharedActors, 3) * 2;

  const currentVj = normalizeMatchText(current.vj);
  if (currentVj && currentVj === normalizeMatchText(candidate.vj)) score += 3;
  return score;
}

function isBooleanQueryValue(value: unknown): boolean {
  return value === undefined || value === true || value === false || value === "true" || value === "false";
}

function normalizeBooleanQueryValue(value: unknown): unknown {
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}

router.get("/", async (req, res) => {
  if (!isBooleanQueryValue(req.query.isFree) || !isBooleanQueryValue(req.query.isClearCopy)) {
    return res.status(400).json({ error: "Invalid query params" });
  }
  const query = ListMoviesQueryParams.safeParse({
    ...req.query,
    isFree: normalizeBooleanQueryValue(req.query.isFree),
    isClearCopy: normalizeBooleanQueryValue(req.query.isClearCopy),
  });
  if (!query.success) {
    return res.status(400).json({ error: "Invalid query params" });
  }
  const { genre, isFree, isClearCopy, search, limit = 50, offset = 0 } = query.data;
  const vj = req.query.vj as string | undefined;
  const actor = req.query.actor as string | undefined;
  const year = req.query.year ? Number(req.query.year) : undefined;

  const conditions = [eq(moviesTable.isPublished, true)];
  if (genre) conditions.push(sql`lower(trim(${moviesTable.genre})) = lower(trim(${genre}))`);
  if (isFree !== undefined) conditions.push(eq(moviesTable.isFree, isFree));
  if (isClearCopy !== undefined) conditions.push(eq(moviesTable.isClearCopy, isClearCopy));
  if (vj) conditions.push(ilike(moviesTable.vj, `%${vj}%`));
  if (!isNaN(year ?? NaN) && year) conditions.push(eq(moviesTable.year, year));
  if (search) {
    conditions.push(
      or(
        ilike(moviesTable.title, `%${search}%`),
        ilike(moviesTable.actors, `%${search}%`),
        ilike(moviesTable.vj, `%${search}%`),
        ilike(moviesTable.description, `%${search}%`),
        sql`${moviesTable.year}::text ilike ${"%" + search + "%"}`
      )!
    );
  }
  if (actor) conditions.push(ilike(moviesTable.actors, `%${actor}%`));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [movies, countResult] = await Promise.all([
    db.select().from(moviesTable).where(whereClause).limit(limit).offset(offset).orderBy(desc(moviesTable.createdAt)),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(whereClause),
  ]);
  const likeCounts = await getLikeCounts(movies.map((movie) => movie.id));

  return res.json({
    movies: await Promise.all(movies.map((movie) => formatMovie(movie, req, likeCounts.get(movie.id) ?? 0))),
    total: Number(countResult[0]?.count ?? 0),
  });
});

router.get("/admin", requireAdmin, async (req, res) => {
  const query = ListMoviesQueryParams.safeParse({
    ...req.query,
    isFree: normalizeBooleanQueryValue(req.query.isFree),
    isClearCopy: normalizeBooleanQueryValue(req.query.isClearCopy),
  });
  if (!query.success) return res.status(400).json({ error: "Invalid query params" });

  const { search, limit = 50, offset = 0 } = query.data;
  const conditions = [];
  if (search) {
    conditions.push(or(
      ilike(moviesTable.title, `%${search}%`),
      ilike(moviesTable.actors, `%${search}%`),
      ilike(moviesTable.vj, `%${search}%`),
      ilike(moviesTable.description, `%${search}%`),
      sql`${moviesTable.year}::text ilike ${"%" + search + "%"}`,
    )!);
  }
  const whereClause = conditions.length ? and(...conditions) : undefined;
  const [movies, countResult] = await Promise.all([
    db.select().from(moviesTable).where(whereClause).limit(limit).offset(offset).orderBy(desc(moviesTable.createdAt)),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(whereClause),
  ]);
  const likeCounts = await getLikeCounts(movies.map((movie) => movie.id));
  const streamingReadiness = await getMovieStreamingReadiness(movies);

  return res.json({
    movies: await Promise.all(movies.map(async (movie) => ({
      ...await formatMovie(movie, req, likeCounts.get(movie.id) ?? 0),
      isPublished: movie.isPublished,
      streamingReady: streamingReadiness.get(movie.id) ?? false,
    }))),
    total: Number(countResult[0]?.count ?? 0),
  });
});

router.get("/admin/duplicates", requireAdmin, async (req, res) => {
  const title = String(req.query.title ?? "").trim();
  const externalId = String(req.query.externalMovieId ?? "").trim();
  const videoUrl = String(req.query.videoUrl ?? "").trim();
  if (!title && !externalId && !videoUrl) return res.json([]);
  const matches = await db.select({
    id: moviesTable.id, title: moviesTable.title, vj: moviesTable.vj,
    isClearCopy: moviesTable.isClearCopy, parentMovieId: moviesTable.parentMovieId,
  }).from(moviesTable).where(or(
    title ? sql`lower(trim(${moviesTable.title})) = lower(trim(${title}))` : undefined,
    externalId ? eq(moviesTable.externalMovieId, externalId) : undefined,
    videoUrl ? eq(moviesTable.videoUrl, videoUrl) : undefined,
  )).limit(5);
  return res.json(matches);
});

router.post("/:id/publish", requireAdmin, async (req, res): Promise<void> => {
  const params = GetMovieParams.safeParse(req.params);
  if (!params.success || params.data.id < 1) {
    res.status(400).json({ error: "Invalid movie id" }); return;
  }
  const result = await publishMovieWhenReady(params.data.id);
  if (result === "not-found") { res.status(404).json({ error: "Movie not found" }); return; }
  if (result === "not-ready") {
    res.status(409).json({ error: "Uploaded movie source files are not available yet." }); return;
  }
  res.json({ success: true, isPublished: true });
});

router.post("/:id/mp4-retry", requireAdmin, async (req, res): Promise<void> => {
  res.status(410).json({ error: "MP4 processing is disabled. Browser-playable MP4 originals are used directly." });
});

router.get("/featured", async (req, res) => {
  const movies = await db
    .select()
    .from(moviesTable)
    .where(and(eq(moviesTable.isFeatured, true), eq(moviesTable.isPublished, true)))
    .orderBy(desc(moviesTable.createdAt))
    .limit(5);
  const likeCounts = await getLikeCounts(movies.map((movie) => movie.id));
  return res.json(await Promise.all(movies.map((movie) => formatMovie(movie, req, likeCounts.get(movie.id) ?? 0))));
});

router.get("/most-watched", async (req, res) => {
  const movies = await db.select().from(moviesTable)
    .where(eq(moviesTable.isPublished, true))
    .orderBy(desc(moviesTable.viewCount), desc(moviesTable.createdAt))
    .limit(24);
  const likeCounts = await getLikeCounts(movies.map((movie) => movie.id));
  return res.json(await Promise.all(movies.map((movie) => formatMovie(movie, req, likeCounts.get(movie.id) ?? 0))));
});

router.get("/vjs", async (_req, res) => {
  const rows = await db.selectDistinct({ vj: moviesTable.vj }).from(moviesTable).where(and(
    eq(moviesTable.isPublished, true),
    sql`${moviesTable.vj} is not null and ${moviesTable.vj} != ''`,
  ));
  return res.json(rows.map((r) => r.vj).filter(Boolean));
});

router.get("/stats", async (_req, res) => {
  const [total, free, paid, featured, byGenre] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(eq(moviesTable.isPublished, true)),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(and(eq(moviesTable.isPublished, true), eq(moviesTable.isFree, true))),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(and(eq(moviesTable.isPublished, true), eq(moviesTable.isFree, false))),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(and(eq(moviesTable.isPublished, true), eq(moviesTable.isFeatured, true))),
    db.select({ genre: moviesTable.genre, count: sql<number>`count(*)` }).from(moviesTable).where(eq(moviesTable.isPublished, true)).groupBy(moviesTable.genre),
  ]);
  return res.json({
    total: Number(total[0]?.count ?? 0),
    free: Number(free[0]?.count ?? 0),
    paid: Number(paid[0]?.count ?? 0),
    featured: Number(featured[0]?.count ?? 0),
    byGenre: byGenre.map((r) => ({ genre: r.genre, count: Number(r.count) })),
  });
});

router.get("/genres", async (_req, res) => {
  const rows = await db.selectDistinctOn([sql`lower(trim(${moviesTable.genre}))`], {
    genre: moviesTable.genre,
    createdAt: moviesTable.createdAt,
    id: moviesTable.id,
  }).from(moviesTable).where(and(
    eq(moviesTable.isPublished, true),
    sql`trim(${moviesTable.genre}) <> ''`,
  )).orderBy(
    sql`lower(trim(${moviesTable.genre}))`,
    desc(moviesTable.createdAt),
    desc(moviesTable.id),
  );
  return res.json(rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((row) => row.genre.trim()));
});

router.get("/vjs-list", async (_req, res) => {
  const rows = await db.selectDistinct({ vj: moviesTable.vj }).from(moviesTable).where(and(
    eq(moviesTable.isPublished, true),
    sql`${moviesTable.vj} is not null and trim(${moviesTable.vj}) != ''`,
  ));
  return res.json(rows.map((r) => r.vj).filter(Boolean));
});

router.get("/:id/related", async (req, res) => {
  const params = GetMovieParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  const [current] = await db
    .select()
    .from(moviesTable)
    .where(and(eq(moviesTable.id, params.data.id), eq(moviesTable.isPublished, true)))
    .limit(1);
  if (!current) return res.status(404).json({ error: "Movie not found" });

  const candidates = await db
    .select()
    .from(moviesTable)
    .where(and(ne(moviesTable.id, current.id), eq(moviesTable.isPublished, true)));
  const related = candidates
    .map((movie) => ({ movie, score: relatedMovieScore(current, movie) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) =>
      b.score - a.score
      || Number(b.movie.viewCount ?? 0) - Number(a.movie.viewCount ?? 0)
      || a.movie.title.localeCompare(b.movie.title),
    )
    .slice(0, 8);

  const likeCounts = await getLikeCounts(related.map(({ movie }) => movie.id));
  return res.json(await Promise.all(related.map(({ movie }) =>
    formatMovie(movie, req, likeCounts.get(movie.id) ?? 0),
  )));
});

router.get("/:id", async (req, res) => {
  const params = GetMovieParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  const movie = await db.select().from(moviesTable)
    .where(and(eq(moviesTable.id, params.data.id), eq(moviesTable.isPublished, true))).limit(1);
  if (!movie[0]) return res.status(404).json({ error: "Movie not found" });
  const tvPlayback = req.query.playbackMode === "tv";
  if (tvPlayback) {
    const episodeUrls = seasonsSchema.safeParse(movie[0].seasons).success
      ? seasonsSchema.parse(movie[0].seasons).flatMap((season) => season.episodes.map((episode) => episode.url))
      : [];
    await Promise.all([movie[0].videoUrl, ...episodeUrls].map(async (url) => {
      const key = keyFromPublicUrl(url);
      if (!key || !isValidStoredVideoKey(key)) return;
      try {
        await queueStreamingPlayback(key);
      } catch (error) {
        req.log.warn({ err: error, movieId: movie[0].id }, "Could not queue HLS playback preparation");
      }
    }));
  }
  const likeCounts = await getLikeCounts([movie[0].id]);
  return res.json(await formatMovie(movie[0], req, likeCounts.get(movie[0].id) ?? 0, tvPlayback));
});

router.post("/:id/view", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid id" });
  const body = IncrementMovieViewBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.message });

  const dateParts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Kampala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const today = `${dateParts.find((part) => part.type === "year")?.value}-${dateParts.find((part) => part.type === "month")?.value}-${dateParts.find((part) => part.type === "day")?.value}`;
  const updated = await db.transaction(async (tx) => {
    const [movie] = await tx
      .select({ viewCount: moviesTable.viewCount, uploadedById: moviesTable.uploadedById })
      .from(moviesTable)
      .where(and(eq(moviesTable.id, id), eq(moviesTable.isPublished, true)))
      .limit(1);
    if (!movie) return null;

    const [newView] = await tx
      .insert(movieDeviceViewsTable)
      .values({ movieId: id, deviceId: body.data.deviceId })
      .onConflictDoNothing()
      .returning({ id: movieDeviceViewsTable.id });
    if (!newView) {
      const [current] = await tx
        .select({ viewCount: moviesTable.viewCount })
        .from(moviesTable)
        .where(eq(moviesTable.id, id))
        .limit(1);
      return current ?? null;
    }

    const [incrementedMovie] = await tx
      .update(moviesTable)
      .set({ viewCount: sql`${moviesTable.viewCount} + 1` })
      .where(and(eq(moviesTable.id, id), eq(moviesTable.isPublished, true)))
      .returning({ viewCount: moviesTable.viewCount });
    if (!incrementedMovie) return null;

    if (movie.uploadedById != null) {
      await tx
        .insert(vjDailyViewsTable)
        .values({
          movieId: id,
          subAdminId: movie.uploadedById,
          viewDate: today,
          viewCount: 1,
        })
        .onConflictDoUpdate({
          target: [
            vjDailyViewsTable.movieId,
            vjDailyViewsTable.subAdminId,
            vjDailyViewsTable.viewDate,
          ],
          set: { viewCount: sql`${vjDailyViewsTable.viewCount} + 1` },
        });
    }
    return incrementedMovie;
  });

  if (!updated) return res.status(404).json({ error: "Movie not found" });
  return res.json({ viewCount: updated.viewCount });
});

router.post("/:id/watch-sessions", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid id" });

  const auth = getAuth(req);
  if (!auth.userId) return res.status(401).json({ error: "Sign in to watch movies." });

  const body = StartMovieWatchSessionBody.safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ error: body.error.message });

  const [movie] = await db.select().from(moviesTable)
    .where(and(eq(moviesTable.id, id), eq(moviesTable.isPublished, true))).limit(1);
  if (!movie) return res.status(404).json({ error: "Movie not found" });

  if (movie.isFree) {
    return res.status(403).json({ error: "Free titles do not earn VJ watch hours.", code: "WATCH_HOURS_NOT_ELIGIBLE" });
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, auth.userId)).limit(1);
  if (!user || !isSubscriptionActive(user)) {
    return res.status(403).json({ error: "An active subscription is required to watch.", code: "SUBSCRIPTION_REQUIRED" });
  }

  const hasSeason = body.data.season !== undefined;
  const hasEpisode = body.data.episode !== undefined;
  if (hasSeason !== hasEpisode) {
    return res.status(400).json({ error: "Season and episode must be provided together." });
  }

  let mediaKey = "movie";
  if (hasSeason && hasEpisode) {
    if (!movie.isSeries) return res.status(400).json({ error: "Episodes can only be tracked for a series." });
    const seasons = seasonsSchema.safeParse(movie.seasons);
    const episodeExists = seasons.success && seasons.data.some((season) =>
      season.season === body.data.season
      && season.episodes.some((episode) => episode.ep === body.data.episode),
    );
    if (!episodeExists) return res.status(400).json({ error: "Episode not found in this series." });
    mediaKey = `episode:${body.data.season}:${body.data.episode}`;
  }

  const now = new Date();
  const sessionId = randomUUID();
  const [session] = await db
    .insert(movieWatchSessionsTable)
    .values({
      movieId: id,
      mediaKey,
      viewerClerkId: auth.userId,
      sessionId,
      payoutEligible: true,
      isPlaying: true,
      lastHeartbeatAt: now,
    })
    .onConflictDoUpdate({
      target: [
        movieWatchSessionsTable.movieId,
        movieWatchSessionsTable.mediaKey,
        movieWatchSessionsTable.viewerClerkId,
      ],
      set: {
        sessionId,
        payoutEligible: true,
        isPlaying: true,
        lastHeartbeatAt: now,
      },
    })
    .returning({ sessionId: movieWatchSessionsTable.sessionId });

  return res.status(201).json({ sessionId: session.sessionId });
});

router.patch("/:id/watch-sessions/:sessionId", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid id" });

  const auth = getAuth(req);
  if (!auth.userId) return res.status(401).json({ error: "Sign in to watch movies." });

  const body = UpdateMovieWatchSessionBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.message });

  const now = new Date();
  const acceptedSeconds = await db.transaction(async (tx) => {
    const [session] = await tx
      .select()
      .from(movieWatchSessionsTable)
      .where(and(
        eq(movieWatchSessionsTable.movieId, id),
        eq(movieWatchSessionsTable.sessionId, req.params.sessionId),
        eq(movieWatchSessionsTable.viewerClerkId, auth.userId!),
      ))
      .for("update")
      .limit(1);
    if (!session) return null;

    const elapsedSeconds = session.isPlaying
      ? Math.max(0, Math.floor((now.getTime() - session.lastHeartbeatAt.getTime()) / 1000))
      : 0;
    const accepted = Math.min(elapsedSeconds, MAX_WATCH_HEARTBEAT_SECONDS);
    const [viewer] = await tx
      .select()
      .from(usersTable)
      .where(eq(usersTable.clerkUserId, session.viewerClerkId))
      .limit(1);
    const [movie] = await tx
      .select({ isFree: moviesTable.isFree })
      .from(moviesTable)
      .where(eq(moviesTable.id, session.movieId))
      .limit(1);
    const earnsForInterval = session.payoutEligible
      && !!movie
      && canEarnVjWatchHours(movie.isFree, viewer, session.lastHeartbeatAt, now);
    const payoutEligibleSeconds = earnsForInterval ? accepted : 0;

    await tx
      .update(movieWatchSessionsTable)
      .set({
        watchedSeconds: sql`${movieWatchSessionsTable.watchedSeconds} + ${accepted}`,
        payoutEligibleSeconds: sql`${movieWatchSessionsTable.payoutEligibleSeconds} + ${payoutEligibleSeconds}`,
        isPlaying: body.data.isPlaying,
        lastHeartbeatAt: now,
      })
      .where(eq(movieWatchSessionsTable.id, session.id));
    return accepted;
  });

  if (acceptedSeconds === null) return res.status(404).json({ error: "Playback session not found." });
  return res.json({ acceptedSeconds });
});

router.post("/:id/download", async (req, res) => {
  const params = RecordMovieDownloadParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });
  const body = RecordMovieDownloadBody.safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ error: body.error.message });

  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Sign in to download movies." });

  const [user] = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, auth.userId)).limit(1);
  if (!user || !isSubscriptionActive(user)) {
    return res.status(403).json({ error: "An active subscription is required to download.", code: "SUBSCRIPTION_REQUIRED" });
  }
  if (!canDownloadWithPlan(user.subscriptionPlan)) {
    return res.status(403).json({ error: "Offline downloads are available with active plans of 3 days or longer.", code: "DOWNLOAD_NOT_INCLUDED" });
  }

  const [movie] = await db
    .select()
    .from(moviesTable)
    .where(and(eq(moviesTable.id, params.data.id), eq(moviesTable.isPublished, true)))
    .limit(1);
  if (!movie) return res.status(404).json({ error: "Movie not found." });

  const seasons = seasonsSchema.safeParse(movie.seasons);
  const episodeUrls = seasons.success
    ? seasons.data.flatMap((season) => season.episodes.map((episode) => episode.url))
    : [];
  const videoUrl = body.data.videoUrl ?? movie.videoUrl;
  if (![movie.videoUrl, ...episodeUrls].includes(videoUrl)) {
    return res.status(400).json({ error: "That video does not belong to this movie." });
  }

  let downloadUrl: string;
  try {
    downloadUrl = await presignDownloadUrl(videoUrl, movie.title);
  } catch (err) {
    req.log.error({ err, movieId: movie.id }, "Failed to prepare movie download");
    return res.status(502).json({ error: "Vitu couldn't prepare this video for download." });
  }

  const downloadAllowed = await db.transaction(async (tx) => {
    const [currentUser] = await tx.select().from(usersTable)
      .where(eq(usersTable.id, user.id)).for("update").limit(1);
    if (!currentUser || !isSubscriptionActive(currentUser) || !canDownloadWithPlan(currentUser.subscriptionPlan)) return false;
    await tx.insert(downloadsTable).values({
      movieId: movie.id,
      userId: user.id,
      clerkUserId: auth.userId,
    });
    return true;
  });
  if (!downloadAllowed) {
    return res.status(403).json({
      error: "Offline downloads require an active subscription of 3 days or longer.",
      code: "SUBSCRIPTION_REQUIRED",
    });
  }

  return res.json(RecordMovieDownloadResponse.parse({
    success: true,
    message: "ok",
    downloadUrl,
  }));
});

router.post("/", requireAdmin, async (req, res) => {
  const body = CreateMovieBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });
  const movieInput = body.data;
  if (
    !movieInput.description?.trim()
    || !movieInput.imageUrl?.trim()
    || !movieInput.genre?.trim()
    || !movieInput.year
    || !movieInput.rating?.trim()
    || !movieInput.duration?.trim()
    || !movieInput.actors?.trim()
    || (!movieInput.isClearCopy && !movieInput.vj?.trim())
  ) {
    return res.status(400).json({ error: "Enter all movie details manually before uploading." });
  }
  const duplicateWhere = or(
    sql`lower(trim(${moviesTable.title})) = lower(trim(${movieInput.title}))`,
    movieInput.externalMovieId ? eq(moviesTable.externalMovieId, movieInput.externalMovieId.trim()) : undefined,
    eq(moviesTable.videoUrl, movieInput.videoUrl),
  );
  const [duplicate] = duplicateWhere
    ? await db.select().from(moviesTable).where(duplicateWhere).limit(1)
    : [];
  if (duplicate && (!movieInput.duplicateAction || !movieInput.duplicateOfId)) {
    return res.status(409).json({ error: `DUPLICATE_MOVIE:${duplicate.id}:${duplicate.title}` });
  }
  const selectedDuplicate = duplicate && movieInput.duplicateOfId === duplicate.id ? duplicate : null;
  if (movieInput.duplicateAction && !selectedDuplicate) {
    return res.status(400).json({ error: "The selected duplicate no longer matches this movie." });
  }

  let videosReady: boolean;
  try {
    videosReady = await verifyUploadedVideoUrls([
      movieInput.videoUrl,
      ...episodeVideoUrls(movieInput.seasons),
    ]);
  } catch (error) {
    if (error instanceof InvalidMovieVideoSourceError) return res.status(400).json({ error: error.message });
    req.log.error({ err: error }, "Could not verify uploaded movie videos");
    return res.status(503).json({ error: "Unable to verify the uploaded videos. Please check the upload and try again." });
  }

  const { duplicateAction, duplicateOfId, ...input } = movieInput;
  const movieValues: any = {
    ...input,
    description: input.description ?? "",
    imageUrl: input.imageUrl || "/logo.svg",
    genre: input.genre || "Uncategorized",
    year: input.year ?? new Date().getFullYear(),
    rating: input.rating || "PG",
    duration: input.duration || "0:00",
    externalMovieId: input.externalMovieId?.trim() || null,
    isClearCopy: duplicateAction === "clear_copy" || input.isClearCopy || false,
    vj: duplicateAction === "clear_copy" || input.isClearCopy ? null : input.vj,
    parentMovieId: selectedDuplicate
      ? (selectedDuplicate.parentMovieId ?? selectedDuplicate.id)
      : input.parentMovieId ?? null,
    isPublished: false,
  };
  if (duplicateAction === "overwrite" && selectedDuplicate) {
    const [movie] = await db.update(moviesTable).set(movieValues).where(eq(moviesTable.id, selectedDuplicate.id)).returning();
    if (videosReady) await publishMovieWhenReady(movie.id);
    return res.status(200).json(await formatMovie(movie, req));
  }
  const [movie] = await db.insert(moviesTable).values(movieValues).returning();
  if (videosReady) await publishMovieWhenReady(movie.id);
  const [savedMovie] = await db.select().from(moviesTable).where(eq(moviesTable.id, movie.id)).limit(1);

  return res.status(201).json(await formatMovie(savedMovie ?? movie, req));
});

router.put("/:id", requireAdmin, async (req, res) => {
  const params = UpdateMovieParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  const body = UpdateMovieBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  const [existing] = await db.select().from(moviesTable)
    .where(eq(moviesTable.id, params.data.id))
    .limit(1);
  if (!existing) return res.status(404).json({ error: "Movie not found" });
  const updatedSeasons = Object.prototype.hasOwnProperty.call(body.data, "seasons")
    ? body.data.seasons
    : existing.seasons;
  const updatedVideoUrl = body.data.videoUrl ?? existing.videoUrl;
  let videosReady: boolean;
  try {
    videosReady = await verifyUploadedVideoUrls([
      updatedVideoUrl,
      ...episodeVideoUrls(updatedSeasons),
    ]);
  } catch (error) {
    if (error instanceof InvalidMovieVideoSourceError) return res.status(400).json({ error: error.message });
    req.log.error({ err: error }, "Could not verify uploaded movie videos");
    return res.status(503).json({ error: "Unable to verify the uploaded videos. Please check the upload and try again." });
  }

  const movieValues = body.data.isClearCopy
    ? { ...body.data, vj: null }
    : body.data;
  const [movie] = await db.update(moviesTable)
    .set({
      ...movieValues,
      isPublished: existing.isPublished && (
        videosReady
        || (updatedVideoUrl === existing.videoUrl
          && JSON.stringify(episodeVideoUrls(updatedSeasons)) === JSON.stringify(episodeVideoUrls(existing.seasons)))
      ),
    } as any)
    .where(eq(moviesTable.id, params.data.id))
    .returning();
  if (!movie) return res.status(404).json({ error: "Movie not found" });
  if (!existing.isPublished && videosReady) {
    await publishMovieWhenReady(movie.id);
  }
  const [currentMovie] = await db.select().from(moviesTable).where(eq(moviesTable.id, movie.id)).limit(1);
  const likeCounts = await getLikeCounts([movie.id]);
  return res.json(await formatMovie(currentMovie ?? movie, req, likeCounts.get(movie.id) ?? 0));
});

router.delete("/:id", requireAdmin, async (req, res) => {
  const params = DeleteMovieParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  await db.delete(moviesTable).where(eq(moviesTable.id, params.data.id));
  return res.json({ success: true, message: "Movie deleted" });
});

async function formatMovie(
  movie: typeof moviesTable.$inferSelect,
  req: Request,
  likeCount = 0,
  includeStreamingStatus = false,
) {
  const playbackFor = async (source: string): Promise<{
    playbackUrl: string | null;
    streamingStatus?: "pending" | "processing" | "ready" | "failed" | "unsupported";
  }> => {
    const key = keyFromPublicUrl(source);
    if (!key || !isValidStoredVideoKey(key)) {
      return {
        playbackUrl: null,
        ...(includeStreamingStatus ? { streamingStatus: "unsupported" as const } : {}),
      };
    }
    if (includeStreamingStatus) {
      const job = await streamingJobFor(key);
      if (job?.status === "ready" && job.playbackUrl) {
        return { playbackUrl: job.playbackUrl, streamingStatus: "ready" };
      }
      return {
        playbackUrl: await presignPlaybackUrl(source),
        streamingStatus: job?.status ?? "pending",
      };
    }
    return { playbackUrl: await presignPlaybackUrl(source) };
  };
  const moviePlayback = await playbackFor(movie.videoUrl);
  const seasons = seasonsSchema.safeParse(movie.seasons);
  return {
    id: movie.id,
    title: movie.title,
    description: movie.description,
    imageUrl: imageUrlForClient(movie.imageUrl, req),
    videoUrl: movie.videoUrl,
    ...(moviePlayback.playbackUrl ? { playbackUrl: moviePlayback.playbackUrl } : {}),
    ...(moviePlayback.streamingStatus ? { streamingStatus: moviePlayback.streamingStatus } : {}),
    genre: movie.genre,
    year: movie.year,
    rating: movie.rating,
    isFree: movie.isFree,
    isFeatured: movie.isFeatured,
    isSeries: movie.isSeries,
    duration: movie.duration,
    seasons: seasons.success
      ? await Promise.all(seasons.data.map(async (season) => ({
        ...season,
        episodes: await Promise.all(season.episodes.map(async (episode) => {
          const playback = await playbackFor(episode.url);
          return {
            ...episode,
            ...(playback.playbackUrl ? { playbackUrl: playback.playbackUrl } : {}),
            ...(playback.streamingStatus ? { streamingStatus: playback.streamingStatus } : {}),
          };
        })),
      })))
      : null,
    actors: movie.actors ?? null,
    streamingDetails: movie.streamingDetails ?? null,
    vj: movie.isClearCopy ? null : movie.vj ?? null,
    externalMovieId: movie.externalMovieId ?? null,
    externalMovieUrl: movie.externalMovieUrl ?? null,
    parentMovieId: movie.parentMovieId ?? null,
    isClearCopy: movie.isClearCopy,
    viewCount: movie.viewCount ?? 0,
    likeCount: Number(likeCount),
    createdAt: movie.createdAt.toISOString(),
  };
}

export default router;
