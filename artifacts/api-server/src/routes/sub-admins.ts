import { Router } from "express";
import bcrypt from "bcryptjs";
import { createCipheriv, createDecipheriv, randomBytes, hkdfSync } from "node:crypto";
import { db, subAdminsTable, moviesTable, withdrawalsTable, usersTable, vjDailyViewsTable, movieWatchSessionsTable } from "@workspace/db";
import { and, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import { requireAdmin } from "../lib/admin-auth";
import { issueSubAdminToken, revokeSubAdminToken, requireSubAdmin, type SubAdminAuthedRequest } from "../lib/sub-admin-auth";
import { GetVjAnalyticsResponse, VjCreateMovieBody, UpdateVjMovieParams, DeleteVjMovieParams } from "@workspace/api-zod";
import { getVjWatchStats, isVjWithdrawalUnlocked, payoutFromVjWatchSeconds, VJ_PAYOUT_RATE_UGX } from "../lib/vj-earnings";
import { imageUrlForClient } from "../lib/media-url";
import { ACCOUNT_PASSWORD_POLICY_MESSAGE, isValidAccountPassword } from "../lib/password-policy";
import { keyFromPublicUrl } from "../lib/wasabi";
import {
  InvalidMovieVideoSourceError,
  getMovieStreamingReadiness,
  publishMovieWhenReady,
  verifyUploadedVideoUrls,
} from "../lib/movie-publication";

const router = Router();

const ANALYTICS_DAYS = 30;
const UPLOAD_MONTHS = 12;
const TMDB_CREDENTIAL_PIN_MAX_ATTEMPTS = 5;
const TMDB_CREDENTIAL_PIN_LOCK_MS = 15 * 60 * 1000;

function tmdbCredentialEncryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is required to protect saved TMDB credentials.");
  return Buffer.from(hkdfSync("sha256", Buffer.from(secret), Buffer.from("vitu-tmdb-credentials-v1"), Buffer.from("vj-profile"), 32));
}

function encryptTmdbApiKey(apiKey: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tmdbCredentialEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  return `${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decryptTmdbApiKey(value: string): string {
  const [ivPart, tagPart, encryptedPart] = value.split(".");
  if (!ivPart || !tagPart || !encryptedPart) throw new Error("Saved TMDB credential is malformed.");
  const decipher = createDecipheriv("aes-256-gcm", tmdbCredentialEncryptionKey(), Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedPart, "base64url")), decipher.final()]).toString("utf8");
}

function episodeVideoUrls(seasons: unknown): string[] {
  if (!Array.isArray(seasons)) return [];
  return seasons.flatMap((season) => {
    if (!season || typeof season !== "object" || !("episodes" in season) || !Array.isArray(season.episodes)) {
      return [];
    }
    return season.episodes.flatMap((episode: unknown) => {
      if (!episode || typeof episode !== "object" || !("url" in episode) || typeof episode.url !== "string") {
        return [];
      }
      return [episode.url];
    });
  });
}

function kampalaDateString(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Kampala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function shiftCalendarDate(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function publicSubAdmin(s: typeof subAdminsTable.$inferSelect) {
  return {
    id: s.id,
    username: s.username,
    displayName: s.displayName,
    email: s.email ?? null,
    phone: s.phone ?? null,
    role: s.role,
    isActive: s.isActive,
    advancedUploadEnabled: s.advancedUploadEnabled,
    hasTmdbApiKey: Boolean(s.tmdbApiKeyEncrypted),
    mobileMoneyNumber: s.mobileMoneyNumber ?? null,
    createdAt: s.createdAt.toISOString(),
  };
}

// ---- VJ login (public) ----
router.post("/login", async (req, res) => {
  const identifier = String(req.body?.username ?? req.body?.email ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");
  if (!identifier || !password) return res.status(400).json({ error: "Missing credentials" });
  // Allow login by either username or email.
  const [byUsername] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.username, identifier)).limit(1);
  const row = byUsername
    ?? (await db.select().from(subAdminsTable).where(eq(subAdminsTable.email, identifier)).limit(1))[0];
  if (!row || !row.isActive) return res.status(401).json({ error: "Invalid credentials" });
  const ok = await bcrypt.compare(password, row.passwordHash);
  if (!ok) return res.status(401).json({ error: "Invalid credentials" });
  const { token, expiresAt } = await issueSubAdminToken(row.id);
  return res.json({ success: true, token, expiresAt, subAdmin: publicSubAdmin(row) });
});

router.post("/logout", async (req, res) => {
  await revokeSubAdminToken(req.header("x-vj-token"));
  return res.json({ success: true, message: "Logged out" });
});

// ---- VJ self-service ----
router.get("/me", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const [row] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.id, req.subAdmin!.id)).limit(1);
  if (!row) return res.status(404).json({ error: "Not found" });
  return res.json(publicSubAdmin(row));
});

router.post("/me/movie-metadata", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const [uploader] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.id, req.subAdmin!.id)).limit(1);
  if (!uploader?.advancedUploadEnabled) return res.status(403).json({ error: "ID-assisted uploads are not enabled for this VJ account." });
  const catalog = req.body?.catalog === "imdb" ? "imdb" : req.body?.catalog === "tmdb" ? "tmdb" : null;
  const id = String(req.body?.id ?? "").trim();
  if (!catalog || (catalog === "tmdb" ? !/^\d+$/.test(id) : !/^tt\d+$/i.test(id))) {
    return res.status(400).json({ error: "Choose TMDB or IMDb and enter a valid movie ID." });
  }
  if (!uploader.tmdbApiKeyEncrypted) return res.status(400).json({ error: "Save your TMDB API key in your VJ profile before loading movie details." });
  try {
    const apiKey = decryptTmdbApiKey(uploader.tmdbApiKeyEncrypted);
    const findUrl = catalog === "imdb"
      ? new URL(`https://api.themoviedb.org/3/find/${encodeURIComponent(id)}`)
      : new URL(`https://api.themoviedb.org/3/movie/${encodeURIComponent(id)}`);
    if (catalog === "imdb") findUrl.searchParams.set("external_source", "imdb_id");
    findUrl.searchParams.set("api_key", apiKey);
    const foundResponse = await fetch(findUrl);
    if (!foundResponse.ok) {
      return res.status(foundResponse.status === 401 ? 401 : 404).json({ error: foundResponse.status === 401 ? "TMDB rejected that API key." : "Movie ID was not found in TMDB." });
    }
    const found = await foundResponse.json() as any;
    const movieId = catalog === "imdb" ? found.movie_results?.[0]?.id : found.id;
    if (!movieId) return res.status(404).json({ error: "No movie was found for that ID." });
    const detailsUrl = new URL(`https://api.themoviedb.org/3/movie/${movieId}`);
    detailsUrl.searchParams.set("append_to_response", "credits");
    detailsUrl.searchParams.set("api_key", apiKey);
    const detailsResponse = await fetch(detailsUrl);
    if (!detailsResponse.ok) return res.status(502).json({ error: "TMDB found the ID but could not load the movie details." });
    const movie = await detailsResponse.json() as any;
    return res.json({
      title: movie.title ?? "",
      description: movie.overview ?? "",
      year: Number(String(movie.release_date ?? "").slice(0, 4)) || null,
      genre: Array.isArray(movie.genres) ? movie.genres.map((genre: any) => genre.name).join(", ") : "",
      duration: movie.runtime ? `${movie.runtime} min` : "",
      actors: Array.isArray(movie.credits?.cast) ? movie.credits.cast.slice(0, 12).map((person: any) => person.name).join(", ") : "",
      imageUrl: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : "",
      externalMovieId: `${catalog}:${id}`,
    });
  } catch (error) {
    // The TMDB key is sent in the upstream query string; never include fetch errors
    // in logs because an error URL could contain that credential.
    req.log.warn("VJ movie metadata lookup failed");
    return res.status(502).json({ error: "TMDB could not be reached. Try again later." });
  }
});

router.post("/me/tmdb-credentials", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const [uploader] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.id, req.subAdmin!.id)).limit(1);
  if (!uploader?.advancedUploadEnabled) return res.status(403).json({ error: "ID-assisted uploads are not enabled for this VJ account." });
  const apiKey = String(req.body?.apiKey ?? "").trim();
  const pin = String(req.body?.pin ?? "");
  if (!apiKey || apiKey.length > 256 || !/^\d{6,12}$/.test(pin)) {
    return res.status(400).json({ error: "Enter a valid TMDB API key and a 6–12 digit PIN." });
  }
  try {
    const encrypted = encryptTmdbApiKey(apiKey);
    const pinHash = await bcrypt.hash(pin, 12);
    await db.update(subAdminsTable).set({
      tmdbApiKeyEncrypted: encrypted,
      tmdbCredentialPinHash: pinHash,
      tmdbCredentialPinFailedAttempts: 0,
      tmdbCredentialPinLockedUntil: null,
    }).where(eq(subAdminsTable.id, uploader.id));
    return res.json({ saved: true });
  } catch (error) {
    req.log.error({ err: error }, "Could not save VJ TMDB credentials");
    return res.status(500).json({ error: "Could not securely save the TMDB credentials." });
  }
});

router.delete("/me/tmdb-credentials", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  await db.update(subAdminsTable).set({
    tmdbApiKeyEncrypted: null,
    tmdbCredentialPinHash: null,
    tmdbCredentialPinFailedAttempts: 0,
    tmdbCredentialPinLockedUntil: null,
  }).where(eq(subAdminsTable.id, req.subAdmin!.id));
  return res.json({ saved: false });
});

router.post("/me/tmdb-credentials/reveal", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const pin = String(req.body?.pin ?? "");
  if (!/^\d{6,12}$/.test(pin)) return res.status(400).json({ error: "Enter your 6–12 digit PIN." });
  const [uploader] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.id, req.subAdmin!.id)).limit(1);
  if (!uploader?.tmdbApiKeyEncrypted || !uploader.tmdbCredentialPinHash) {
    return res.status(404).json({ error: "No TMDB API key is saved." });
  }
  const now = new Date();
  if (uploader.tmdbCredentialPinLockedUntil && uploader.tmdbCredentialPinLockedUntil > now) {
    return res.status(423).json({ error: "PIN verification is locked temporarily. Try again later." });
  }
  if (!(await bcrypt.compare(pin, uploader.tmdbCredentialPinHash))) {
    const attempts = uploader.tmdbCredentialPinFailedAttempts + 1;
    const lockedUntil = attempts >= TMDB_CREDENTIAL_PIN_MAX_ATTEMPTS
      ? new Date(now.getTime() + TMDB_CREDENTIAL_PIN_LOCK_MS)
      : null;
    await db.update(subAdminsTable).set({
      tmdbCredentialPinFailedAttempts: lockedUntil ? 0 : attempts,
      tmdbCredentialPinLockedUntil: lockedUntil,
    }).where(eq(subAdminsTable.id, uploader.id));
    return res.status(lockedUntil ? 423 : 401).json({
      error: lockedUntil ? "Too many incorrect PIN attempts. Try again in 15 minutes." : "Incorrect PIN.",
    });
  }
  await db.update(subAdminsTable).set({
    tmdbCredentialPinFailedAttempts: 0,
    tmdbCredentialPinLockedUntil: null,
  }).where(eq(subAdminsTable.id, uploader.id));
  try {
    return res.json({ apiKey: decryptTmdbApiKey(uploader.tmdbApiKeyEncrypted) });
  } catch (error) {
    req.log.error({ err: error }, "Could not decrypt VJ TMDB credentials");
    return res.status(500).json({ error: "Could not read the saved TMDB API key." });
  }
});

router.put("/me", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const { displayName, email, phone, mobileMoneyNumber } = req.body ?? {};
  const updates: Record<string, unknown> = {};
  if (typeof displayName === "string" && displayName.trim()) updates.displayName = displayName.trim();
  if (typeof email === "string") {
    const normalized = email.trim().toLowerCase() || null;
    if (normalized && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)) {
      return res.status(400).json({ error: "Invalid email" });
    }
    if (normalized) {
      const [taken] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.email, normalized)).limit(1);
      if (taken && taken.id !== req.subAdmin!.id) return res.status(409).json({ error: "That email is already in use" });
    }
    updates.email = normalized;
  }
  if (typeof phone === "string") updates.phone = phone.trim() || null;
  if (typeof mobileMoneyNumber === "string") updates.mobileMoneyNumber = mobileMoneyNumber.trim() || null;
  if (Object.keys(updates).length > 0) {
    await db.update(subAdminsTable).set(updates).where(eq(subAdminsTable.id, req.subAdmin!.id));
  }
  const [row] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.id, req.subAdmin!.id)).limit(1);
  return res.json(publicSubAdmin(row!));
});

router.post("/me/change-password", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const current = String(req.body?.currentPassword ?? "");
  const next = String(req.body?.newPassword ?? "");
  if (!isValidAccountPassword(next)) {
    res.status(400).json({ error: ACCOUNT_PASSWORD_POLICY_MESSAGE });
    return;
  }
  const [row] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.id, req.subAdmin!.id)).limit(1);
  if (!row) return res.status(404).json({ error: "Not found" });
  const ok = await bcrypt.compare(current, row.passwordHash);
  if (!ok) return res.status(401).json({ error: "Current password is wrong" });
  const passwordHash = await bcrypt.hash(next, 10);
  await db.update(subAdminsTable).set({ passwordHash }).where(eq(subAdminsTable.id, row.id));
  return res.json({ success: true, message: "Password updated" });
});

// ---- Earnings (VJ self) ----
async function computeEarnings(subAdminId: number) {
  const [movieAgg] = await db
    .select({
      movieCount: sql<number>`count(*)`,
      totalViews: sql<number>`coalesce(sum(${moviesTable.viewCount}), 0)`,
    })
    .from(moviesTable)
    .where(eq(moviesTable.uploadedById, subAdminId));

  const watchStats = await getVjWatchStats(subAdminId);
  const [subAdmin] = await db
    .select({ earningsCutoverAt: subAdminsTable.earningsCutoverAt })
    .from(subAdminsTable)
    .where(eq(subAdminsTable.id, subAdminId))
    .limit(1);

  const [withdrawAgg] = await db
    .select({
      paid: sql<number>`coalesce(sum(case when ${withdrawalsTable.status} = 'paid' then ${withdrawalsTable.amountUgx} else 0 end), 0)`,
      pending: sql<number>`coalesce(sum(case when ${withdrawalsTable.status} in ('pending','approved') then ${withdrawalsTable.amountUgx} else 0 end), 0)`,
    })
    .from(withdrawalsTable)
    .where(and(
      eq(withdrawalsTable.subAdminId, subAdminId),
      gte(withdrawalsTable.requestedAt, subAdmin?.earningsCutoverAt ?? new Date()),
    ));

  const totalViews = Number(movieAgg?.totalViews ?? 0);
  const movieCount = Number(movieAgg?.movieCount ?? 0);
  const grossUgx = watchStats.earningsUgx;
  const paidUgx = Number(withdrawAgg?.paid ?? 0);
  const pendingUgx = Number(withdrawAgg?.pending ?? 0);
  const availableUgx = Math.max(0, grossUgx - paidUgx - pendingUgx);
  return {
    movieCount,
    totalViews,
    watchHours: watchStats.watchHours,
    grossUgx,
    paidUgx,
    pendingUgx,
    availableUgx,
    withdrawalUnlocked: isVjWithdrawalUnlocked(watchStats.watchSeconds),
    ratePer1000WatchHoursUgx: VJ_PAYOUT_RATE_UGX,
  };
}

router.get("/me/earnings", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const data = await computeEarnings(req.subAdmin!.id);
  return res.json(data);
});

async function getVjAnalytics(subAdminId: number) {
  const today = kampalaDateString();
  const firstDay = shiftCalendarDate(today, -(ANALYTICS_DAYS - 1));
  const dailyRows = await db
    .select({
      date: vjDailyViewsTable.viewDate,
      views: sql<number>`coalesce(sum(${vjDailyViewsTable.viewCount}), 0)`,
    })
    .from(vjDailyViewsTable)
    .where(and(
      eq(vjDailyViewsTable.subAdminId, subAdminId),
      gte(vjDailyViewsTable.viewDate, firstDay),
      lte(vjDailyViewsTable.viewDate, today),
    ))
    .groupBy(vjDailyViewsTable.viewDate)
    .orderBy(vjDailyViewsTable.viewDate);

  const viewsByDate = new Map(dailyRows.map((row) => [row.date, Number(row.views)]));
  const dailyViews = Array.from({ length: ANALYTICS_DAYS }, (_, index) => {
    const date = shiftCalendarDate(firstDay, index);
    return { date, views: viewsByDate.get(date) ?? 0 };
  });

  const watchStats = await getVjWatchStats(subAdminId);
  const topMovieRows = await db
    .select({
      id: moviesTable.id,
      title: moviesTable.title,
      views: moviesTable.viewCount,
      watchSeconds: sql<number>`coalesce(sum(${movieWatchSessionsTable.payoutEligibleSeconds}), 0)`,
    })
    .from(moviesTable)
    .leftJoin(movieWatchSessionsTable, eq(movieWatchSessionsTable.movieId, moviesTable.id))
    .where(eq(moviesTable.uploadedById, subAdminId))
    .groupBy(moviesTable.id, moviesTable.title, moviesTable.viewCount, moviesTable.createdAt)
    .orderBy(
      desc(sql`coalesce(sum(${movieWatchSessionsTable.payoutEligibleSeconds}), 0)`),
      desc(moviesTable.viewCount),
      desc(moviesTable.createdAt),
    )
    .limit(10);

  const currentMonth = kampalaDateString().slice(0, 7);
  const [year, month] = currentMonth.split("-").map(Number);
  const monthKeys = Array.from({ length: UPLOAD_MONTHS }, (_, index) => {
    const value = new Date(Date.UTC(year, month - 1 - (UPLOAD_MONTHS - 1 - index), 1));
    return value.toISOString().slice(0, 7);
  });
  const firstMonthStart = new Date(`${monthKeys[0]}-01T00:00:00+03:00`);
  const monthBucket = sql`date_trunc('month', ${moviesTable.createdAt})`;
  const monthRows = await db
    .select({
      month: sql<string>`to_char(${monthBucket}, 'YYYY-MM')`,
      movies: sql<number>`count(*)`,
    })
    .from(moviesTable)
    .where(and(eq(moviesTable.uploadedById, subAdminId), gte(moviesTable.createdAt, firstMonthStart)))
    .groupBy(monthBucket)
    .orderBy(monthBucket);
  const uploadsByMonthMap = new Map(monthRows.map((row) => [row.month, Number(row.movies)]));
  const uploadsByMonth = monthKeys.map((month) => ({
    month,
    movies: uploadsByMonthMap.get(month) ?? 0,
  }));

  return GetVjAnalyticsResponse.parse({
    dailyViews,
    topMovies: topMovieRows.map((movie) => ({
      id: movie.id,
      title: movie.title,
      views: movie.views ?? 0,
      watchHours: watchStats.byMovieId.get(movie.id)?.watchHours ?? 0,
    })),
    uploadsByMonth,
  });
}

router.get("/me/analytics", requireSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  res.json(await getVjAnalytics(req.subAdmin!.id));
});

router.post("/me/movies", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const body = VjCreateMovieBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const b = body.data;
  const [uploader] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.id, req.subAdmin!.id)).limit(1);
  const videoUrls = [b.videoUrl, ...episodeVideoUrls(b.seasons)];
  const usesDirectLink = videoUrls.some((url) => !keyFromPublicUrl(url));
  if (!uploader?.advancedUploadEnabled && (b.externalMovieId || usesDirectLink)) {
    return res.status(403).json({ error: "ID metadata and direct movie links are not enabled for this VJ account." });
  }
  if (
    !b.description?.trim()
    || !b.imageUrl?.trim()
    || !b.genre?.trim()
    || !b.year
    || !b.rating?.trim()
    || !b.duration?.trim()
    || !b.actors?.trim()
  ) {
    res.status(400).json({ error: "Enter all movie details manually before uploading." });
    return;
  }
  const duplicateWhere = or(
    sql`lower(trim(${moviesTable.title})) = lower(trim(${b.title}))`,
    b.externalMovieId ? eq(moviesTable.externalMovieId, b.externalMovieId.trim()) : undefined,
    eq(moviesTable.videoUrl, b.videoUrl),
  );
  const [duplicate] = duplicateWhere
    ? await db.select().from(moviesTable).where(duplicateWhere).limit(1)
    : [];
  if (duplicate && (!b.duplicateAction || !b.duplicateOfId)) {
    return res.status(409).json({ error: `DUPLICATE_MOVIE:${duplicate.id}:${duplicate.title}` });
  }
  const selectedDuplicate = duplicate && b.duplicateOfId === duplicate.id ? duplicate : null;
  if (b.duplicateAction && !selectedDuplicate) {
    return res.status(400).json({ error: "The selected duplicate no longer matches this movie." });
  }
  if (b.duplicateAction === "overwrite" && selectedDuplicate?.uploadedById !== req.subAdmin!.id) {
    return res.status(403).json({ error: "VJs can only overwrite movies they uploaded. Ask an admin to overwrite this movie." });
  }
  let videosReady: boolean;
  try {
    videosReady = await verifyUploadedVideoUrls([b.videoUrl, ...episodeVideoUrls(b.seasons)], req.subAdmin!.id);
  } catch (error) {
    if (error instanceof InvalidMovieVideoSourceError) {
      res.status(400).json({ error: error.message });
      return;
    }
    req.log.warn({ err: error }, "VJ movie publication blocked because uploaded videos could not be verified");
    res.status(503).json({ error: "Unable to verify the uploaded videos. Please check the upload and try again." });
    return;
  }
  const values = {
    title: b.title,
    description: b.description ?? "",
    imageUrl: b.imageUrl || "/logo.svg",
    videoUrl: b.videoUrl,
    genre: b.genre || "Uncategorized",
    year: Number(b.year ?? new Date().getFullYear()),
    rating: b.rating ?? "PG",
    duration: b.duration ?? "0:00",
    isFree: !!b.isFree,
    isFeatured: !!b.isFeatured,
    isClearCopy: !!b.isClearCopy,
    isSeries: !!b.isSeries,
    seasons: Array.isArray(b.seasons) ? b.seasons : null,
    actors: b.actors || null,
    externalMovieId: b.externalMovieId?.trim() || null,
    externalMovieUrl: b.externalMovieUrl?.trim() || null,
    streamingDetails: b.streamingDetails?.trim() || null,
    parentMovieId: selectedDuplicate ? (selectedDuplicate.parentMovieId ?? selectedDuplicate.id) : null,
    vj: b.isClearCopy || b.duplicateAction === "clear_copy" ? null : req.subAdmin!.displayName,
    uploadedById: req.subAdmin!.id,
    isPublished: false,
  };
  let row: typeof moviesTable.$inferSelect | undefined;
  if (b.duplicateAction === "overwrite" && selectedDuplicate) {
    [row] = await db.update(moviesTable).set(values).where(eq(moviesTable.id, selectedDuplicate.id)).returning();
  } else {
    [row] = await db.insert(moviesTable).values(values).returning();
  }
  if (!row) return res.status(500).json({ error: "Movie could not be saved." });
  if (videosReady) await publishMovieWhenReady(row.id);
  return res.status(201).json({ id: row.id });
});

router.get("/me/movies", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const rows = await db
    .select()
    .from(moviesTable)
    .where(eq(moviesTable.uploadedById, req.subAdmin!.id))
    .orderBy(sql`${moviesTable.createdAt} desc`);
  const watchStats = await getVjWatchStats(req.subAdmin!.id);
  const streamingReadiness = await getMovieStreamingReadiness(rows);
  return res.json(rows.map((movie) => {
    return {
      id: movie.id,
      title: movie.title,
      description: movie.description,
      rating: movie.rating,
      duration: movie.duration,
      actors: movie.actors,
      streamingDetails: movie.streamingDetails ?? null,
      isFree: movie.isFree,
      isFeatured: movie.isFeatured,
      isClearCopy: movie.isClearCopy,
      imageUrl: imageUrlForClient(movie.imageUrl, req),
      isSeries: movie.isSeries,
      genre: movie.genre,
      year: movie.year,
      viewCount: movie.viewCount ?? 0,
      watchHours: watchStats.byMovieId.get(movie.id)?.watchHours ?? 0,
      createdAt: movie.createdAt.toISOString(),
      isPublished: movie.isPublished,
      streamingReady: streamingReadiness.get(movie.id) ?? false,
      videoUrl: movie.videoUrl,
      seasons: movie.seasons,
      externalMovieId: movie.externalMovieId ?? null,
      externalMovieUrl: movie.externalMovieUrl ?? null,
      parentMovieId: movie.parentMovieId ?? null,
    };
  }));
});

router.get("/me/movies/duplicates", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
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

router.put("/me/movies/:id", requireSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  const params = UpdateVjMovieParams.safeParse({ id: Number(req.params.id) });
  const body = VjCreateMovieBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Invalid movie details" });
    return;
  }
  const [existing] = await db.select().from(moviesTable).where(and(
    eq(moviesTable.id, params.data.id),
    eq(moviesTable.uploadedById, req.subAdmin!.id),
  )).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Movie not found" });
    return;
  }
  const b = body.data;
  const updatedVideoUrl = b.videoUrl || existing.videoUrl;
  const updatedSeasons = b.seasons ?? existing.seasons;
  const isSeries = b.isSeries ?? existing.isSeries;
  const isClearCopy = b.isClearCopy ?? existing.isClearCopy;
  let videosReady: boolean;
  try {
    videosReady = await verifyUploadedVideoUrls([
      updatedVideoUrl,
      ...episodeVideoUrls(isSeries ? updatedSeasons : null),
    ], req.subAdmin!.id);
  } catch (error) {
    if (error instanceof InvalidMovieVideoSourceError) {
      res.status(400).json({ error: error.message });
      return;
    }
    req.log.warn({ err: error }, "Could not verify updated VJ movie videos");
    res.status(503).json({ error: "Unable to verify the uploaded videos. Please check the upload and try again." });
    return;
  }
  const [updated] = await db.update(moviesTable).set({
    title: b.title,
    description: b.description,
    imageUrl: b.imageUrl,
    videoUrl: updatedVideoUrl,
    genre: b.genre,
    year: Number(b.year ?? existing.year),
    rating: b.rating ?? existing.rating,
    duration: b.duration ?? existing.duration,
    isFree: b.isFree ?? existing.isFree,
    isFeatured: b.isFeatured ?? existing.isFeatured,
    isClearCopy,
    isSeries,
    seasons: isSeries ? updatedSeasons : null,
    actors: b.actors === undefined ? existing.actors : b.actors,
    externalMovieId: b.externalMovieId === undefined ? existing.externalMovieId : b.externalMovieId,
    externalMovieUrl: b.externalMovieUrl === undefined ? existing.externalMovieUrl : b.externalMovieUrl,
    streamingDetails: b.streamingDetails === undefined ? existing.streamingDetails : b.streamingDetails,
    vj: isClearCopy ? null : req.subAdmin!.displayName,
    isPublished: existing.isPublished && (
      videosReady || (updatedVideoUrl === existing.videoUrl
        && JSON.stringify(episodeVideoUrls(isSeries ? updatedSeasons : null)) === JSON.stringify(episodeVideoUrls(existing.seasons)))
    ),
  }).where(eq(moviesTable.id, existing.id)).returning({ id: moviesTable.id });
  if (videosReady) await publishMovieWhenReady(existing.id);
  res.json({ id: updated.id });
});

router.delete("/me/movies/:id", requireSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  const params = DeleteVjMovieParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: "Invalid movie id" });
    return;
  }
  const [deleted] = await db.delete(moviesTable).where(and(
    eq(moviesTable.id, params.data.id),
    eq(moviesTable.uploadedById, req.subAdmin!.id),
  )).returning({ id: moviesTable.id });
  if (!deleted) {
    res.status(404).json({ error: "Movie not found" });
    return;
  }
  res.json({ success: true, message: "Movie deleted" });
});

router.post("/me/movies/:id/publish", requireSubAdmin, async (req: SubAdminAuthedRequest, res): Promise<void> => {
  const movieId = Number(req.params.id);
  if (!Number.isSafeInteger(movieId) || movieId < 1) { res.status(400).json({ error: "Invalid movie id" }); return; }
  const [movie] = await db.select({ id: moviesTable.id }).from(moviesTable).where(and(
    eq(moviesTable.id, movieId),
    eq(moviesTable.uploadedById, req.subAdmin!.id),
  )).limit(1);
  if (!movie) { res.status(404).json({ error: "Movie not found" }); return; }
  const result = await publishMovieWhenReady(movie.id);
  if (result === "not-ready") {
    res.status(409).json({ error: "Uploaded movie source files are not available yet." }); return;
  }
  if (result === "not-found") { res.status(404).json({ error: "Movie not found" }); return; }
  res.json({ success: true, isPublished: true });
});

router.post("/me/movies/:id/mp4-retry", requireSubAdmin, async (_req, res) => {
  res.status(410).json({ error: "MP4 processing is disabled. Browser-playable MP4 originals are used directly." });
});

// ---- Admin: manage sub-admins ----
router.get("/:id/analytics", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid id" });
  const [target] = await db
    .select({ id: subAdminsTable.id, role: subAdminsTable.role })
    .from(subAdminsTable)
    .where(eq(subAdminsTable.id, id))
    .limit(1);
  if (!target || target.role !== "vj") return res.status(404).json({ error: "VJ not found" });
  return res.json(await getVjAnalytics(target.id));
});

router.get("/", requireAdmin, async (_req, res) => {
  const rows = await db.select().from(subAdminsTable).orderBy(sql`${subAdminsTable.createdAt} desc`);
  if (!rows.length) return res.json([]);

  // Aggregate the list's earnings in a fixed number of queries instead of
  // issuing several queries for every account on the page.
  const ids = rows.map((row) => row.id);
  const now = new Date();
  const [movieRows, watchRows, withdrawalRows] = await Promise.all([
    db.select({
      subAdminId: moviesTable.uploadedById,
      movieCount: sql<number>`count(*)`,
      totalViews: sql<number>`coalesce(sum(${moviesTable.viewCount}), 0)`,
    })
      .from(moviesTable)
      .where(inArray(moviesTable.uploadedById, ids))
      .groupBy(moviesTable.uploadedById),
    db.select({
      subAdminId: moviesTable.uploadedById,
      watchSeconds: sql<number>`coalesce(sum(${movieWatchSessionsTable.payoutEligibleSeconds}), 0)`,
    })
      .from(movieWatchSessionsTable)
      .innerJoin(moviesTable, eq(movieWatchSessionsTable.movieId, moviesTable.id))
      .where(inArray(moviesTable.uploadedById, ids))
      .groupBy(moviesTable.uploadedById),
    db.select({
      subAdminId: withdrawalsTable.subAdminId,
      paid: sql<number>`coalesce(sum(case when ${withdrawalsTable.status} = 'paid' then ${withdrawalsTable.amountUgx} else 0 end), 0)`,
      pending: sql<number>`coalesce(sum(case when ${withdrawalsTable.status} in ('pending','approved') then ${withdrawalsTable.amountUgx} else 0 end), 0)`,
    })
      .from(withdrawalsTable)
      .innerJoin(subAdminsTable, eq(withdrawalsTable.subAdminId, subAdminsTable.id))
      .where(and(
        inArray(withdrawalsTable.subAdminId, ids),
        gte(withdrawalsTable.requestedAt, sql`coalesce(${subAdminsTable.earningsCutoverAt}, ${now})`),
      ))
      .groupBy(withdrawalsTable.subAdminId),
  ]);
  const moviesBySubAdmin = new Map(movieRows.map((row) => [row.subAdminId, row]));
  const watchBySubAdmin = new Map(watchRows.map((row) => [row.subAdminId, Number(row.watchSeconds ?? 0)]));
  const withdrawalsBySubAdmin = new Map(withdrawalRows.map((row) => [row.subAdminId, row]));
  const out = rows.map((row) => {
    const movieStats = moviesBySubAdmin.get(row.id);
    const watchSeconds = watchBySubAdmin.get(row.id) ?? 0;
    const withdrawalStats = withdrawalsBySubAdmin.get(row.id);
    const paidUgx = Number(withdrawalStats?.paid ?? 0);
    const pendingUgx = Number(withdrawalStats?.pending ?? 0);
    const grossUgx = payoutFromVjWatchSeconds(watchSeconds);
    return {
      ...publicSubAdmin(row),
      earnings: {
        movieCount: Number(movieStats?.movieCount ?? 0),
        totalViews: Number(movieStats?.totalViews ?? 0),
        watchHours: Math.round((watchSeconds / 3600) * 100) / 100,
        grossUgx,
        paidUgx,
        pendingUgx,
        availableUgx: Math.max(0, grossUgx - paidUgx - pendingUgx),
        withdrawalUnlocked: isVjWithdrawalUnlocked(watchSeconds),
        ratePer1000WatchHoursUgx: VJ_PAYOUT_RATE_UGX,
      },
    };
  });
  return res.json(out);
});

router.post("/", requireAdmin, async (req, res) => {
  const email = req.body?.email ? String(req.body.email).trim().toLowerCase() : "";
  // Username is optional — defaults to the email if not provided.
  let username = String(req.body?.username ?? "").trim().toLowerCase();
  if (!username) username = email;
  const displayName = String(req.body?.displayName ?? "").trim();
  const password = String(req.body?.password ?? "");
  const role = String(req.body?.role ?? "vj");
  const phone = req.body?.phone ? String(req.body.phone).trim() : null;
  const mobileMoneyNumber = req.body?.mobileMoneyNumber ? String(req.body.mobileMoneyNumber).trim() : null;

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return res.status(400).json({ error: "A valid email is required" });
  }
  if (!displayName) {
    return res.status(400).json({ error: "A display name is required" });
  }
  if (!isValidAccountPassword(password)) {
    return res.status(400).json({ error: ACCOUNT_PASSWORD_POLICY_MESSAGE });
  }
  if (!["vj", "sub_admin"].includes(role)) return res.status(400).json({ error: "Invalid role" });

  const [usernameTaken] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.username, username)).limit(1);
  if (usernameTaken) return res.status(409).json({ error: "That username is already in use" });
  const [emailTaken] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.email, email)).limit(1);
  if (emailTaken) return res.status(409).json({ error: "That email is already in use" });

  const passwordHash = await bcrypt.hash(password, 10);
  const [row] = await db.insert(subAdminsTable).values({
    username, displayName, passwordHash, role, email, phone, mobileMoneyNumber,
    advancedUploadEnabled: role === "vj" && req.body?.advancedUploadEnabled === true,
  }).returning();

  // Also create a matching user record so the VJ/sub-admin appears in the
  // users table alongside regular subscribers.
  await db.insert(usersTable).values({
    name: displayName,
    email: email || null,
    phone: phone || null,
  }).onConflictDoNothing();

  return res.status(201).json(publicSubAdmin(row));
});

router.put("/:id", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  const updates: Record<string, unknown> = {};
  if (typeof req.body?.displayName === "string") updates.displayName = req.body.displayName.trim();
  if (typeof req.body?.email === "string") {
    const normalized = req.body.email.trim().toLowerCase() || null;
    if (normalized && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)) {
      return res.status(400).json({ error: "Invalid email" });
    }
    if (normalized) {
      const [taken] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.email, normalized)).limit(1);
      if (taken && taken.id !== id) return res.status(409).json({ error: "That email is already in use" });
    }
    updates.email = normalized;
  }
  if (typeof req.body?.phone === "string") updates.phone = req.body.phone.trim() || null;
  if (typeof req.body?.mobileMoneyNumber === "string") updates.mobileMoneyNumber = req.body.mobileMoneyNumber.trim() || null;
  if (typeof req.body?.role === "string" && ["vj", "sub_admin"].includes(req.body.role)) updates.role = req.body.role;
  if (typeof req.body?.isActive === "boolean") updates.isActive = req.body.isActive;
  if (req.body?.role === "sub_admin") updates.advancedUploadEnabled = false;
  else if (typeof req.body?.advancedUploadEnabled === "boolean") updates.advancedUploadEnabled = req.body.advancedUploadEnabled;
  if (typeof req.body?.password === "string" && req.body.password.length > 0) {
    if (!isValidAccountPassword(req.body.password)) {
      res.status(400).json({ error: ACCOUNT_PASSWORD_POLICY_MESSAGE });
      return;
    }
    updates.passwordHash = await bcrypt.hash(req.body.password, 10);
  }
  if (Object.keys(updates).length > 0) {
    await db.update(subAdminsTable).set(updates).where(eq(subAdminsTable.id, id));
  }
  const [row] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.id, id)).limit(1);
  if (!row) return res.status(404).json({ error: "Not found" });
  return res.json(publicSubAdmin(row));
});

router.delete("/:id", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  await db.delete(subAdminsTable).where(eq(subAdminsTable.id, id));
  return res.json({ success: true, message: "Deleted" });
});

export default router;
