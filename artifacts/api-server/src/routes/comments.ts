import { Router } from "express";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { commentsTable } from "@workspace/db";
import { eq, and, isNull, desc } from "drizzle-orm";
import { logger } from "../lib/logger";

const router = Router();

router.get("/:movieId", async (req, res) => {
  const movieId = Number(req.params.movieId);
  if (isNaN(movieId)) return res.status(400).json({ error: "Invalid movie id" });

  const all = await db
    .select()
    .from(commentsTable)
    .where(eq(commentsTable.movieId, movieId))
    .orderBy(desc(commentsTable.createdAt));

  const roots = all.filter((c) => !c.parentId);
  const replies = all.filter((c) => !!c.parentId);

  const nested = roots.map((root) => ({
    ...root,
    createdAt: root.createdAt.toISOString(),
    replies: replies
      .filter((r) => r.parentId === root.id)
      .map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  }));

  return res.json(nested);
});

router.post("/", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });

  const { movieId, body, parentId, userName, userAvatar } = req.body;
  if (!movieId || !body?.trim()) return res.status(400).json({ error: "Missing fields" });

  try {
    const [comment] = await db.insert(commentsTable).values({
      movieId: Number(movieId),
      clerkUserId: auth.userId,
      userName: userName || "Vitu User",
      userAvatar: userAvatar || null,
      body: body.trim(),
      parentId: parentId ? Number(parentId) : null,
    }).returning();

    return res.status(201).json({ ...comment, createdAt: comment.createdAt.toISOString(), replies: [] });
  } catch (err) {
    logger.error({ err }, "Failed to post comment");
    return res.status(500).json({ error: "Failed to post comment" });
  }
});

router.delete("/:id", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });

  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [comment] = await db.select().from(commentsTable).where(eq(commentsTable.id, id)).limit(1);
  if (!comment) return res.status(404).json({ error: "Not found" });
  if (comment.clerkUserId !== auth.userId) return res.status(403).json({ error: "Forbidden" });

  await db.delete(commentsTable).where(eq(commentsTable.id, id));
  await db.delete(commentsTable).where(eq(commentsTable.parentId, id));
  return res.json({ success: true });
});

export default router;
