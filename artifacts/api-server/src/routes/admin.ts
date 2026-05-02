import { Router } from "express";
import { db } from "@workspace/db";
import { moviesTable, usersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { AdminLoginBody } from "@workspace/api-zod";

const router = Router();

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";
const ADMIN_TOKEN = "vitu-admin-token-2024";

router.post("/login", async (req, res) => {
  const body = AdminLoginBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  if (body.data.password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Invalid password" });
  }

  return res.json({ success: true, token: ADMIN_TOKEN });
});

router.get("/stats", async (_req, res) => {
  const [totalMovies, totalUsers, subscribedUsers, freeMovies, featuredMovies] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(moviesTable),
    db.select({ count: sql<number>`count(*)` }).from(usersTable),
    db.select({ count: sql<number>`count(*)` }).from(usersTable).where(eq(usersTable.isSubscribed, true)),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(eq(moviesTable.isFree, true)),
    db.select({ count: sql<number>`count(*)` }).from(moviesTable).where(eq(moviesTable.isFeatured, true)),
  ]);

  return res.json({
    totalMovies: Number(totalMovies[0]?.count ?? 0),
    totalUsers: Number(totalUsers[0]?.count ?? 0),
    subscribedUsers: Number(subscribedUsers[0]?.count ?? 0),
    freeMovies: Number(freeMovies[0]?.count ?? 0),
    featuredMovies: Number(featuredMovies[0]?.count ?? 0),
  });
});

router.get("/users", async (_req, res) => {
  const users = await db.select().from(usersTable).orderBy(usersTable.createdAt);
  return res.json(
    users.map((user) => ({
      id: user.id,
      phone: user.phone,
      name: user.name,
      isSubscribed: user.isSubscribed,
      subscriptionPlan: user.subscriptionPlan ?? null,
      subscriptionExpiresAt: user.subscriptionExpiresAt ? user.subscriptionExpiresAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
    }))
  );
});

export default router;
