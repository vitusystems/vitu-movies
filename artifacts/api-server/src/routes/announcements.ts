import { Router } from "express";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { announcementsTable, usersTable } from "@workspace/db";
import { eq, and, lte, gte, or, isNull } from "drizzle-orm";
import { logger } from "../lib/logger";
import { requireAdmin } from "../lib/admin-auth";
import {
  CreateAnnouncementBody,
  UpdateAnnouncementBody,
  ListActiveAnnouncementsResponse,
  ListAllAnnouncementsResponse,
} from "@workspace/api-zod";

const router = Router();

function serializeAnnouncement(a: typeof announcementsTable.$inferSelect) {
  return {
    id: a.id,
    heading: a.heading ?? null,
    body: a.body,
    bannerColor: a.bannerColor,
    textColor: a.textColor,
    headingColor: a.headingColor,
    fontSize: a.fontSize,
    headingSize: a.headingSize,
    fontFamily: a.fontFamily,
    fontWeight: a.fontWeight,
    headingWeight: a.headingWeight,
    buttonText: a.buttonText ?? null,
    buttonLink: a.buttonLink ?? null,
    buttonColor: a.buttonColor,
    buttonTextColor: a.buttonTextColor,
    isActive: a.isActive,
    startAt: a.startAt ? a.startAt.toISOString() : null,
    endAt: a.endAt ? a.endAt.toISOString() : null,
    imageUrl: a.imageUrl ?? null,
    animation: a.animation,
    animationDurationMs: a.animationDurationMs,
    contentAlignment: a.contentAlignment ?? "left",
    recipientUserIds: a.recipientUserIds ?? [],
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

router.get("/active", async (req, res) => {
  try {
    const now = new Date();
    const rows = await db
      .select()
      .from(announcementsTable)
      .where(
        and(
          eq(announcementsTable.isActive, true),
          or(isNull(announcementsTable.startAt), lte(announcementsTable.startAt, now)),
          or(isNull(announcementsTable.endAt), gte(announcementsTable.endAt, now))
        )
      );
    const auth = getAuth(req);
    const [user] = auth?.userId
      ? await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.clerkUserId, auth.userId)).limit(1)
      : [];
    const visible = rows.filter((row) => !row.recipientUserIds.length || Boolean(user && row.recipientUserIds.includes(user.id)));
    return res.json(ListActiveAnnouncementsResponse.parse(visible.map(serializeAnnouncement)));
  } catch (err) {
    logger.error({ err }, "Failed to fetch active announcements");
    return res.status(500).json({ error: "Failed to fetch announcements" });
  }
});

router.get("/", requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(announcementsTable)
      .orderBy(announcementsTable.createdAt);
    return res.json(ListAllAnnouncementsResponse.parse(rows.map(serializeAnnouncement)));
  } catch (err) {
    logger.error({ err }, "Failed to fetch announcements");
    return res.status(500).json({ error: "Failed to fetch announcements" });
  }
});

router.post("/", requireAdmin, async (req, res) => {
  try {
    const parsed = CreateAnnouncementBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
    const {
      heading, body, bannerColor, textColor, headingColor,
      fontSize, headingSize, fontFamily, fontWeight, headingWeight,
      buttonText, buttonLink, buttonColor, buttonTextColor,
      isActive, startAt, endAt,
      imageUrl, animation, animationDurationMs, contentAlignment, recipientUserIds,
    } = parsed.data;

    if (!body && !heading) return res.status(400).json({ error: "body or heading is required" });

    const [row] = await db.insert(announcementsTable).values({
      heading: heading || null,
      body: body || "",
      bannerColor: bannerColor || "#1e3a24",
      textColor: textColor || "#e8f5e2",
      headingColor: headingColor || "#4ade80",
      fontSize: fontSize || "14",
      headingSize: headingSize || "18",
      fontFamily: fontFamily || "Inter",
      fontWeight: fontWeight || "400",
      headingWeight: headingWeight || "700",
      buttonText: buttonText || null,
      buttonLink: buttonLink || null,
      buttonColor: buttonColor || "#4ade80",
      buttonTextColor: buttonTextColor || "#0d1f11",
      isActive: isActive ?? false,
      startAt: startAt ? new Date(startAt) : null,
      endAt: endAt ? new Date(endAt) : null,
      imageUrl: imageUrl ?? null,
      animation,
      animationDurationMs,
      contentAlignment: contentAlignment ?? "left",
      recipientUserIds: recipientUserIds ?? [],
    }).returning();

    return res.status(201).json(serializeAnnouncement(row));
  } catch (err) {
    logger.error({ err }, "Failed to create announcement");
    return res.status(500).json({ error: "Failed to create announcement" });
  }
});

router.put("/:id", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  try {
    const parsed = UpdateAnnouncementBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
    const {
      heading, body, bannerColor, textColor, headingColor,
      fontSize, headingSize, fontFamily, fontWeight, headingWeight,
      buttonText, buttonLink, buttonColor, buttonTextColor,
      isActive, startAt, endAt, imageUrl, animation, animationDurationMs, contentAlignment, recipientUserIds,
    } = parsed.data;

    const [row] = await db
      .update(announcementsTable)
      .set({
        heading: heading !== undefined ? (heading || null) : undefined,
        body: body !== undefined ? body : undefined,
        bannerColor: bannerColor || undefined,
        textColor: textColor || undefined,
        headingColor: headingColor || undefined,
        fontSize: fontSize || undefined,
        headingSize: headingSize || undefined,
        fontFamily: fontFamily || undefined,
        fontWeight: fontWeight || undefined,
        headingWeight: headingWeight || undefined,
        buttonText: buttonText !== undefined ? (buttonText || null) : undefined,
        buttonLink: buttonLink !== undefined ? (buttonLink || null) : undefined,
        buttonColor: buttonColor || undefined,
        buttonTextColor: buttonTextColor || undefined,
        isActive: isActive !== undefined ? isActive : undefined,
        startAt: startAt !== undefined ? (startAt ? new Date(startAt) : null) : undefined,
        endAt: endAt !== undefined ? (endAt ? new Date(endAt) : null) : undefined,
        imageUrl: imageUrl !== undefined ? imageUrl : undefined,
        animation: animation !== undefined ? animation : undefined,
        animationDurationMs: animationDurationMs !== undefined ? animationDurationMs : undefined,
        contentAlignment: contentAlignment !== undefined ? contentAlignment : undefined,
        recipientUserIds: recipientUserIds !== undefined ? recipientUserIds : undefined,
        updatedAt: new Date(),
      })
      .where(eq(announcementsTable.id, id))
      .returning();

    if (!row) return res.status(404).json({ error: "Announcement not found" });
    return res.json(serializeAnnouncement(row));
  } catch (err) {
    logger.error({ err }, "Failed to update announcement");
    return res.status(500).json({ error: "Failed to update announcement" });
  }
});

async function toggleAnnouncement(req: any, res: any) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  try {
    const [existing] = await db
      .select()
      .from(announcementsTable)
      .where(eq(announcementsTable.id, id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: "Announcement not found" });

    const [row] = await db
      .update(announcementsTable)
      .set({ isActive: !existing.isActive, updatedAt: new Date() })
      .where(eq(announcementsTable.id, id))
      .returning();
    return res.json(serializeAnnouncement(row));
  } catch (err) {
    logger.error({ err }, "Failed to toggle announcement" );
    return res.status(500).json({ error: "Failed to toggle announcement" });
  }
}

router.post("/:id/toggle", requireAdmin, toggleAnnouncement);
router.patch("/:id/toggle", requireAdmin, toggleAnnouncement);

router.delete("/:id", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  try {
    await db.delete(announcementsTable).where(eq(announcementsTable.id, id));
    return res.json({ success: true, message: "Announcement deleted" });
  } catch (err) {
    logger.error({ err }, "Failed to delete announcement");
    return res.status(500).json({ error: "Failed to delete announcement" });
  }
});

export default router;
