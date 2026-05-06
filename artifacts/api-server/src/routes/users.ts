import { Router } from "express";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { usersTable, signinEventsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { CreateUserBody, GetUserSubscriptionParams, GrantUserSubscriptionParams, GrantUserSubscriptionBody } from "@workspace/api-zod";
import { requireAdmin } from "../lib/admin-auth";

const router = Router();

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

const PLAN_DAYS: Record<string, number> = {
  "4hours": 1 / 6,
  "1day": 1,
  "3days": 3,
  "1week": 7,
  "3weeks": 21,
  "1month": 30,
  "1year": 365,
};

function extendSubscription(currentExpiry: Date | null, currentPlan: string | null, addPlan: string) {
  if (currentPlan === "lifetime") return { plan: "lifetime", expiresAt: null as Date | null };
  const days = PLAN_DAYS[addPlan] ?? 0;
  const ms = days * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const baseTime = currentExpiry && currentExpiry.getTime() > now ? currentExpiry.getTime() : now;
  return { plan: addPlan, expiresAt: new Date(baseTime + ms) };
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
      return res.json(formatUser(updated[0]));
    }
    const [user] = await db.insert(usersTable).values({ clerkUserId, phone, name }).returning();
    return res.json(formatUser(user));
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
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });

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
    }).returning();
    user = created;
  } else if (!user.referralCode) {
    const newCode = await generateUniqueReferralCode();
    const [updated] = await db.update(usersTable)
      .set({ referralCode: newCode })
      .where(eq(usersTable.id, user.id))
      .returning();
    user = updated;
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
      const [updatedNew] = await db.update(usersTable).set({
        referredBy: refCodeRaw,
        isSubscribed: true,
        subscriptionPlan: welcome.plan,
        subscriptionExpiresAt: welcome.expiresAt,
      }).where(eq(usersTable.id, user.id)).returning();
      user = updatedNew;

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
          await db.update(usersTable).set({
            isSubscribed: true,
            subscriptionPlan: reward.plan,
            subscriptionExpiresAt: reward.expiresAt,
            referralRewardGranted: true,
          }).where(sql`${usersTable.id} = ${latestReferrer.id} AND ${usersTable.referralRewardGranted} = false`);
        }
      }
    }
  }

  return res.json(formatUser(user));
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

router.get("/:id/subscription", async (req, res) => {
  const params = GetUserSubscriptionParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, params.data.id)).limit(1);
  if (!user) return res.status(404).json({ error: "User not found" });

  const now = new Date();
  const isExpired = user.subscriptionExpiresAt ? user.subscriptionExpiresAt < now : false;
  const isLifetime = user.subscriptionPlan === "lifetime";
  const isSubscribed = user.isSubscribed && (isLifetime || !isExpired);

  return res.json({
    isSubscribed,
    plan: user.subscriptionPlan ?? null,
    expiresAt: user.subscriptionExpiresAt ? user.subscriptionExpiresAt.toISOString() : null,
    isLifetime,
  });
});

router.post("/:id/grant-subscription", requireAdmin, async (req, res) => {
  const params = GrantUserSubscriptionParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) return res.status(400).json({ error: "Invalid id" });

  const body = GrantUserSubscriptionBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  const planDurations: Record<string, number> = {
    "4hours": 0.167,
    "1day": 1,
    "3days": 3,
    "1week": 7,
    "3weeks": 21,
    "1month": 30,
    "1year": 365,
    lifetime: 0,
  };

  const isLifetime = body.data.planDuration === "lifetime";
  let expiresAt: Date | null = null;

  if (!isLifetime) {
    const days = body.data.daysToAdd ?? planDurations[body.data.planDuration] ?? 1;
    expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + days);
  }

  const [user] = await db
    .update(usersTable)
    .set({
      isSubscribed: true,
      subscriptionPlan: body.data.planDuration,
      subscriptionExpiresAt: expiresAt,
    })
    .where(eq(usersTable.id, params.data.id))
    .returning();

  if (!user) return res.status(404).json({ error: "User not found" });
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
    createdAt: user.createdAt.toISOString(),
  };
}

export default router;
