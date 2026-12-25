import { Router } from "express";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { usersTable, signinEventsTable, siteVisitEventsTable, deviceSessionsTable, downloadsTable, moviesTable, anonymousPresenceTable, developerApiAccessTable } from "@workspace/db";
import { and, desc, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { CreateUserBody, GetMyDownloadHistoryResponse, GetUserSubscriptionParams, GrantUserSubscriptionParams, GrantUserSubscriptionBody, HeartbeatAnonymousPresenceBody } from "@workspace/api-zod";
import { requireAdmin } from "../lib/admin-auth";
import { touchDeviceSession } from "../lib/device-sessions";
import { syncMissingClerkUserEmail } from "../lib/clerk-user-email";
import { deviceLimitForUser, downloadLimitForUser, getPlanDurationDays, normalizePlanDuration, isSubscriptionActive, subscriptionPeriodStartedAt } from "../lib/subscription-entitlements";
import { sendPushToUser } from "../lib/push-helpers";

const router = Router();
let lastAnonymousPresenceCleanupAt = 0;

const REFERRAL_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function generateReferralCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += REFERRAL_ALPHABET[Math.floor(Math.random() * REFERRAL_ALPHABET.length)];
  }
  return code;
}

async function generateUniqueReferralCode(): Promise<string> {
  // 32^8 = ~1.1 trillion possibilities; collisions extremely rare. Retry to be safe.
  for (let attempt = 0; attempt < 16; attempt++) {
    const code = generateReferralCode();
    const existing = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.referralCode, code))
      .limit(1);
    if (!existing[0]) return code;
  }
  // Last resort — return a fresh 8-char code; the unique constraint will reject duplicates
  // and the caller's request will surface the rare error rather than emit a non-spec code.
  return generateReferralCode();
}

function extendSubscription(currentExpiry: Date | null, currentPlan: string | null, addPlan: string) {
  if (normalizePlanDuration(currentPlan) === "lifetime") return { plan: "lifetime", expiresAt: null as Date | null };
  const plan = normalizePlanDuration(addPlan) ?? addPlan;
  const days = getPlanDurationDays(addPlan) ?? 0;
  const ms = days * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const baseTime = currentExpiry && currentExpiry.getTime() > now ? currentExpiry.getTime() : now;
  return { plan, expiresAt: new Date(baseTime + ms) };
}

const REFERRAL_REWARD_THRESHOLD = 10;
const REFERRAL_REWARD_PLAN = "3days";
const REFERRAL_WELCOME_PLAN = "4hours";

router.post("/", async (req, res) => {
  const body = CreateUserBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  const { phone, name } = body.data;

  const auth = getAuth(req);
  const clerkUserId = auth?.userId ?? undefined;

  if (clerkUserId) {
    const existing = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, clerkUserId)).limit(1);
    if (existing[0]) {
      const updated = await db.update(usersTable).set({ phone, name }).where(eq(usersTable.clerkUserId, clerkUserId)).returning();
      const synced = await syncMissingClerkUserEmail(updated[0]);
      return res.json(formatUser(synced));
    }
    const [user] = await db.insert(usersTable).values({ clerkUserId, phone, name }).returning();
    const synced = await syncMissingClerkUserEmail(user);
    return res.json(formatUser(synced));
  }

  if (phone) {
    const existing = await db.select().from(usersTable).where(eq(usersTable.phone, phone)).limit(1);
    if (existing[0]) return res.json(formatUser(existing[0]));
  }

  const [user] = await db.insert(usersTable).values({ phone, name }).returning();
  return res.json(formatUser(user));
});

router.get("/me", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) {
    req.log.warn(
      {
        bearerHeaderPresent: /^Bearer\s+/i.test(req.get("authorization") ?? ""),
        clerkUserIdResolved: Boolean(auth?.userId),
      },
      "Clerk auth failed for GET /users/me",
    );
    return res.status(401).json({ error: "Unauthorized" });
  }

  const refCodeRaw = typeof req.query.ref === "string" ? req.query.ref.toUpperCase().trim() : null;

  let [user] = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, auth.userId)).limit(1);
  let isNewUser = false;

  if (!user) {
    isNewUser = true;
    const newCode = await generateUniqueReferralCode();
    const [created] = await db.insert(usersTable).values({
      clerkUserId: auth.userId,
      name: "Vitu User",
      referralCode: newCode,
      requiresAndroidAppInstall: true,
    }).onConflictDoNothing({ target: usersTable.clerkUserId }).returning();
    if (created) {
      user = created;
    } else {
      const [resolved] = await db.select().from(usersTable)
        .where(eq(usersTable.clerkUserId, auth.userId))
        .limit(1);
      if (!resolved) throw new Error("Could not create or load the authenticated user.");
      user = resolved;
    }
  } else if (!user.referralCode) {
    const newCode = await generateUniqueReferralCode();
    const [updated] = await db.update(usersTable)
      .set({ referralCode: newCode })
      .where(eq(usersTable.id, user.id))
      .returning();
    user = updated;
  }

  user = await syncMissingClerkUserEmail(user);

  if (user.moderationStatus === "suspended" || user.moderationStatus === "banned") {
    return res.json(formatUser(user));
  }

  // Apply referral if a code was provided and the user isn't already attributed.
  // We allow attribution for users created within the last 10 minutes to handle
  // a race with other /users/me callers (e.g. useSubscription) that may create
  // the row before UserSyncOnSignIn delivers the ref. After 10 minutes a
  // long-time user can no longer attach themselves to a referrer.
  const REF_GRACE_MS = 10 * 60 * 1000;
  const createdRecently =
    !!user.createdAt && Date.now() - new Date(user.createdAt).getTime() < REF_GRACE_MS;
  if (
    refCodeRaw &&
    refCodeRaw !== user.referralCode &&
    !user.referredBy &&
    (isNewUser || createdRecently)
  ) {
    const [referrer] = await db.select().from(usersTable).where(eq(usersTable.referralCode, refCodeRaw)).limit(1);
    if (referrer && referrer.id !== user.id) {
      // Grant 4-hour welcome to new user
      const welcome = extendSubscription(user.subscriptionExpiresAt, user.subscriptionPlan, REFERRAL_WELCOME_PLAN);
      const now = new Date();
      const [updatedNew] = await db.update(usersTable).set({
        referredBy: refCodeRaw,
        isSubscribed: true,
        subscriptionPlan: welcome.plan,
        subscriptionSource: "referral",
        subscriptionStartedAt: isSubscriptionActive(user, now) ? user.subscriptionStartedAt ?? now : now,
        subscriptionExpiresAt: welcome.expiresAt,
        subscriptionExpiryNotifiedFor: null,
      }).where(eq(usersTable.id, user.id)).returning();
      user = updatedNew;
      if (user.clerkUserId) void sendPushToUser(user.clerkUserId, {
        title: "Free Vitu pass granted",
        body: "Your referral welcome pass is ready. Enjoy watching on Vitu.",
        url: "/profile",
        tag: `free-pass-${user.id}`,
      }).catch((err) => req.log.warn({ err, userId: user.id }, "Failed to send free-pass notification"));

      // Check if referrer now hits threshold and hasn't been rewarded yet
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)` })
        .from(usersTable)
        .where(eq(usersTable.referredBy, refCodeRaw));
      const referralCount = Number(count);

      if (referralCount >= REFERRAL_REWARD_THRESHOLD && !referrer.referralRewardGranted) {
        // Re-read referrer with a conditional update to avoid double-granting under concurrency
        const [latestReferrer] = await db
          .select()
          .from(usersTable)
          .where(eq(usersTable.id, referrer.id))
          .limit(1);
        if (latestReferrer && !latestReferrer.referralRewardGranted) {
          const reward = extendSubscription(latestReferrer.subscriptionExpiresAt, latestReferrer.subscriptionPlan, REFERRAL_REWARD_PLAN);
          const now = new Date();
          const [rewardedReferrer] = await db.update(usersTable).set({
            isSubscribed: true,
            subscriptionPlan: reward.plan,
            subscriptionSource: "referral",
            subscriptionStartedAt: isSubscriptionActive(latestReferrer, now)
              ? latestReferrer.subscriptionStartedAt ?? now
              : now,
            subscriptionExpiresAt: reward.expiresAt,
            subscriptionExpiryNotifiedFor: null,
            referralRewardGranted: true,
          }).where(sql`${usersTable.id} = ${latestReferrer.id} AND ${usersTable.referralRewardGranted} = false`)
            .returning({ id: usersTable.id });
          if (rewardedReferrer && latestReferrer.clerkUserId) void sendPushToUser(latestReferrer.clerkUserId, {
            title: "Referral reward granted",
            body: "Your referral reward pass is active now. Enjoy watching on Vitu.",
            url: "/profile",
            tag: `referral-reward-${latestReferrer.id}`,
          }).catch((err) => req.log.warn({ err, userId: latestReferrer.id }, "Failed to send referral reward notification"));
        }
      }
    }
  }

  return res.json(formatUser(user));
});

router.post("/me/app-install/verify", async (req, res): Promise<void> => {
  const auth = getAuth(req);
  if (!auth?.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const [user] = await db
    .update(usersTable)
    .set({ requiresAndroidAppInstall: false })
    .where(eq(usersTable.clerkUserId, auth.userId))
    .returning();

  if (!user) {
    res.status(404).json({ error: "User account not found" });
    return;
  }

  res.json(formatUser(user));
});

router.get("/me/download-history", async (req, res): Promise<void> => {
  const auth = getAuth(req);
  if (!auth?.userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const [user] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.clerkUserId, auth.userId))
    .limit(1);

  if (!user) {
    res.json(GetMyDownloadHistoryResponse.parse({ items: [] }));
    return;
  }

  const rows = await db
    .select({
      id: downloadsTable.id,
      movieId: downloadsTable.movieId,
      title: moviesTable.title,
      posterUrl: moviesTable.imageUrl,
      downloadedAt: downloadsTable.createdAt,
    })
    .from(downloadsTable)
    .leftJoin(moviesTable, eq(downloadsTable.movieId, moviesTable.id))
    .where(and(
      eq(downloadsTable.userId, user.id),
      or(eq(downloadsTable.clerkUserId, auth.userId), isNull(downloadsTable.clerkUserId)),
    ))
    .orderBy(desc(downloadsTable.createdAt))
    .limit(100);

  res.json(GetMyDownloadHistoryResponse.parse({
    items: rows.map((row) => ({
      ...row,
      title: row.title ?? "Movie no longer available",
      posterUrl: row.posterUrl,
      downloadedAt: row.downloadedAt.toISOString(),
      movieAvailable: row.title !== null,
    })),
  }));
});

router.get("/me/referral", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });

  let [user] = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, auth.userId)).limit(1);
  if (!user) return res.status(404).json({ error: "User not found" });

  if (!user.referralCode) {
    const newCode = await generateUniqueReferralCode();
    const [updated] = await db.update(usersTable)
      .set({ referralCode: newCode })
      .where(eq(usersTable.id, user.id))
      .returning();
    user = updated;
  }

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(usersTable)
    .where(eq(usersTable.referredBy, user.referralCode!));

  const total = Number(count);
  return res.json({
    code: user.referralCode,
    referralCount: total,
    threshold: REFERRAL_REWARD_THRESHOLD,
    rewardPlan: REFERRAL_REWARD_PLAN,
    welcomePlan: REFERRAL_WELCOME_PLAN,
    rewardGranted: user.referralRewardGranted,
    remaining: Math.max(0, REFERRAL_REWARD_THRESHOLD - total),
  });
});

router.put("/me", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });

  const { name, phone, avatarUrl, email } = req.body;
  const updates: Record<string, unknown> = {};
  if (name !== undefined) updates.name = name;
  if (phone !== undefined) updates.phone = phone;
  if (avatarUrl !== undefined) updates.avatarUrl = avatarUrl;
  if (email !== undefined) updates.email = email;

  const [user] = await db.update(usersTable).set(updates).where(eq(usersTable.clerkUserId, auth.userId)).returning();
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json(formatUser(user));
});

router.post("/heartbeat", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });

  await db
    .update(usersTable)
    .set({ lastSeenAt: new Date() })
    .where(eq(usersTable.clerkUserId, auth.userId));

  return res.json({ success: true, message: "ok" });
});

router.post("/anonymous-heartbeat", async (req, res) => {
  const parsed = HeartbeatAnonymousPresenceBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });

  const { visitorId } = parsed.data;
  const auth = getAuth(req);
  if (auth?.userId) {
    await db.delete(anonymousPresenceTable).where(eq(anonymousPresenceTable.visitorId, visitorId));
  } else {
    const now = new Date();
    await db.insert(anonymousPresenceTable).values({ visitorId, lastSeenAt: now }).onConflictDoUpdate({
      target: anonymousPresenceTable.visitorId,
      set: { lastSeenAt: now },
    });
    if (now.getTime() - lastAnonymousPresenceCleanupAt > 60 * 60 * 1000) {
      lastAnonymousPresenceCleanupAt = now.getTime();
      await db.delete(anonymousPresenceTable).where(lt(
        anonymousPresenceTable.lastSeenAt,
        new Date(now.getTime() - 24 * 60 * 60 * 1000),
      ));
    }
  }
  return res.json({ success: true, message: "ok" });
});

router.post("/signin-event", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });

  const [user] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.clerkUserId, auth.userId))
    .limit(1);

  await db.insert(signinEventsTable).values({
    userId: user?.id ?? null,
    clerkUserId: auth.userId,
  });

  return res.json({ success: true, message: "ok" });
});

router.post("/site-visit", async (_req, res) => {
  await db.insert(siteVisitEventsTable).values({});
  return res.json({ success: true, message: "ok" });
});

router.get("/me/devices", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId || !auth.sessionId) return res.status(401).json({ error: "Unauthorized" });

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.clerkUserId, auth.userId))
    .limit(1);
  if (!user) return res.status(404).json({ error: "User not found" });

  const maxDevices = deviceLimitForUser(user);
  const currentState = await touchDeviceSession(
    user.id,
    auth.sessionId,
    req.get("user-agent") ?? null,
    maxDevices,
  );
  const rows = await db
    .select({
      sessionId: deviceSessionsTable.clerkSessionId,
      userAgent: deviceSessionsTable.userAgent,
      state: deviceSessionsTable.state,
      createdAt: deviceSessionsTable.createdAt,
      lastSeenAt: deviceSessionsTable.lastSeenAt,
    })
    .from(deviceSessionsTable)
    .where(eq(deviceSessionsTable.userId, user.id))
    .orderBy(desc(deviceSessionsTable.lastSeenAt));
  const devices = rows
    .filter((row) => row.state !== "revoked" || row.sessionId === auth.sessionId)
    .map((row) => ({
      ...row,
      isCurrent: row.sessionId === auth.sessionId,
      createdAt: row.createdAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
    }));

  return res.json({
    devices,
    maxDevices,
    activeCount: rows.filter((row) => row.state === "active").length,
    currentState,
  });
});

router.post("/me/devices/current/logout", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId || !auth.sessionId) return res.status(401).json({ error: "Unauthorized" });

  const [user] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.clerkUserId, auth.userId))
    .limit(1);
  if (!user) return res.json({ success: true });

  await db
    .update(deviceSessionsTable)
    .set({ state: "revoked", revokedAt: new Date() })
    .where(and(
      eq(deviceSessionsTable.userId, user.id),
      eq(deviceSessionsTable.clerkSessionId, auth.sessionId),
    ));
  return res.json({ success: true });
});

router.post("/me/devices/current/activate", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId || !auth.sessionId) return res.status(401).json({ error: "Unauthorized" });

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.clerkUserId, auth.userId))
    .limit(1);
  if (!user) return res.status(404).json({ error: "User not found" });

  const maxDevices = deviceLimitForUser(user);
  const state = await touchDeviceSession(
    user.id,
    auth.sessionId,
    req.get("user-agent") ?? null,
    maxDevices,
  );
  const [count] = await db
    .select({ count: sql<number>`count(*)` })
    .from(deviceSessionsTable)
    .where(and(eq(deviceSessionsTable.userId, user.id), eq(deviceSessionsTable.state, "active")));
  const activeCount = Number(count?.count ?? 0);

  if (state === "revoked") {
    return res.status(403).json({ error: "This device has been removed from your account.", code: "DEVICE_SESSION_REVOKED" });
  }
  if (state === "blocked") {
    return res.status(409).json({
      error: "Your plan's device limit has been reached. Remove another device first.",
      code: "DEVICE_LIMIT_REACHED",
      maxDevices,
      activeCount,
    });
  }
  return res.json({ success: true, maxDevices, activeCount });
});

router.delete("/me/devices/:sessionId", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId || !auth.sessionId) return res.status(401).json({ error: "Unauthorized" });
  if (req.params.sessionId === auth.sessionId) {
    return res.status(400).json({ error: "Sign out on this device instead of removing it." });
  }

  const [user] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.clerkUserId, auth.userId))
    .limit(1);
  if (!user) return res.status(404).json({ error: "User not found" });

  const [revoked] = await db
    .update(deviceSessionsTable)
    .set({ state: "revoked", revokedAt: new Date() })
    .where(and(
      eq(deviceSessionsTable.userId, user.id),
      eq(deviceSessionsTable.clerkSessionId, req.params.sessionId),
    ))
    .returning({ sessionId: deviceSessionsTable.clerkSessionId });
  if (!revoked) return res.status(404).json({ error: "Device not found" });
  return res.json({ success: true });
});

router.get("/:id/subscription", async (req, res) => {
  const params = GetUserSubscriptionParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Authentication required" });

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, params.data.id)).limit(1);
  if (!user) return res.status(404).json({ error: "User not found" });
  if (user.clerkUserId !== auth.userId) return res.status(403).json({ error: "You can only view your own subscription." });

  const normalizedPlan = normalizePlanDuration(user.subscriptionPlan);
  const isLifetime = normalizedPlan === "lifetime";
  const isSubscribed = isSubscriptionActive(user);
  const downloadLimit = downloadLimitForUser(user);
  const periodStartedAt = subscriptionPeriodStartedAt(user);
  const [usage] = await db.select({
    count: sql<number>`count(distinct ${downloadsTable.movieId})`,
  }).from(downloadsTable).where(and(
    eq(downloadsTable.userId, user.id),
    gte(downloadsTable.createdAt, periodStartedAt),
  ));
  const downloadsUsed = Number(usage?.count ?? 0);
  const downloadsRemaining = downloadLimit === null ? null : Math.max(0, downloadLimit - downloadsUsed);

  return res.json({
    isSubscribed,
    plan: normalizedPlan ?? user.subscriptionPlan ?? null,
    expiresAt: user.subscriptionExpiresAt ? user.subscriptionExpiresAt.toISOString() : null,
    isLifetime,
    downloadLimit,
    downloadsUsed,
    downloadsRemaining,
  });
});

router.post("/:id/grant-subscription", requireAdmin, async (req, res) => {
  const params = GrantUserSubscriptionParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  const body = GrantUserSubscriptionBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  const planDuration = normalizePlanDuration(body.data.planDuration);
  const planDays = getPlanDurationDays(body.data.planDuration);
  if (!planDuration || planDays === undefined) return res.status(400).json({ error: "Invalid plan duration" });
  const isLifetime = planDuration === "lifetime";
  const [existingUser] = await db.select().from(usersTable)
    .where(eq(usersTable.id, params.data.id)).limit(1);
  if (!existingUser) return res.status(404).json({ error: "User not found" });
  const now = new Date();
  let expiresAt: Date | null = null;

  if (!isLifetime) {
    const days = body.data.daysToAdd ?? planDays;
    expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  }

  const [user] = await db
    .update(usersTable)
    .set({
      isSubscribed: true,
      subscriptionPlan: planDuration,
      subscriptionSource: "admin_grant",
      subscriptionStartedAt: isSubscriptionActive(existingUser, now)
        ? existingUser.subscriptionStartedAt ?? now
        : now,
      subscriptionExpiresAt: expiresAt,
      subscriptionExpiryNotifiedFor: null,
    })
    .where(eq(usersTable.id, params.data.id))
    .returning();

  if (!user) return res.status(404).json({ error: "User not found" });
  if (isLifetime) {
    const [access] = await db.select().from(developerApiAccessTable)
      .where(eq(developerApiAccessTable.userId, user.id)).limit(1);
    const base = access?.expiresAt && access.expiresAt > now ? access.expiresAt : now;
    const apiExpiresAt = new Date(base.getTime() + 90 * 86_400_000);
    await db.insert(developerApiAccessTable).values({
      userId: user.id,
      expiresAt: apiExpiresAt,
      isTrial: true,
    }).onConflictDoUpdate({
      target: developerApiAccessTable.userId,
      set: { expiresAt: apiExpiresAt, updatedAt: now },
    });
  }
  if (user.clerkUserId) void sendPushToUser(user.clerkUserId, {
    title: "Free Vitu pass granted",
    body: `Your ${planDuration === "lifetime" ? "lifetime" : planDuration} pass is active now.`,
    url: "/profile",
    tag: `free-pass-${user.id}-${Date.now()}`,
  }).catch((err) => req.log.warn({ err, userId: user.id }, "Failed to send free-pass notification"));
  return res.json(formatUser(user));
});

function formatUser(user: typeof usersTable.$inferSelect) {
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
    requiresAndroidAppInstall: user.requiresAndroidAppInstall,
    canEnforceModeration: Boolean(user.clerkUserId),
    createdAt: user.createdAt.toISOString(),
  };
}

export default router;
