import { Router } from "express";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { moviesTable, downloadsTable, usersTable } from "@workspace/db";
import { eq, ilike, and, sql, or, desc } from "drizzle-orm";
import {
  ListMoviesQueryParams,
  CreateMovieBody,
  UpdateMovieBody,
  GetMovieParams,
  UpdateMovieParams,
  DeleteMovieParams,
} from "@workspace/api-zod";
import { sendPushToAll } from "../lib/push-helpers";
import { canDownloadWithPlan, isSubscriptionActive } from "../lib/subscription-entitlements";

const router = Router();

router.get("/", async (req, res) => {
  const query = ListMoviesQueryParams.safeParse(req.query);
  if (!query.success) {
    return res.status(400).json({ error: "Invalid query params" });
  }
  const { genre, isFree, search, limit = 50, offset = 0 } = query.data;
  const vj = req.query.vj as string | undefined;
  const actor = req.query.actor as string | undefined;
  const year = req.query.year ? Number(req.query.year) : undefined;

  const conditions = [];
  if (genre) conditions.push(eq(moviesTable.genre, genre));
  if (isFree !== undefined) conditions.push(eq(moviesTable.isFree, isFree));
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

  return res.json({ movies: movies.map(formatMovie), total: Number(countResult[0]?.count ?? 0) });
});

router.get("/featured", async (_req, res) => {
  const movies = await db
    .select()
    .from(moviesTable)
    .where(eq(moviesTable.isFeatured, true))
    .orderBy(desc(moviesTable.createdAt))
    .limit(5);
  return res.json(movies.map(formatMovie));
});

router.get("/vjs", async (_req, res) => {
  const rows = await db.selectDistinct({ vj: moviesTable.vj }).from(moviesTable).where(sql`${moviesTable.vj} is not null and ${moviesTable.vj} != ''`);
  return res.json(rows.map((r) => r.vj).filter(Boolean));
});

router.get("/stats", async (_req, res) => {
  const [total, free, paid, featured, byGenre] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(moviesTable),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(eq(moviesTable.isFree, true)),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(eq(moviesTable.isFree, false)),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(eq(moviesTable.isFeatured, true)),
    db.select({ genre: moviesTable.genre, count: sql<number>`count(*)` }).from(moviesTable).groupBy(moviesTable.genre),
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
  const rows = await db.selectDistinct({ genre: moviesTable.genre }).from(moviesTable);
  return res.json(rows.map((r) => r.genre));
});

router.get("/vjs-list", async (_req, res) => {
  const rows = await db.selectDistinct({ vj: moviesTable.vj }).from(moviesTable).where(sql`${moviesTable.vj} is not null and trim(${moviesTable.vj}) != ''`);
  return res.json(rows.map((r) => r.vj).filter(Boolean));
});

router.get("/:id", async (req, res) => {
  const params = GetMovieParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  const movie = await db.select().from(moviesTable).where(eq(moviesTable.id, params.data.id)).limit(1);
  if (!movie[0]) return res.status(404).json({ error: "Movie not found" });
  return res.json(formatMovie(movie[0]));
});

router.post("/:id/view", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: "Invalid id" });

  const [updated] = await db
    .update(moviesTable)
    .set({ viewCount: sql`${moviesTable.viewCount} + 1` })
    .where(eq(moviesTable.id, id))
    .returning({ viewCount: moviesTable.viewCount });

  if (!updated) return res.status(404).json({ error: "Movie not found" });
  return res.json({ viewCount: updated.viewCount });
});

router.post("/:id/download", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: "Invalid id" });

  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Sign in to download movies." });

  const [user] = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, auth.userId)).limit(1);
  if (!user || !isSubscriptionActive(user)) {
    return res.status(403).json({ error: "An active subscription is required to download.", code: "SUBSCRIPTION_REQUIRED" });
  }
  if (!canDownloadWithPlan(user.subscriptionPlan)) {
    return res.status(403).json({ error: "Downloads are available on the 3-day pass and longer plans.", code: "DOWNLOAD_NOT_INCLUDED" });
  }

  await db.insert(downloadsTable).values({
    movieId: id,
    userId: user.id,
    clerkUserId: auth.userId,
  });

  return res.json({ success: true, message: "ok" });
});

router.post("/", async (req, res) => {
  const body = CreateMovieBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  const [movie] = await db.insert(moviesTable).values(body.data as any).returning();

  // Build a rich, native-feeling notification for the new movie
  const tagline =
    [movie.genre, movie.year ? String(movie.year) : null, movie.isFree ? "FREE" : null]
      .filter(Boolean)
      .join(" • ");
  const description = movie.description
    ? movie.description.length > 140
      ? movie.description.slice(0, 137) + "..."
      : movie.description
    : tagline;

  sendPushToAll({
    title: `🎬 New Movie: ${movie.title}`,
    body: description,
    url: `/movie/${movie.id}`,
    image: movie.imageUrl ?? null,
    tag: `movie-${movie.id}`,
    data: { movieId: movie.id, kind: "new-movie" },
    actions: [
      { action: "watch", title: "Watch Now" },
      { action: "dismiss", title: "Dismiss" },
    ],
  }).catch((err) => req.log?.error?.({ err }, "Failed to broadcast new-movie push"));

  return res.status(201).json(formatMovie(movie));
});

router.put("/:id", async (req, res) => {
  const params = UpdateMovieParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  const body = UpdateMovieBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  const [movie] = await db.update(moviesTable).set(body.data as any).where(eq(moviesTable.id, params.data.id)).returning();
  if (!movie) return res.status(404).json({ error: "Movie not found" });
  return res.json(formatMovie(movie));
});

router.delete("/:id", async (req, res) => {
  const params = DeleteMovieParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  await db.delete(moviesTable).where(eq(moviesTable.id, params.data.id));
  return res.json({ success: true, message: "Movie deleted" });
});

function formatMovie(movie: typeof moviesTable.$inferSelect) {
  return {
    id: movie.id,
    title: movie.title,
    description: movie.description,
    imageUrl: movie.imageUrl,
    videoUrl: movie.videoUrl,
    genre: movie.genre,
    year: movie.year,
    rating: movie.rating,
    isFree: movie.isFree,
    isFeatured: movie.isFeatured,
    isSeries: movie.isSeries,
    duration: movie.duration,
    seasons: movie.seasons ?? null,
    actors: movie.actors ?? null,
    vj: movie.vj ?? null,
    viewCount: movie.viewCount ?? 0,
    createdAt: movie.createdAt.toISOString(),
  };
}

export default router;
