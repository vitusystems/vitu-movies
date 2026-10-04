import { Router, type Request } from "express";
import { randomUUID } from "node:crypto";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { moviesTable, downloadsTable, usersTable, likesTable, vjDailyViewsTable, movieWatchSessionsTable, movieDeviceViewsTable, mediaTranscodeJobsTable, seasonsSchema } from "@workspace/db";
import { eq, ilike, and, sql, or, desc, inArray, ne, count } from "drizzle-orm";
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
import { hlsPublicUrl, isValidVideoKey, keyFromPublicUrl, presignDownloadUrl, sourceIdForKey } from "../lib/wasabi";
import { imageUrlForClient } from "../lib/media-url";
import { InvalidVideoSourceError, prepareVideoUrls } from "../lib/media-transcode";
import { publishReadyDraftMovies } from "../lib/movie-publication";

const router = Router();
const MAX_WATCH_HEARTBEAT_SECONDS = 30;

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
  if (genre) conditions.push(eq(moviesTable.genre, genre));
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
    movies: movies.map((movie) => formatMovie(movie, req, likeCounts.get(movie.id) ?? 0)),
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
  const videoKeysByMovie = new Map(movies.map((movie) => {
    const seasons = seasonsSchema.safeParse(movie.seasons);
    const urls = [movie.videoUrl, ...(seasons.success ? seasons.data.flatMap((season) => season.episodes.map((episode) => episode.url)) : [])];
    const keys = [...new Set(urls
      .map(keyFromPublicUrl)
      .filter((key): key is string => Boolean(key && isValidVideoKey(key))))];
    return [movie.id, keys];
  }));
  const sourceIds = [...new Set([...videoKeysByMovie.values()].flat().map(sourceIdForKey))];
  const jobs = sourceIds.length
    ? await db.select({
      sourceId: mediaTranscodeJobsTable.sourceId,
      sourceKey: mediaTranscodeJobsTable.sourceKey,
      status: mediaTranscodeJobsTable.status,
      progress: mediaTranscodeJobsTable.progress,
      stage: mediaTranscodeJobsTable.stage,
      error: mediaTranscodeJobsTable.error,
    }).from(mediaTranscodeJobsTable).where(inArray(mediaTranscodeJobsTable.sourceId, sourceIds))
    : [];
  const jobBySourceId = new Map(jobs.map((job) => [job.sourceId, job]));
  const likeCounts = await getLikeCounts(movies.map((movie) => movie.id));

  return res.json({
    movies: movies.map((movie) => {
      const videoJobs = (videoKeysByMovie.get(movie.id) ?? []).map((key) => {
        const sourceId = sourceIdForKey(key);
        const job = jobBySourceId.get(sourceId);
        return {
          sourceId,
          sourceKey: job?.sourceKey ?? key,
          status: job?.status ?? "pending",
          progress: job?.progress ?? 0,
          stage: job?.stage ?? "starting",
          error: job?.error ?? null,
        };
      });
      const progress = videoJobs.length
        ? Math.round(videoJobs.reduce((sum, job) => sum + job.progress, 0) / videoJobs.length)
        : movie.isPublished ? 100 : 0;
      const streamingStatus = videoJobs.some((job) => job.status === "failed")
        ? "failed"
        : movie.isPublished ? "ready" : "processing";
      return {
        ...formatMovie(movie, req, likeCounts.get(movie.id) ?? 0),
        isPublished: movie.isPublished,
        streamingProgress: progress,
        streamingStatus,
        videoJobs,
      };
    }),
    total: Number(countResult[0]?.count ?? 0),
  });
});

router.get("/featured", async (req, res) => {
  const movies = await db
    .select()
    .from(moviesTable)
    .where(and(eq(moviesTable.isFeatured, true), eq(moviesTable.isPublished, true)))
    .orderBy(desc(moviesTable.createdAt))
    .limit(5);
  const likeCounts = await getLikeCounts(movies.map((movie) => movie.id));
  return res.json(movies.map((movie) => formatMovie(movie, req, likeCounts.get(movie.id) ?? 0)));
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
  const rows = await db.selectDistinct({ genre: moviesTable.genre }).from(moviesTable).where(eq(moviesTable.isPublished, true));
  return res.json(rows.map((r) => r.genre));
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
  return res.json(related.map(({ movie }) =>
    formatMovie(movie, req, likeCounts.get(movie.id) ?? 0),
  ));
});

router.get("/:id", async (req, res) => {
  const params = GetMovieParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  const movie = await db.select().from(moviesTable)
    .where(and(eq(moviesTable.id, params.data.id), eq(moviesTable.isPublished, true))).limit(1);
  if (!movie[0]) return res.status(404).json({ error: "Movie not found" });
  const likeCounts = await getLikeCounts([movie[0].id]);
  return res.json(formatMovie(movie[0], req, likeCounts.get(movie[0].id) ?? 0));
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
    return res.status(403).json({ error: "Downloads are available on the 3-day pass and longer plans.", code: "DOWNLOAD_NOT_INCLUDED" });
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

  await db.insert(downloadsTable).values({
    movieId: movie.id,
    userId: user.id,
    clerkUserId: auth.userId,
  });

  return res.json(RecordMovieDownloadResponse.parse({
    success: true,
    message: "ok",
    downloadUrl,
  }));
});

router.post("/", requireAdmin, async (req, res) => {
  const body = CreateMovieBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  try {
    await prepareVideoUrls([
      body.data.videoUrl,
      ...episodeVideoUrls(body.data.seasons),
    ]);
  } catch (error) {
    if (error instanceof InvalidVideoSourceError) return res.status(400).json({ error: error.message });
    req.log.error({ err: error }, "Could not verify movie video readiness");
    return res.status(503).json({ error: "Unable to prepare video playback. Please check the upload and try again." });
  }

  const movieValues = body.data.isClearCopy
    ? { ...body.data, vj: null }
    : body.data;
  const [movie] = await db.insert(moviesTable).values({ ...movieValues, isPublished: false } as any).returning();
  await publishReadyDraftMovies().catch((error) =>
    req.log.error({ err: error, movieId: movie.id }, "Could not publish ready movie draft"),
  );

  return res.status(201).json(formatMovie(movie, req));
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
  try {
    const videos = await prepareVideoUrls([
      updatedVideoUrl,
      ...episodeVideoUrls(updatedSeasons),
    ]);
    if (videos.some((video) => video.status !== "ready")) {
      return res.status(409).json({
        error: "Movie not updated. Wait until streaming preparation is complete for every video, then try again.",
      });
    }
  } catch (error) {
    if (error instanceof InvalidVideoSourceError) return res.status(400).json({ error: error.message });
    req.log.error({ err: error }, "Could not verify movie video readiness");
    return res.status(503).json({ error: "Unable to prepare video playback. Please check the upload and try again." });
  }

  const movieValues = body.data.isClearCopy
    ? { ...body.data, vj: null }
    : body.data;
  const [movie] = await db.update(moviesTable).set(movieValues as any).where(eq(moviesTable.id, params.data.id)).returning();
  if (!movie) return res.status(404).json({ error: "Movie not found" });
  const likeCounts = await getLikeCounts([movie.id]);
  return res.json(formatMovie(movie, req, likeCounts.get(movie.id) ?? 0));
});

router.delete("/:id", requireAdmin, async (req, res) => {
  const params = DeleteMovieParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  await db.delete(moviesTable).where(eq(moviesTable.id, params.data.id));
  return res.json({ success: true, message: "Movie deleted" });
});

function formatMovie(movie: typeof moviesTable.$inferSelect, req: Request, likeCount = 0) {
  const playbackUrlFor = (source: string): string | null => {
    const key = keyFromPublicUrl(source);
    return key?.startsWith("videos/") ? hlsPublicUrl(sourceIdForKey(key)) : null;
  };
  const moviePlaybackUrl = playbackUrlFor(movie.videoUrl);
  const seasons = seasonsSchema.safeParse(movie.seasons);
  return {
    id: movie.id,
    title: movie.title,
    description: movie.description,
    imageUrl: imageUrlForClient(movie.imageUrl, req),
    videoUrl: movie.videoUrl,
    ...(moviePlaybackUrl ? { playbackUrl: moviePlaybackUrl } : {}),
    genre: movie.genre,
    year: movie.year,
    rating: movie.rating,
    isFree: movie.isFree,
    isFeatured: movie.isFeatured,
    isSeries: movie.isSeries,
    duration: movie.duration,
    seasons: seasons.success
      ? seasons.data.map((season) => ({
        ...season,
        episodes: season.episodes.map((episode) => {
          const playbackUrl = playbackUrlFor(episode.url);
          return { ...episode, ...(playbackUrl ? { playbackUrl } : {}) };
        }),
      }))
      : null,
    actors: movie.actors ?? null,
    vj: movie.isClearCopy ? null : movie.vj ?? null,
    isClearCopy: movie.isClearCopy,
    viewCount: movie.viewCount ?? 0,
    likeCount: Number(likeCount),
    createdAt: movie.createdAt.toISOString(),
  };
}

export default router;
