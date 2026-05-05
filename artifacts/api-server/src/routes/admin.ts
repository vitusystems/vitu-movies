import { Router } from "express";
import { db } from "@workspace/db";
import { moviesTable, usersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { AdminLoginBody } from "@workspace/api-zod";

const router = Router();

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "bitbyte790@gmail.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "VituM.@26";
const ADMIN_TOKEN = "vitu-admin-token-2024-secure";

router.post("/login", async (req, res) => {
  const body = AdminLoginBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  const [username, password] = body.data.password.split("::");
  const isValid =
    username === ADMIN_USERNAME && password === ADMIN_PASSWORD;

  if (!isValid) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  return res.json({ success: true, token: ADMIN_TOKEN });
});

router.get("/stats", async (_req, res) => {
  const [totalMovies, totalUsers, subscribedUsers, freeMovies, featuredMovies, totalViews, topMovies] = await Promise.all([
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
  ]);

  return res.json({
    totalMovies: Number(totalMovies[0]?.count ?? 0),
    totalUsers: Number(totalUsers[0]?.count ?? 0),
    subscribedUsers: Number(subscribedUsers[0]?.count ?? 0),
    freeMovies: Number(freeMovies[0]?.count ?? 0),
    featuredMovies: Number(featuredMovies[0]?.count ?? 0),
    totalViews: Number(totalViews[0]?.sum ?? 0),
    topMovies: topMovies.map((m) => ({ id: m.id, title: m.title, viewCount: Number(m.viewCount ?? 0) })),
  });
});

router.get("/users", async (_req, res) => {
  const users = await db.select().from(usersTable).orderBy(usersTable.createdAt);
  return res.json(
    users.map((user) => ({
      id: user.id,
      phone: user.phone ?? null,
      name: user.name,
      email: user.email ?? null,
      avatarUrl: user.avatarUrl ?? null,
      isSubscribed: user.isSubscribed,
      subscriptionPlan: user.subscriptionPlan ?? null,
      subscriptionExpiresAt: user.subscriptionExpiresAt ? user.subscriptionExpiresAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
    }))
  );
});

router.get("/users/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user) return res.status(404).json({ error: "User not found" });

  return res.json({
    id: user.id,
    phone: user.phone ?? null,
    name: user.name,
    email: user.email ?? null,
    avatarUrl: user.avatarUrl ?? null,
    isSubscribed: user.isSubscribed,
    subscriptionPlan: user.subscriptionPlan ?? null,
    subscriptionExpiresAt: user.subscriptionExpiresAt ? user.subscriptionExpiresAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  });
});

export default router;
