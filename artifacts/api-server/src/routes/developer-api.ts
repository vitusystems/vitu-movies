import { createHash, randomBytes } from "node:crypto";
import { Router, type Request, type Response, type NextFunction } from "express";
import { getAuth } from "@clerk/express";
import { and, asc, desc, eq, gt, ilike, inArray, isNull, max, sql } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  developerApiAccessTable, developerApiKeysTable, developerApiUsageTable,
  developerApiMovieLicensesTable, moviesTable, seasonsSchema, siteSettingsTable, usersTable,
} from "@workspace/db";
import { requireAdmin } from "../lib/admin-auth";
import { presignPlaybackUrl } from "../lib/wasabi";
import {
  DEVELOPER_API_PRICE_SETTING_KEY,
  getDeveloperApiBasePriceUgx,
  getDeveloperApiPriceUgx,
} from "../lib/developer-api-pricing";

const router = Router();
const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
const VIDEO_URL_TTL_SECONDS = 60 * 60;

async function developerMovieResponse(movie: typeof moviesTable.$inferSelect) {
  const videoUrlExpiresAt = new Date(Date.now() + VIDEO_URL_TTL_SECONDS * 1000).toISOString();
  const parsedSeasons = seasonsSchema.safeParse(movie.seasons);
  const seasons = parsedSeasons.success
    ? await Promise.all(parsedSeasons.data.map(async (season) => ({
        ...season,
        episodes: await Promise.all(season.episodes.map(async (episode) => {
          const videoFileUrl = await presignPlaybackUrl(episode.url, VIDEO_URL_TTL_SECONDS);
          return { ...episode, url: videoFileUrl, videoFileUrl };
        })),
      })))
    : null;
  const videoFileUrl = await presignPlaybackUrl(movie.videoUrl, VIDEO_URL_TTL_SECONDS);
  return {
    id: movie.id, title: movie.title, description: movie.description,
    poster: movie.imageUrl, genre: movie.genre, year: movie.year,
    rating: movie.rating, duration: movie.duration, isFree: movie.isFree,
    isFeatured: movie.isFeatured,
    isSeries: movie.isSeries,
    isClearCopy: movie.isClearCopy,
    actors: movie.actors,
    vj: movie.vj,
    externalMovieId: movie.externalMovieId,
    parentMovieId: movie.parentMovieId,
    videoUrl: videoFileUrl,
    videoFileUrl,
    videoUrlExpiresAt,
    seasons,
  };
}

async function currentUser(req: Request) {
  const clerkUserId = getAuth(req)?.userId;
  if (!clerkUserId) return null;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, clerkUserId)).limit(1);
  return user ?? null;
}

router.get("/me", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "Sign in required" });
  const [access] = await db.select().from(developerApiAccessTable)
    .where(eq(developerApiAccessTable.userId, user.id)).limit(1);
  const keys = await db.select({
    id: developerApiKeysTable.id,
    name: developerApiKeysTable.name,
    prefix: developerApiKeysTable.prefix,
    revokedAt: developerApiKeysTable.revokedAt,
    lastUsedAt: developerApiKeysTable.lastUsedAt,
    createdAt: developerApiKeysTable.createdAt,
  }).from(developerApiKeysTable).where(eq(developerApiKeysTable.userId, user.id))
    .orderBy(desc(developerApiKeysTable.createdAt));
  const [usage] = await db.select({ total: sql<number>`count(*)` })
    .from(developerApiUsageTable).where(eq(developerApiUsageTable.userId, user.id));
  const standardPriceUgx = await getDeveloperApiBasePriceUgx();
  const now = new Date();
  const noticeIsActive = Boolean(
    access?.priceChangeNoticeExpiresAt
    && access.priceChangeNoticeExpiresAt > now
    && !access.priceChangeNoticeDismissedAt
    && access.priceChangeFromUgx !== null
    && access.priceChangeToUgx !== null,
  );
  return res.json({
    access: access ? {
      expiresAt: access.expiresAt.toISOString(),
      active: access.expiresAt > new Date() && !access.isPaused,
      isTrial: access.isTrial,
      isPaused: access.isPaused,
    } : null,
    phone: user.phone,
    keys,
    requests: Number(usage?.total ?? 0),
    priceUgx: getDeveloperApiPriceUgx(access?.customPriceUgx, standardPriceUgx),
    priceChangeNotice: noticeIsActive ? {
      fromUgx: access?.priceChangeFromUgx,
      toUgx: access?.priceChangeToUgx,
      expiresAt: access?.priceChangeNoticeExpiresAt?.toISOString(),
    } : null,
  });
});

router.get("/pricing", async (_req, res): Promise<void> => {
  res.json({ priceUgx: await getDeveloperApiBasePriceUgx() });
});

router.patch("/me/price-change-notice/dismiss", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "Sign in required" });
  const [updated] = await db.update(developerApiAccessTable)
    .set({ priceChangeNoticeDismissedAt: new Date(), updatedAt: new Date() })
    .where(eq(developerApiAccessTable.userId, user.id))
    .returning({ userId: developerApiAccessTable.userId });
  return updated ? res.json({ success: true }) : res.status(404).json({ error: "Developer API account not found." });
});

router.post("/trial", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "Sign in required" });

  const expiresAt = new Date(Date.now() + 14 * 86_400_000);
  const [trial] = await db.insert(developerApiAccessTable)
    .values({ userId: user.id, expiresAt, isTrial: true })
    .onConflictDoNothing({ target: developerApiAccessTable.userId })
    .returning({ userId: developerApiAccessTable.userId, expiresAt: developerApiAccessTable.expiresAt });
  if (!trial) return res.status(409).json({ error: "A developer API trial or access has already been used on this account." });
  return res.status(201).json({ success: true, isTrial: true, expiresAt: trial.expiresAt.toISOString() });
});

router.post("/keys", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "Sign in required" });
  const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 80) : "";
  if (!name) return res.status(400).json({ error: "Enter a name for this key" });
  const secret = `vitu_live_${randomBytes(32).toString("base64url")}`;
  const prefix = secret.slice(0, 16);
  const [key] = await db.insert(developerApiKeysTable).values({
    userId: user.id, name, prefix, keyHash: hashKey(secret),
  }).returning({ id: developerApiKeysTable.id, name: developerApiKeysTable.name, prefix: developerApiKeysTable.prefix });
  return res.status(201).json({ ...key, secret });
});

router.patch("/keys/:id", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "Sign in required" });
  const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 80) : "";
  const id = Number(req.params.id);
  if (!name || !Number.isSafeInteger(id)) return res.status(400).json({ error: "Invalid key name or id" });
  const [updated] = await db.update(developerApiKeysTable).set({ name })
    .where(and(eq(developerApiKeysTable.id, id), eq(developerApiKeysTable.userId, user.id), isNull(developerApiKeysTable.revokedAt)))
    .returning({ id: developerApiKeysTable.id, name: developerApiKeysTable.name });
  return updated ? res.json(updated) : res.status(404).json({ error: "Active API key not found" });
});

router.delete("/keys/:id", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "Sign in required" });
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id)) return res.status(400).json({ error: "Invalid key id" });
  const [updated] = await db.update(developerApiKeysTable).set({ revokedAt: new Date() })
    .where(and(eq(developerApiKeysTable.id, id), eq(developerApiKeysTable.userId, user.id), isNull(developerApiKeysTable.revokedAt)))
    .returning({ id: developerApiKeysTable.id });
  return updated ? res.json({ success: true }) : res.status(404).json({ error: "Active API key not found" });
});

async function logRequest(userId: number | null, keyId: number | null, req: Request, statusCode: number) {
  await db.insert(developerApiUsageTable).values({
    userId, apiKeyId: keyId, endpoint: req.path.slice(0, 160), statusCode,
    origin: req.get("origin")?.slice(0, 255) ?? null,
  });
  if (keyId) await db.update(developerApiKeysTable).set({ lastUsedAt: new Date() })
    .where(eq(developerApiKeysTable.id, keyId));
}

async function authenticateApiKey(req: Request, res: Response, next: NextFunction) {
  const raw = req.get("x-api-key") ?? req.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!raw || raw.length > 160) {
    await logRequest(null, null, req, 401);
    return res.status(401).json({ error: "A valid Vitu API key is required" });
  }
  const [key] = await db.select().from(developerApiKeysTable)
    .where(and(eq(developerApiKeysTable.keyHash, hashKey(raw)), isNull(developerApiKeysTable.revokedAt))).limit(1);
  if (!key) {
    await logRequest(null, null, req, 401);
    return res.status(401).json({ error: "A valid Vitu API key is required" });
  }
  const [access] = await db.select().from(developerApiAccessTable)
    .where(and(
      eq(developerApiAccessTable.userId, key.userId),
      gt(developerApiAccessTable.expiresAt, new Date()),
      eq(developerApiAccessTable.isPaused, false),
    )).limit(1);
  if (!access) {
    await logRequest(key.userId, key.id, req, 403);
    const [currentAccess] = await db.select({ isPaused: developerApiAccessTable.isPaused })
      .from(developerApiAccessTable).where(eq(developerApiAccessTable.userId, key.userId)).limit(1);
    return res.status(403).json({
      error: currentAccess?.isPaused
        ? "API access is paused by an administrator."
        : "API access has expired. Renew access from the Vitu developer portal.",
    });
  }
  (req as Request & { developerApiUserId?: number; developerApiKeyId?: number }).developerApiUserId = key.userId;
  (req as Request & { developerApiUserId?: number; developerApiKeyId?: number }).developerApiKeyId = key.id;
  return next();
}

router.get("/v1/movies", authenticateApiKey, async (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const offset = Math.max(0, Math.min(100_000, Number(req.query.offset) || 0));
  const conditions = [eq(moviesTable.isPublished, true)];
  if (query) conditions.push(ilike(moviesTable.title, `%${query}%`));
  const [movies, total] = await Promise.all([
    db.select().from(moviesTable).where(and(...conditions))
      .orderBy(desc(moviesTable.createdAt)).limit(limit).offset(offset),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(and(...conditions)),
  ]);
  await logRequest(
    (req as Request & { developerApiUserId?: number }).developerApiUserId ?? null,
    (req as Request & { developerApiKeyId?: number }).developerApiKeyId ?? null,
    req, 200,
  );
  return res.json({
    movies: await Promise.all(movies.map((movie) => developerMovieResponse(movie))),
    total: Number(total[0]?.count ?? 0), limit, offset,
  });
});

router.get("/v1/movies/stream", authenticateApiKey, async (req, res): Promise<void> => {
  const userId = (req as Request & { developerApiUserId?: number }).developerApiUserId ?? null;
  const keyId = (req as Request & { developerApiKeyId?: number }).developerApiKeyId ?? null;
  if (!userId || !keyId) {
    res.status(401).json({ error: "A valid Vitu API key is required" });
    return;
  }

  const rawCursor = req.get("last-event-id")
    ?? (typeof req.query.after === "string" ? req.query.after : undefined);
  const parsedCursor = rawCursor ? Number(rawCursor) : NaN;
  const hasResumeCursor = Number.isSafeInteger(parsedCursor) && parsedCursor >= 0;
  const [maxMovie] = hasResumeCursor
    ? [{ maxId: parsedCursor }]
    : await db.select({ maxId: max(moviesTable.id) }).from(moviesTable);
  let cursor = Number(maxMovie?.maxId ?? 0);

  await logRequest(userId, keyId, req, 200);
  res.status(200).set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write("retry: 5000\n: connected\n\n");

  let closed = false;
  let polling = false;
  const sendHeartbeat = setInterval(() => {
    if (!closed) res.write(": keep-alive\n\n");
  }, 20_000);
  const pollForMovies = async () => {
    if (closed || polling) return;
    polling = true;
    try {
      const [access] = await db.select({
        expiresAt: developerApiAccessTable.expiresAt,
        isPaused: developerApiAccessTable.isPaused,
      }).from(developerApiAccessTable)
        .where(eq(developerApiAccessTable.userId, userId)).limit(1);
      const [activeKey] = await db.select({ id: developerApiKeysTable.id })
        .from(developerApiKeysTable)
        .where(and(
          eq(developerApiKeysTable.id, keyId),
          eq(developerApiKeysTable.userId, userId),
          isNull(developerApiKeysTable.revokedAt),
        )).limit(1);
      if (!access || access.isPaused || access.expiresAt <= new Date() || !activeKey) {
        res.write("event: access-ended\ndata: {}\n\n");
        res.end();
        closed = true;
        return;
      }

      const movies = await db.select().from(moviesTable).where(and(
        eq(moviesTable.isPublished, true),
        gt(moviesTable.id, cursor),
      )).orderBy(asc(moviesTable.id)).limit(50);
      for (const movie of movies) {
        if (closed) return;
        const payload = await developerMovieResponse(movie);
        res.write(`id: ${movie.id}\nevent: movie\ndata: ${JSON.stringify(payload)}\n\n`);
        cursor = movie.id;
      }
    } catch (error) {
      req.log?.error?.({ err: error, userId }, "Developer movie event stream failed");
      if (!closed) res.end();
      closed = true;
    } finally {
      polling = false;
    }
  };
  const pollInterval = setInterval(() => void pollForMovies(), 15_000);
  void pollForMovies();
  res.on("close", () => {
    closed = true;
    clearInterval(sendHeartbeat);
    clearInterval(pollInterval);
  });
});

router.get("/v1/movies/:id", authenticateApiKey, async (req, res) => {
  const id = Number(req.params.id);
  const userId = (req as Request & { developerApiUserId?: number }).developerApiUserId ?? null;
  const keyId = (req as Request & { developerApiKeyId?: number }).developerApiKeyId ?? null;
  if (!Number.isSafeInteger(id) || id <= 0) {
    await logRequest(userId, keyId, req, 400);
    return res.status(400).json({ error: "Invalid movie id" });
  }
  const [movie] = await db.select().from(moviesTable)
    .where(and(eq(moviesTable.id, id), eq(moviesTable.isPublished, true))).limit(1);
  await logRequest(userId, keyId, req, movie ? 200 : 404);
  return movie ? res.json(await developerMovieResponse(movie))
    : res.status(404).json({ error: "Published movie not found" });
});

router.get("/admin/usage", requireAdmin, async (req, res) => {
  const rows = await db.select({
    id: developerApiUsageTable.id,
    userId: developerApiUsageTable.userId,
    email: usersTable.email,
    name: usersTable.name,
    endpoint: developerApiUsageTable.endpoint,
    statusCode: developerApiUsageTable.statusCode,
    origin: developerApiUsageTable.origin,
    createdAt: developerApiUsageTable.createdAt,
  }).from(developerApiUsageTable)
    .leftJoin(usersTable, eq(developerApiUsageTable.userId, usersTable.id))
    .orderBy(desc(developerApiUsageTable.createdAt)).limit(500);
  return res.json(rows);
});

router.get("/admin/developers", requireAdmin, async (_req, res) => {
  const standardPriceUgx = await getDeveloperApiBasePriceUgx();
  const rows = await db.select({
    userId: usersTable.id,
    email: usersTable.email,
    name: usersTable.name,
    expiresAt: developerApiAccessTable.expiresAt,
    isTrial: developerApiAccessTable.isTrial,
    isPaused: developerApiAccessTable.isPaused,
    customPriceUgx: developerApiAccessTable.customPriceUgx,
    updatedAt: developerApiAccessTable.updatedAt,
    keyCount: sql<number>`(select count(*) from developer_api_keys where user_id = ${usersTable.id})`,
    activeKeyCount: sql<number>`(select count(*) from developer_api_keys where user_id = ${usersTable.id} and revoked_at is null)`,
    requestCount: sql<number>`(select count(*) from developer_api_usage where user_id = ${usersTable.id})`,
  }).from(developerApiAccessTable)
    .innerJoin(usersTable, eq(developerApiAccessTable.userId, usersTable.id))
    .orderBy(desc(developerApiAccessTable.updatedAt));
  const licenseRows = await db.select({
    developerUserId: developerApiMovieLicensesTable.developerUserId,
    movieId: developerApiMovieLicensesTable.movieId,
  }).from(developerApiMovieLicensesTable);
  const movieIdsByDeveloper = new Map<number, number[]>();
  for (const license of licenseRows) {
    const ids = movieIdsByDeveloper.get(license.developerUserId) ?? [];
    ids.push(license.movieId);
    movieIdsByDeveloper.set(license.developerUserId, ids);
  }
  return res.json(rows.map((row) => ({
    ...row,
    expiresAt: row.expiresAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    keyCount: Number(row.keyCount),
    activeKeyCount: Number(row.activeKeyCount),
    requestCount: Number(row.requestCount),
    priceUgx: getDeveloperApiPriceUgx(row.customPriceUgx, standardPriceUgx),
    active: row.expiresAt > new Date() && !row.isPaused,
    licensedMovieIds: movieIdsByDeveloper.get(row.userId) ?? [],
  })));
});

router.get("/admin/pricing", requireAdmin, async (_req, res): Promise<void> => {
  res.json({ priceUgx: await getDeveloperApiBasePriceUgx() });
});

router.put("/admin/pricing", requireAdmin, async (req, res): Promise<void> => {
  const priceUgx = Number(req.body?.priceUgx);
  if (!Number.isSafeInteger(priceUgx) || priceUgx < 1 || priceUgx > 1_000_000_000) {
    res.status(400).json({ error: "Enter a whole-number monthly price from UGX 1 to UGX 1,000,000,000." });
    return;
  }

  const previousPriceUgx = await getDeveloperApiBasePriceUgx();
  const now = new Date();
  let notifiedAccounts = 0;
  await db.transaction(async (tx) => {
    await tx.insert(siteSettingsTable)
      .values({ key: DEVELOPER_API_PRICE_SETTING_KEY, value: String(priceUgx) })
      .onConflictDoUpdate({
        target: siteSettingsTable.key,
        set: { value: String(priceUgx), updatedAt: now },
      });
    if (priceUgx !== previousPriceUgx) {
      const updated = await tx.update(developerApiAccessTable)
        .set({
          priceChangeFromUgx: previousPriceUgx,
          priceChangeToUgx: priceUgx,
          priceChangeNoticeExpiresAt: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000),
          priceChangeNoticeDismissedAt: null,
          updatedAt: now,
        })
        .where(isNull(developerApiAccessTable.customPriceUgx))
        .returning({ userId: developerApiAccessTable.userId });
      notifiedAccounts = updated.length;
    }
  });
  res.json({ success: true, priceUgx, notifiedAccounts });
});

router.get("/admin/movies", requireAdmin, async (_req, res) => {
  const movies = await db.select({
    id: moviesTable.id, title: moviesTable.title, year: moviesTable.year,
  }).from(moviesTable).where(eq(moviesTable.isPublished, true)).orderBy(moviesTable.title);
  return res.json(movies);
});

router.put("/admin/developers/:userId/movies", requireAdmin, async (req, res) => {
  const userId = Number(req.params.userId);
  const rawIds = req.body?.movieIds;
  if (!Number.isSafeInteger(userId) || userId <= 0 || !Array.isArray(rawIds)
    || rawIds.some((id: unknown) => !Number.isSafeInteger(id) || Number(id) <= 0)) {
    return res.status(400).json({ error: "Provide a developer account and an array of published movie IDs." });
  }
  const movieIds = [...new Set(rawIds as number[])];
  const [account] = await db.select({ userId: developerApiAccessTable.userId })
    .from(developerApiAccessTable).where(eq(developerApiAccessTable.userId, userId)).limit(1);
  if (!account) return res.status(404).json({ error: "Developer API account not found." });
  const published = movieIds.length
    ? await db.select({ id: moviesTable.id }).from(moviesTable)
      .where(and(eq(moviesTable.isPublished, true), inArray(moviesTable.id, movieIds)))
    : [];
  if (published.length !== movieIds.length) {
    return res.status(400).json({ error: "Only published movies can be licensed to a developer." });
  }
  await db.transaction(async (tx) => {
    await tx.delete(developerApiMovieLicensesTable)
      .where(eq(developerApiMovieLicensesTable.developerUserId, userId));
    if (movieIds.length) {
      await tx.insert(developerApiMovieLicensesTable).values(movieIds.map((movieId) => ({
        developerUserId: userId, movieId,
      })));
    }
  });
  return res.json({ success: true, licensedMovieIds: movieIds });
});

router.post("/admin/developers", requireAdmin, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const days = Number(req.body?.days ?? 30);
  if (!email || !Number.isSafeInteger(days) || days < 1 || days > 365) {
    return res.status(400).json({ error: "Enter an existing Vitu user email and access duration from 1 to 365 days." });
  }
  const [user] = await db.select().from(usersTable).where(eq(sql`lower(${usersTable.email})`, email)).limit(1);
  if (!user) return res.status(404).json({ error: "No Vitu account found for that email. The user must sign up first." });
  const [existing] = await db.select({ userId: developerApiAccessTable.userId })
    .from(developerApiAccessTable).where(eq(developerApiAccessTable.userId, user.id)).limit(1);
  if (existing) return res.status(409).json({ error: "This user already has developer API access. Edit their account below." });
  const expiresAt = new Date(Date.now() + days * 86_400_000);
  await db.insert(developerApiAccessTable).values({ userId: user.id, expiresAt, isTrial: true });
  return res.status(201).json({ success: true, email: user.email, expiresAt: expiresAt.toISOString() });
});

router.patch("/admin/developers/:userId", requireAdmin, async (req, res) => {
  const userId = Number(req.params.userId);
  if (!Number.isSafeInteger(userId) || userId <= 0) return res.status(400).json({ error: "Invalid developer account." });
  const patch: Partial<typeof developerApiAccessTable.$inferInsert> = { updatedAt: new Date() };
  if (req.body?.isPaused !== undefined) {
    if (typeof req.body.isPaused !== "boolean") return res.status(400).json({ error: "Pause state must be true or false." });
    patch.isPaused = req.body.isPaused;
  }
  if (req.body?.expiresAt !== undefined) {
    const expiry = new Date(req.body.expiresAt);
    if (!Number.isFinite(expiry.getTime())) return res.status(400).json({ error: "Enter a valid access expiration date." });
    patch.expiresAt = expiry;
  }
  if (req.body?.priceUgx !== undefined) {
    const priceUgx = Number(req.body.priceUgx);
    if (!Number.isSafeInteger(priceUgx) || priceUgx < 1 || priceUgx > 1_000_000_000) {
      return res.status(400).json({ error: "Enter a whole-number monthly price from UGX 1 to UGX 1,000,000,000." });
    }
    const [account] = await db.select({
      customPriceUgx: developerApiAccessTable.customPriceUgx,
    }).from(developerApiAccessTable)
      .where(eq(developerApiAccessTable.userId, userId)).limit(1);
    if (!account) return res.status(404).json({ error: "Developer API account not found." });
    const standardPriceUgx = await getDeveloperApiBasePriceUgx();
    const previousPriceUgx = getDeveloperApiPriceUgx(account.customPriceUgx, standardPriceUgx);
    patch.customPriceUgx = priceUgx;
    if (priceUgx !== previousPriceUgx) {
      patch.priceChangeFromUgx = previousPriceUgx;
      patch.priceChangeToUgx = priceUgx;
      patch.priceChangeNoticeExpiresAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      patch.priceChangeNoticeDismissedAt = null;
    }
  }
  const [updated] = await db.update(developerApiAccessTable).set(patch)
    .where(eq(developerApiAccessTable.userId, userId))
    .returning({ userId: developerApiAccessTable.userId });
  return updated ? res.json({ success: true }) : res.status(404).json({ error: "Developer API account not found." });
});

router.delete("/admin/developers/:userId", requireAdmin, async (req, res) => {
  const userId = Number(req.params.userId);
  if (!Number.isSafeInteger(userId) || userId <= 0) return res.status(400).json({ error: "Invalid developer account." });
  const [account] = await db.select({ userId: developerApiAccessTable.userId })
    .from(developerApiAccessTable).where(eq(developerApiAccessTable.userId, userId)).limit(1);
  if (!account) return res.status(404).json({ error: "Developer API account not found." });
  await db.update(developerApiKeysTable).set({ revokedAt: new Date() })
    .where(and(eq(developerApiKeysTable.userId, userId), isNull(developerApiKeysTable.revokedAt)));
  await db.delete(developerApiAccessTable).where(eq(developerApiAccessTable.userId, userId));
  return res.json({ success: true, keysRevoked: true, usageHistoryPreserved: true });
});

router.post("/admin/trials", requireAdmin, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const days = Number(req.body?.days);
  if (!email || !Number.isSafeInteger(days) || days < 1 || days > 90) {
    return res.status(400).json({ error: "Enter a developer email and trial duration from 1 to 90 days" });
  }
  const [user] = await db.select().from(usersTable).where(eq(sql`lower(${usersTable.email})`, email)).limit(1);
  if (!user) return res.status(404).json({ error: "No Vitu account found for that email" });
  const [existing] = await db.select().from(developerApiAccessTable)
    .where(eq(developerApiAccessTable.userId, user.id)).limit(1);
  const base = existing?.expiresAt && existing.expiresAt > new Date() ? existing.expiresAt : new Date();
  const expiresAt = new Date(base.getTime() + days * 86_400_000);
  await db.insert(developerApiAccessTable).values({ userId: user.id, expiresAt, isTrial: true })
    .onConflictDoUpdate({ target: developerApiAccessTable.userId, set: { expiresAt, isTrial: true, updatedAt: new Date() } });
  return res.json({ success: true, email: user.email, expiresAt: expiresAt.toISOString() });
});

export default router;
