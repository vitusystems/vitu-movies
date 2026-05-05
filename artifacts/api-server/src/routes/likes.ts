import { Router } from "express";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { likesTable } from "@workspace/db";
import { eq, and, count } from "drizzle-orm";

const router = Router();

router.get("/:movieId", async (req, res) => {
  const movieId = Number(req.params.movieId);
  if (isNaN(movieId)) return res.status(400).json({ error: "Invalid movie id" });

  const auth = getAuth(req);
  const clerkUserId = auth?.userId ?? null;

  const [total] = await db
    .select({ count: count() })
    .from(likesTable)
    .where(eq(likesTable.movieId, movieId));

  let liked = false;
  if (clerkUserId) {
    const existing = await db
      .select()
      .from(likesTable)
      .where(and(eq(likesTable.movieId, movieId), eq(likesTable.clerkUserId, clerkUserId)))
      .limit(1);
    liked = existing.length > 0;
  }

  return res.json({ count: Number(total?.count ?? 0), liked });
});

router.post("/:movieId/toggle", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });

  const movieId = Number(req.params.movieId);
  if (isNaN(movieId)) return res.status(400).json({ error: "Invalid movie id" });

  const existing = await db
    .select()
    .from(likesTable)
    .where(and(eq(likesTable.movieId, movieId), eq(likesTable.clerkUserId, auth.userId)))
    .limit(1);

  if (existing.length > 0) {
    await db.delete(likesTable).where(and(eq(likesTable.movieId, movieId), eq(likesTable.clerkUserId, auth.userId)));
  } else {
    await db.insert(likesTable).values({ movieId, clerkUserId: auth.userId });
  }

  const [total] = await db.select({ count: count() }).from(likesTable).where(eq(likesTable.movieId, movieId));
  return res.json({ liked: existing.length === 0, count: Number(total?.count ?? 0) });
});

export default router;
