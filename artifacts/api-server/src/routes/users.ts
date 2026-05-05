import { Router } from "express";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { usersTable, signinEventsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { CreateUserBody, GetUserSubscriptionParams, GrantUserSubscriptionParams, GrantUserSubscriptionBody } from "@workspace/api-zod";

const router = Router();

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

  let user = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, auth.userId)).limit(1);
  if (!user[0]) {
    const [created] = await db.insert(usersTable).values({
      clerkUserId: auth.userId,
      name: "Vitu User",
    }).returning();
    return res.json(formatUser(created));
  }
  return res.json(formatUser(user[0]));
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

router.post("/:id/grant-subscription", async (req, res) => {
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
