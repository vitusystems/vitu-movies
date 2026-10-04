import { Router } from "express";
import { db } from "@workspace/db";
import {
  commentsTable,
  downloadsTable,
  likesTable,
  mediaTranscodeJobsTable,
  movieWatchSessionsTable,
  moviesTable,
  paymentRequestsTable,
  pushSubscriptionsTable,
  signinEventsTable,
  twoFactorCodesTable,
  usersTable,
} from "@workspace/db";
import { desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { clerkClient } from "@clerk/express";
import {
  AdminLoginBody,
  DeleteUserParams,
  DeleteUserResponse,
  SetUserModerationBody,
  SetUserModerationParams,
  SetUserModerationResponse,
} from "@workspace/api-zod";
import { getAnalytics, type Range } from "../lib/analytics";
import { issueAdminToken, revokeAdminToken, requireAdmin } from "../lib/admin-auth";
import { randomUUID, timingSafeEqual } from "crypto";
import {
  deleteFailedTranscode,
  retryFailedTranscode,
  TranscodeJobNotFoundError,
  TranscodeJobStateError,
} from "../lib/media-transcode";

const ONLINE_WINDOW_MINUTES = 2;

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

router.get("/stats", async (_req, res) => {
  const onlineSince = new Date(Date.now() - ONLINE_WINDOW_MINUTES * 60 * 1000);
  const [totalMovies, totalUsers, subscribedUsers, freeMovies, featuredMovies, totalViews, topMovies, totalDownloads, onlineUsers] = await Promise.all([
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
  });
});

router.get("/online", async (_req, res) => {
  const since = new Date(Date.now() - ONLINE_WINDOW_MINUTES * 60 * 1000);
  const [row] = await db.select({ count: sql<number>`count(*)` }).from(usersTable).where(gte(usersTable.lastSeenAt, since));
  return res.json({ online: Number(row?.count ?? 0), windowMinutes: ONLINE_WINDOW_MINUTES });
});

router.get("/transcodes", async (_req, res) => {
  const jobs = await db
    .select({
      sourceId: mediaTranscodeJobsTable.sourceId,
      sourceKey: mediaTranscodeJobsTable.sourceKey,
      status: mediaTranscodeJobsTable.status,
      progress: mediaTranscodeJobsTable.progress,
      stage: mediaTranscodeJobsTable.stage,
      error: mediaTranscodeJobsTable.error,
      updatedAt: mediaTranscodeJobsTable.updatedAt,
    })
    .from(mediaTranscodeJobsTable)
    .where(inArray(mediaTranscodeJobsTable.status, ["pending", "processing", "failed"]))
    .orderBy(desc(mediaTranscodeJobsTable.updatedAt))
    .limit(100);
  return res.json(jobs);
});

router.post("/transcodes/:sourceId/retry", async (req, res) => {
  const sourceId = typeof req.params.sourceId === "string" ? req.params.sourceId : "";
  try {
    const job = await retryFailedTranscode(sourceId);
    return res.status(202).json({
      sourceId: job.sourceId,
      status: job.status,
      progress: job.progress,
      stage: job.stage,
      playbackUrl: job.playbackUrl,
      error: job.error,
    });
  } catch (error) {
    if (error instanceof TranscodeJobNotFoundError) return res.status(404).json({ error: "Transcode job not found" });
    if (error instanceof TranscodeJobStateError) return res.status(409).json({ error: error.message });
    req.log.error({ err: error, sourceId }, "Failed to retry transcode job");
    return res.status(503).json({ error: "Unable to retry video processing" });
  }
});

router.delete("/transcodes/:sourceId", async (req, res) => {
  const sourceId = typeof req.params.sourceId === "string" ? req.params.sourceId : "";
  const deleted = await deleteFailedTranscode(sourceId);
  if (!deleted) return res.status(404).json({ error: "Failed transcode job not found" });
  return res.json({ success: true, message: "Failed job removed. The uploaded source video was kept." });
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
