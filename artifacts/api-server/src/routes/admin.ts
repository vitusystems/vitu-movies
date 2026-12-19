import { Router } from "express";
import { db } from "@workspace/db";
import {
  commentsTable,
  anonymousPresenceTable,
  adminNavigationReadStatesTable,
  downloadsTable,
  helpRequestsTable,
  likesTable,
  movieSearchesTable,
  movieWatchSessionsTable,
  moviesTable,
  paymentRequestsTable,
  pushSubscriptionsTable,
  signinEventsTable,
  subAdminsTable,
  twoFactorCodesTable,
  usersTable,
  withdrawalsTable,
} from "@workspace/db";
import { and, count, desc, eq, gt, gte, inArray, isNotNull, max, or, sql } from "drizzle-orm";
import { clerkClient } from "@clerk/express";
import {
  AdminLoginBody,
  GetAdminNavigationCountsResponse,
  MarkAdminNavigationSectionReadParams,
  ListAdminMovieSearchesResponse,
  DeleteUserParams,
  DeleteUserResponse,
  ListAdminHelpRequestsResponseItem,
  SetUserModerationBody,
  SetUserModerationParams,
  SetUserModerationResponse,
} from "@workspace/api-zod";
import { getAnalytics, type Range } from "../lib/analytics";
import { issueAdminToken, revokeAdminToken, requireAdmin } from "../lib/admin-auth";
import { randomUUID, timingSafeEqual } from "crypto";
import { normalizeMovieSearchText } from "../lib/movie-search-normalization";
import {
  disconnectWhatsAppConnection,
  getWhatsAppConnectionStatus,
  startWhatsAppConnection,
} from "../lib/whatsapp-session";

const ONLINE_WINDOW_MINUTES = 2;
const ADMIN_NAV_SECTIONS = ["users", "searches", "referrals", "subAdmins", "withdrawals", "helpRequests", "payments"] as const;

const router = Router();

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "bitbyte790@gmail.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "VituM.@26";

function safeStrEq(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

// Protect every /admin/* route except /login and /logout.
router.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.path === "/login" || req.path === "/logout") return next();
  return requireAdmin(req, res, next);
});

router.post("/login", async (req, res) => {
  const body = AdminLoginBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  const [username, password] = body.data.password.split("::");
  const isValid =
    !!username && !!password &&
    safeStrEq(username, ADMIN_USERNAME) &&
    safeStrEq(password, ADMIN_PASSWORD);

  if (!isValid) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const { token, expiresAt } = await issueAdminToken();
  return res.json({ success: true, token, expiresAt });
});

router.post("/logout", async (req, res) => {
  await revokeAdminToken(req.header("x-admin-token"));
  return res.json({ success: true });
});

router.get("/session", (_req, res) => {
  return res.sendStatus(204);
});

router.get("/whatsapp/status", async (_req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  res.json(await getWhatsAppConnectionStatus());
});

router.post("/whatsapp/connect", async (req, res): Promise<void> => {
  try {
    await startWhatsAppConnection();
    res.setHeader("Cache-Control", "no-store");
    res.json(await getWhatsAppConnectionStatus());
  } catch (err) {
    req.log.error({ err }, "Could not start WhatsApp pairing");
    res.status(503).json({ error: "WhatsApp pairing could not start. Check server configuration and try again." });
  }
});

router.post("/whatsapp/disconnect", async (req, res): Promise<void> => {
  try {
    await disconnectWhatsAppConnection();
    res.setHeader("Cache-Control", "no-store");
    res.json(await getWhatsAppConnectionStatus());
  } catch (err) {
    req.log.error({ err }, "Could not disconnect WhatsApp sender");
    res.status(503).json({ error: "WhatsApp could not be disconnected. Please try again." });
  }
});

router.get("/stats", async (_req, res) => {
  const onlineSince = new Date(Date.now() - ONLINE_WINDOW_MINUTES * 60 * 1000);
  const [totalMovies, totalUsers, subscribedUsers, freeMovies, featuredMovies, totalViews, topMovies, totalDownloads, onlineUsers, onlineAnonymousUsers] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(moviesTable),
    db.select({ count: sql<number>`count(*)` }).from(usersTable),
    db.select({ count: sql<number>`count(*)` }).from(usersTable).where(eq(usersTable.isSubscribed, true)),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(eq(moviesTable.isFree, true)),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(eq(moviesTable.isFeatured, true)),
    db.select({ sum: sql<number>`coalesce(sum(${moviesTable.viewCount}), 0)` }).from(moviesTable),
    db.select({ id: moviesTable.id, title: moviesTable.title, viewCount: moviesTable.viewCount })
      .from(moviesTable)
      .orderBy(sql`${moviesTable.viewCount} desc`)
      .limit(5),
    db.select({ count: sql<number>`count(*)` }).from(downloadsTable),
    db.select({ count: sql<number>`count(*)` }).from(usersTable).where(gte(usersTable.lastSeenAt, onlineSince)),
    db.select({ count: sql<number>`count(*)` }).from(anonymousPresenceTable).where(gte(anonymousPresenceTable.lastSeenAt, onlineSince)),
  ]);

  return res.json({
    totalMovies: Number(totalMovies[0]?.count ?? 0),
    totalUsers: Number(totalUsers[0]?.count ?? 0),
    subscribedUsers: Number(subscribedUsers[0]?.count ?? 0),
    freeMovies: Number(freeMovies[0]?.count ?? 0),
    featuredMovies: Number(featuredMovies[0]?.count ?? 0),
    totalViews: Number(totalViews[0]?.sum ?? 0),
    topMovies: topMovies.map((m) => ({ id: m.id, title: m.title, viewCount: Number(m.viewCount ?? 0) })),
    totalDownloads: Number(totalDownloads[0]?.count ?? 0),
    onlineUsers: Number(onlineUsers[0]?.count ?? 0),
    onlineAnonymousUsers: Number(onlineAnonymousUsers[0]?.count ?? 0),
  });
});

router.get("/navigation-counts", async (_req, res): Promise<void> => {
  await db.insert(adminNavigationReadStatesTable)
    .values(ADMIN_NAV_SECTIONS.map((section) => ({ section })))
    .onConflictDoNothing();
  const readRows = await db.select().from(adminNavigationReadStatesTable);
  const lastRead = new Map(readRows.map((row) => [row.section, row.lastReadAt]));
  const since = (key: typeof ADMIN_NAV_SECTIONS[number]) => lastRead.get(key) ?? new Date();
  const [users, searches, referrals, subAdmins, withdrawals, helpRequests, successfulPayments, failedPayments] = await Promise.all([
    db.select({ count: count() }).from(usersTable).where(gt(usersTable.createdAt, since("users"))),
    db.select({ count: count() }).from(movieSearchesTable).where(gt(movieSearchesTable.createdAt, since("searches"))),
    db.select({ count: count() }).from(usersTable).where(and(
      gt(usersTable.createdAt, since("referrals")),
      isNotNull(usersTable.referredBy),
    )),
    db.select({ count: count() }).from(subAdminsTable).where(gt(subAdminsTable.createdAt, since("subAdmins"))),
    db.select({ count: count() }).from(withdrawalsTable).where(gt(withdrawalsTable.requestedAt, since("withdrawals"))),
    db.select({ count: count() }).from(helpRequestsTable).where(gt(helpRequestsTable.createdAt, since("helpRequests"))),
    db.select({ count: count() }).from(paymentRequestsTable).where(and(
      gt(paymentRequestsTable.updatedAt, since("payments")),
      inArray(paymentRequestsTable.status, ["paid", "approved"]),
    )),
    db.select({ count: count() }).from(paymentRequestsTable).where(and(
      gt(paymentRequestsTable.updatedAt, since("payments")),
      inArray(paymentRequestsTable.status, ["failed", "cancelled", "expired"]),
    )),
  ]);
  res.json(GetAdminNavigationCountsResponse.parse({
    users: Number(users[0]?.count ?? 0),
    searches: Number(searches[0]?.count ?? 0),
    referrals: Number(referrals[0]?.count ?? 0),
    subAdmins: Number(subAdmins[0]?.count ?? 0),
    withdrawals: Number(withdrawals[0]?.count ?? 0),
    helpRequests: Number(helpRequests[0]?.count ?? 0),
    payments: {
      successful: Number(successfulPayments[0]?.count ?? 0),
      failed: Number(failedPayments[0]?.count ?? 0),
    },
  }));
});

router.post("/navigation-reads/:section", async (req, res): Promise<void> => {
  const params = MarkAdminNavigationSectionReadParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid section" });
    return;
  }
  await db.insert(adminNavigationReadStatesTable)
    .values({ section: params.data.section, lastReadAt: new Date() })
    .onConflictDoUpdate({
      target: adminNavigationReadStatesTable.section,
      set: { lastReadAt: new Date() },
    });
  res.sendStatus(204);
});

router.get("/searches", async (_req, res): Promise<void> => {
  type SearchUser = {
    userId: number | null;
    name: string;
    email: string | null;
    searchCount: number;
    lastSearchedAt: string;
  };
  type SearchGroup = {
    query: string;
    normalizedQuery: string;
    searchCount: number;
    lastSearchedAt: string;
    users: Map<string, SearchUser>;
  };
  const groups = new Map<string, SearchGroup>();
  const [aggregates, userAggregates, publishedMovies] = await Promise.all([
    db.select({
      query: max(movieSearchesTable.query),
      normalizedQuery: movieSearchesTable.normalizedQuery,
      searchCount: count(),
      lastSearchedAt: max(movieSearchesTable.createdAt),
    }).from(movieSearchesTable).groupBy(movieSearchesTable.normalizedQuery),
    db.select({
      normalizedQuery: movieSearchesTable.normalizedQuery,
      userId: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
      searchCount: count(),
      lastSearchedAt: max(movieSearchesTable.createdAt),
    }).from(movieSearchesTable)
      .leftJoin(usersTable, eq(movieSearchesTable.userId, usersTable.id))
      .groupBy(
        movieSearchesTable.normalizedQuery,
        usersTable.id,
        usersTable.name,
        usersTable.email,
      ),
    db.select({
      title: moviesTable.title,
      actors: moviesTable.actors,
      vj: moviesTable.vj,
      description: moviesTable.description,
      year: moviesTable.year,
    }).from(moviesTable)
      .where(eq(moviesTable.isPublished, true))
      .orderBy(moviesTable.title),
  ]);

  for (const row of aggregates) {
    groups.set(row.normalizedQuery, {
      query: row.query ?? row.normalizedQuery,
      normalizedQuery: row.normalizedQuery,
      searchCount: Number(row.searchCount),
      lastSearchedAt: row.lastSearchedAt?.toISOString() ?? new Date(0).toISOString(),
      users: new Map(),
    });
  }
  for (const row of userAggregates) {
    const group = groups.get(row.normalizedQuery);
    if (!group) continue;
    const user: SearchUser = {
      userId: row.userId,
      name: row.name ?? "Anonymous visitor",
      email: row.email ?? null,
      searchCount: Number(row.searchCount),
      lastSearchedAt: row.lastSearchedAt?.toISOString() ?? new Date(0).toISOString(),
    };
    group.users.set(row.userId === null ? "anonymous" : String(row.userId), user);
  }

  const searchableMovies = publishedMovies.map((movie) => ({
    title: movie.title,
    fields: [
      movie.title,
      movie.actors ?? "",
      movie.vj ?? "",
      movie.description,
      String(movie.year),
    ].map(normalizeMovieSearchText),
  }));
  const matchedMovieTitles = new Map<string, string>();
  for (const group of groups.values()) {
    const match = searchableMovies.find((movie) =>
      movie.fields.some((field) => field.includes(group.normalizedQuery)),
    );
    if (match) matchedMovieTitles.set(group.normalizedQuery, match.title);
  }

  const toResponse = (group: SearchGroup) => ({
    query: group.query,
    isFound: matchedMovieTitles.has(group.normalizedQuery),
    matchedMovieTitle: matchedMovieTitles.get(group.normalizedQuery) ?? null,
    searchCount: group.searchCount,
    lastSearchedAt: group.lastSearchedAt,
    users: Array.from(group.users.values()).sort((a, b) => b.searchCount - a.searchCount),
  });
  const sorted = Array.from(groups.values()).sort((a, b) =>
    b.searchCount - a.searchCount
    || new Date(b.lastSearchedAt).getTime() - new Date(a.lastSearchedAt).getTime(),
  );

  res.json(ListAdminMovieSearchesResponse.parse({
    found: sorted.filter((group) => matchedMovieTitles.has(group.normalizedQuery)).map(toResponse),
    missing: sorted.filter((group) => !matchedMovieTitles.has(group.normalizedQuery)).map(toResponse),
  }));
});

router.get("/help-requests", async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(helpRequestsTable)
    .orderBy(desc(helpRequestsTable.createdAt), desc(helpRequestsTable.id))
    .limit(500);

  res.json(rows.map((request) => ListAdminHelpRequestsResponseItem.parse({
    ...request,
    userId: request.userId ?? null,
    requesterEmail: request.requesterEmail ?? null,
    createdAt: request.createdAt.toISOString(),
  })));
});

router.get("/online", async (_req, res) => {
  const since = new Date(Date.now() - ONLINE_WINDOW_MINUTES * 60 * 1000);
  const [row] = await db.select({ count: sql<number>`count(*)` }).from(usersTable).where(gte(usersTable.lastSeenAt, since));
  return res.json({ online: Number(row?.count ?? 0), windowMinutes: ONLINE_WINDOW_MINUTES });
});

router.get("/movies/downloads", async (_req, res) => {
  // Left-join movies → downloads so movies with zero downloads still appear
  const rows = await db
    .select({
      movieId: moviesTable.id,
      title: moviesTable.title,
      downloads: sql<number>`count(${downloadsTable.id})`,
    })
    .from(moviesTable)
    .leftJoin(downloadsTable, eq(downloadsTable.movieId, moviesTable.id))
    .groupBy(moviesTable.id, moviesTable.title)
    .orderBy(sql`count(${downloadsTable.id}) desc`);

  return res.json(rows.map((r) => ({ movieId: r.movieId, title: r.title, downloads: Number(r.downloads ?? 0) })));
});

router.get("/analytics", async (req, res) => {
  const range = (req.query.range as Range | undefined) ?? "week";
  if (!["day", "week", "month", "year"].includes(range)) {
    return res.status(400).json({ error: "range must be day|week|month|year" });
  }
  const data = await getAnalytics(range);
  return res.json(data);
});

router.get("/users", async (_req, res) => {
  const users = await db.select().from(usersTable).orderBy(usersTable.createdAt);
  return res.json(users.map(formatAdminUser));
});

function clerkErrorStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  if ("status" in error && typeof error.status === "number") return error.status;
  if ("statusCode" in error && typeof error.statusCode === "number") return error.statusCode;
  return undefined;
}

router.delete("/users/:id", async (req, res): Promise<void> => {
  const params = DeleteUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid user id" });
    return;
  }

  const userId = params.data.id;
  const [target] = await db
    .select({
      id: usersTable.id,
      clerkUserId: usersTable.clerkUserId,
      referralCode: usersTable.referralCode,
    })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  if (!target) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  if (target.clerkUserId) {
    try {
      await clerkClient.users.deleteUser(target.clerkUserId);
    } catch (error) {
      // A previous attempt may have removed the Clerk identity before local
      // cleanup failed. Treat that state as safe to finish idempotently.
      if (clerkErrorStatus(error) !== 404) {
        req.log.error({ err: error, userId }, "Could not delete linked Clerk account");
        res.status(502).json({
          error: "Could not remove the user's sign-in account. Their Vitu profile was left unchanged.",
        });
        return;
      }
    }
  }

  const anonymousClerkId = target.clerkUserId ? `deleted_${randomUUID()}` : null;
  try {
    await db.transaction(async (tx) => {
      if (target.referralCode) {
        await tx
          .update(usersTable)
          .set({ referredBy: null })
          .where(eq(usersTable.referredBy, target.referralCode));
      }

      if (target.clerkUserId && anonymousClerkId) {
        await tx.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.clerkUserId, target.clerkUserId));
        await tx.delete(twoFactorCodesTable).where(eq(twoFactorCodesTable.clerkUserId, target.clerkUserId));
        await tx.delete(likesTable).where(eq(likesTable.clerkUserId, target.clerkUserId));
        await tx
          .update(commentsTable)
          .set({
            clerkUserId: anonymousClerkId,
            userName: "Deleted user",
            userAvatar: null,
            body: "This comment was removed.",
          })
          .where(eq(commentsTable.clerkUserId, target.clerkUserId));
        await tx
          .update(paymentRequestsTable)
          .set({
            clerkUserId: anonymousClerkId,
            userEmail: "",
            userName: "Deleted user",
            updatedAt: new Date(),
          })
          .where(eq(paymentRequestsTable.clerkUserId, target.clerkUserId));
        await tx
          .update(movieWatchSessionsTable)
          .set({ viewerClerkId: anonymousClerkId })
          .where(eq(movieWatchSessionsTable.viewerClerkId, target.clerkUserId));
      }

      await tx
        .update(helpRequestsTable)
        .set({ userId: null, requesterName: "Deleted user", requesterEmail: null })
        .where(eq(helpRequestsTable.userId, userId));

      const signinIdentityFilter = target.clerkUserId
        ? or(
            eq(signinEventsTable.userId, userId),
            eq(signinEventsTable.clerkUserId, target.clerkUserId),
          )
        : eq(signinEventsTable.userId, userId);
      await tx
        .update(signinEventsTable)
        .set({ userId: null, clerkUserId: null })
        .where(signinIdentityFilter);

      const downloadIdentityFilter = target.clerkUserId
        ? or(
            eq(downloadsTable.userId, userId),
            eq(downloadsTable.clerkUserId, target.clerkUserId),
          )
        : eq(downloadsTable.userId, userId);
      await tx
        .update(downloadsTable)
        .set({ userId: null, clerkUserId: null })
        .where(downloadIdentityFilter);

      // Device sessions are removed by the users table's ON DELETE CASCADE.
      await tx.delete(usersTable).where(eq(usersTable.id, userId));
    });
  } catch (error) {
    req.log.error({ err: error, userId }, "Could not finish deleting Vitu user data");
    res.status(500).json({
      error: target.clerkUserId
        ? "The sign-in was deleted, but profile cleanup failed. Retry deleting this user to finish."
        : "Could not delete this user profile. Please try again.",
    });
    return;
  }

  res.json(DeleteUserResponse.parse({
    success: true,
    message: "User deleted",
  }));
});

router.put("/users/:id/moderation", async (req, res) => {
  const params = SetUserModerationParams.safeParse(req.params);
  if (!params.success) return res.status(400).json({ error: "Invalid user id" });

  const body = SetUserModerationBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid moderation update" });

  const status = body.data.status;
  const reason = body.data.reason?.trim() ?? "";
  if (status !== "active" && !reason) {
    return res.status(400).json({ error: "A reason is required for warnings, suspensions, and bans" });
  }

  const [target] = await db
    .select({ clerkUserId: usersTable.clerkUserId })
    .from(usersTable)
    .where(eq(usersTable.id, params.data.id))
    .limit(1);
  if (!target) return res.status(404).json({ error: "User not found" });
  if (!target.clerkUserId) {
    return res.status(400).json({ error: "This record is not linked to a Vitu sign-in account, so moderation cannot be enforced" });
  }

  const [user] = await db
    .update(usersTable)
    .set(status === "active"
      ? {
          moderationStatus: "active",
          moderationReason: null,
          moderationUpdatedAt: null,
        }
      : {
          moderationStatus: status,
          moderationReason: reason.slice(0, 500),
          moderationUpdatedAt: new Date(),
        })
    .where(eq(usersTable.id, params.data.id))
    .returning();

  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json(SetUserModerationResponse.parse(formatAdminUser(user)));
});

function formatAdminUser(user: typeof usersTable.$inferSelect) {
  return {
    id: user.id,
    phone: user.phone ?? null,
    name: user.name,
    email: user.email ?? null,
    avatarUrl: user.avatarUrl ?? null,
    isSubscribed: user.isSubscribed,
    subscriptionPlan: user.subscriptionPlan ?? null,
    subscriptionExpiresAt: user.subscriptionExpiresAt ? user.subscriptionExpiresAt.toISOString() : null,
    moderationStatus: user.moderationStatus,
    moderationReason: user.moderationReason ?? null,
    moderationUpdatedAt: user.moderationUpdatedAt ? user.moderationUpdatedAt.toISOString() : null,
    canEnforceModeration: Boolean(user.clerkUserId),
    createdAt: user.createdAt.toISOString(),
    lastSeenAt: user.lastSeenAt ? user.lastSeenAt.toISOString() : null,
  };
}

router.get("/referrals", async (_req, res) => {
  // Top referrers (by count) plus aggregate totals
  const refRows = await db
    .select({ referredBy: usersTable.referredBy, count: sql<number>`count(*)` })
    .from(usersTable)
    .where(sql`${usersTable.referredBy} is not null`)
    .groupBy(usersTable.referredBy);

  const totalReferrals = refRows.reduce((s, r) => s + Number(r.count ?? 0), 0);
  const codeToCount: Record<string, number> = {};
  for (const r of refRows) {
    if (r.referredBy) codeToCount[r.referredBy] = Number(r.count ?? 0);
  }

  const referrerCodes = Object.keys(codeToCount);
  let referrers: any[] = [];
  if (referrerCodes.length > 0) {
    referrers = await db
      .select()
      .from(usersTable)
      .where(sql`${usersTable.referralCode} in (${sql.join(referrerCodes.map((c) => sql`${c}`), sql`, `)})`);
  }

  const leaderboard = referrers
    .map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email ?? null,
      phone: u.phone ?? null,
      referralCode: u.referralCode,
      referralCount: codeToCount[u.referralCode!] ?? 0,
      rewardGranted: u.referralRewardGranted,
    }))
    .sort((a, b) => b.referralCount - a.referralCount);

  const [{ count: rewardedCount }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(usersTable)
    .where(eq(usersTable.referralRewardGranted, true));

  return res.json({
    totalReferrals,
    totalReferrers: leaderboard.length,
    rewardedReferrers: Number(rewardedCount ?? 0),
    threshold: 10,
    rewardPlan: "3days",
    welcomePlan: "4hours",
    leaderboard,
  });
});

router.get("/users/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user) return res.status(404).json({ error: "User not found" });

  return res.json(formatAdminUser(user));
});

export default router;
