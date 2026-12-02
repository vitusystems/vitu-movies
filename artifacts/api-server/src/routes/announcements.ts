import { Router, type Request } from "express";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { announcementsTable, announcementPollVotesTable, usersTable } from "@workspace/db";
import { eq, and, lte, gte, or, isNull, inArray, sql, desc } from "drizzle-orm";
import { logger } from "../lib/logger";
import { requireAdmin } from "../lib/admin-auth";
import { imageUrlForClient, imageUrlForStorage } from "../lib/media-url";
import {
  CreateAnnouncementBody,
  UpdateAnnouncementBody,
  ListActiveAnnouncementsResponse,
  ListAllAnnouncementsResponse,
  VoteOnAnnouncementPollBody,
  VoteOnAnnouncementPollResponse,
} from "@workspace/api-zod";

const router = Router();

function serializeAnnouncement(
  a: typeof announcementsTable.$inferSelect,
  req: Request,
  pollResults: number[] = [],
  viewerPollOption: number | null = null,
) {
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
    linkText: a.linkText ?? null,
    linkUrl: a.linkUrl ?? null,
    buttonColor: a.buttonColor,
    buttonTextColor: a.buttonTextColor,
    isActive: a.isActive,
    startAt: a.startAt ? a.startAt.toISOString() : null,
    endAt: a.endAt ? a.endAt.toISOString() : null,
    imageUrl: imageUrlForClient(a.imageUrl, req),
    animation: a.animation,
    animationDurationMs: a.animationDurationMs,
    contentAlignment: a.contentAlignment ?? "left",
    displayMode: a.displayMode === "popup" ? "popup" : "banner",
    pollOptions: a.pollOptions ?? null,
    pollResults,
    viewerPollOption,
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
    const pollIds = visible.filter((row) => row.pollOptions?.length).map((row) => row.id);
    const voteRows = pollIds.length
      ? await db.select({
          announcementId: announcementPollVotesTable.announcementId,
          optionIndex: announcementPollVotesTable.optionIndex,
          votes: sql<number>`count(*)::int`,
        }).from(announcementPollVotesTable)
          .where(inArray(announcementPollVotesTable.announcementId, pollIds))
          .groupBy(announcementPollVotesTable.announcementId, announcementPollVotesTable.optionIndex)
      : [];
    const ownVotes = user && pollIds.length
      ? await db.select({
          announcementId: announcementPollVotesTable.announcementId,
          optionIndex: announcementPollVotesTable.optionIndex,
        }).from(announcementPollVotesTable)
          .where(and(
            inArray(announcementPollVotesTable.announcementId, pollIds),
            eq(announcementPollVotesTable.userId, user.id),
          ))
      : [];
    const voteCounts = new Map<number, number[]>();
    for (const row of visible) {
      if (row.pollOptions?.length) voteCounts.set(row.id, row.pollOptions.map(() => 0));
    }
    for (const vote of voteRows) {
      const counts = voteCounts.get(vote.announcementId);
      if (counts && vote.optionIndex >= 0 && vote.optionIndex < counts.length) counts[vote.optionIndex] = Number(vote.votes);
    }
    const ownVoteMap = new Map(ownVotes.map((vote) => [vote.announcementId, vote.optionIndex]));
    return res.json(ListActiveAnnouncementsResponse.parse(visible.map((row) =>
      serializeAnnouncement(row, req, voteCounts.get(row.id) ?? [], ownVoteMap.get(row.id) ?? null),
    )));
  } catch (err) {
    logger.error({ err }, "Failed to fetch active announcements");
    return res.status(500).json({ error: "Failed to fetch announcements" });
  }
});

router.get("/", requireAdmin, async (req, res) => {
  try {
    const rows = await db
      .select()
      .from(announcementsTable)
      .orderBy(announcementsTable.createdAt);
    return res.json(ListAllAnnouncementsResponse.parse(rows.map((row) => serializeAnnouncement(row, req))));
  } catch (err) {
    logger.error({ err }, "Failed to fetch announcements");
    return res.status(500).json({ error: "Failed to fetch announcements" });
  }
});

router.get("/performance", requireAdmin, async (_req, res) => {
  try {
    const now = new Date();
    const [announcements, voteRows] = await Promise.all([
      db.select({
        id: announcementsTable.id,
        heading: announcementsTable.heading,
        body: announcementsTable.body,
        isActive: announcementsTable.isActive,
        startAt: announcementsTable.startAt,
        endAt: announcementsTable.endAt,
        displayMode: announcementsTable.displayMode,
        pollOptions: announcementsTable.pollOptions,
        createdAt: announcementsTable.createdAt,
      }).from(announcementsTable).orderBy(desc(announcementsTable.createdAt)),
      db.select({
        announcementId: announcementPollVotesTable.announcementId,
        optionIndex: announcementPollVotesTable.optionIndex,
        votes: sql<number>`count(*)::int`,
      }).from(announcementPollVotesTable)
        .groupBy(announcementPollVotesTable.announcementId, announcementPollVotesTable.optionIndex),
    ]);

    const counts = new Map<number, number[]>();
    for (const row of announcements) {
      if (row.pollOptions?.length) counts.set(row.id, row.pollOptions.map(() => 0));
    }
    for (const vote of voteRows) {
      const rowCounts = counts.get(vote.announcementId);
      if (rowCounts && vote.optionIndex >= 0 && vote.optionIndex < rowCounts.length) {
        rowCounts[vote.optionIndex] = Number(vote.votes);
      }
    }
    const items = announcements.map((row) => {
      const voteCounts = counts.get(row.id) ?? [];
      const totalVotes = voteCounts.reduce((total, count) => total + count, 0);
      const active = row.isActive
        && (!row.startAt || row.startAt <= now)
        && (!row.endAt || row.endAt >= now);
      return {
        id: row.id,
        title: row.heading || row.body.slice(0, 90) || `Announcement ${row.id}`,
        displayMode: row.displayMode === "popup" ? "popup" : "banner",
        status: active ? "active" : row.isActive && row.startAt && row.startAt > now ? "scheduled" : "inactive",
        createdAt: row.createdAt.toISOString(),
        poll: row.pollOptions?.length ? {
          totalVotes,
          options: row.pollOptions.map((label, index) => ({
            label,
            votes: voteCounts[index] ?? 0,
            percentage: totalVotes ? Math.round(((voteCounts[index] ?? 0) / totalVotes) * 100) : 0,
          })),
        } : null,
      };
    });
    return res.json({
      summary: {
        totalAnnouncements: items.length,
        activeAnnouncements: items.filter((item) => item.status === "active").length,
        polls: items.filter((item) => item.poll !== null).length,
        totalVotes: items.reduce((total, item) => total + (item.poll?.totalVotes ?? 0), 0),
      },
      announcements: items,
    });
  } catch (err) {
    logger.error({ err }, "Failed to fetch announcement performance");
    return res.status(500).json({ error: "Failed to fetch announcement performance" });
  }
});

router.post("/", requireAdmin, async (req, res) => {
  try {
    const parsed = CreateAnnouncementBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
    const {
      heading, body, bannerColor, textColor, headingColor,
      fontSize, headingSize, fontFamily, fontWeight, headingWeight,
      buttonText, buttonLink, linkText, linkUrl, buttonColor, buttonTextColor,
      isActive, startAt, endAt,
      imageUrl, animation, animationDurationMs, contentAlignment, recipientUserIds, displayMode, pollOptions,
    } = parsed.data;

    if (!body && !heading) return res.status(400).json({ error: "body or heading is required" });
    const normalizedPollOptions = pollOptions?.map((option) => option.trim()).filter(Boolean) ?? null;
    if (normalizedPollOptions && (normalizedPollOptions.length < 2 || normalizedPollOptions.length > 6)) {
      return res.status(400).json({ error: "Polls need between 2 and 6 non-empty options" });
    }
    if (normalizedPollOptions && new Set(normalizedPollOptions.map((option) => option.toLocaleLowerCase())).size !== normalizedPollOptions.length) {
      return res.status(400).json({ error: "Poll options must be unique" });
    }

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
      linkText: linkText || null,
      linkUrl: linkUrl || null,
      buttonColor: buttonColor || "#4ade80",
      buttonTextColor: buttonTextColor || "#0d1f11",
      isActive: isActive ?? false,
      startAt: startAt ? new Date(startAt) : null,
      endAt: endAt ? new Date(endAt) : null,
      imageUrl: imageUrlForStorage(imageUrl, req),
      animation,
      animationDurationMs,
      contentAlignment: contentAlignment ?? "left",
      displayMode: displayMode ?? "banner",
      pollOptions: normalizedPollOptions,
      recipientUserIds: recipientUserIds ?? [],
    }).returning();

    return res.status(201).json(serializeAnnouncement(row, req));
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
      buttonText, buttonLink, linkText, linkUrl, buttonColor, buttonTextColor,
      isActive, startAt, endAt, imageUrl, animation, animationDurationMs, contentAlignment, recipientUserIds, displayMode, pollOptions,
    } = parsed.data;
    const normalizedPollOptions = pollOptions?.map((option) => option.trim()).filter(Boolean) ?? pollOptions;
    if (normalizedPollOptions && (normalizedPollOptions.length < 2 || normalizedPollOptions.length > 6)) {
      return res.status(400).json({ error: "Polls need between 2 and 6 non-empty options" });
    }
    if (normalizedPollOptions && new Set(normalizedPollOptions.map((option) => option.toLocaleLowerCase())).size !== normalizedPollOptions.length) {
      return res.status(400).json({ error: "Poll options must be unique" });
    }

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
        linkText: linkText !== undefined ? (linkText || null) : undefined,
        linkUrl: linkUrl !== undefined ? (linkUrl || null) : undefined,
        buttonColor: buttonColor || undefined,
        buttonTextColor: buttonTextColor || undefined,
        isActive: isActive !== undefined ? isActive : undefined,
        startAt: startAt !== undefined ? (startAt ? new Date(startAt) : null) : undefined,
        endAt: endAt !== undefined ? (endAt ? new Date(endAt) : null) : undefined,
        imageUrl: imageUrl !== undefined ? imageUrlForStorage(imageUrl, req) : undefined,
        animation: animation !== undefined ? animation : undefined,
        animationDurationMs: animationDurationMs !== undefined ? animationDurationMs : undefined,
        contentAlignment: contentAlignment !== undefined ? contentAlignment : undefined,
        displayMode: displayMode !== undefined ? displayMode : undefined,
        pollOptions: pollOptions !== undefined ? normalizedPollOptions : undefined,
        recipientUserIds: recipientUserIds !== undefined ? recipientUserIds : undefined,
        updatedAt: new Date(),
      })
      .where(eq(announcementsTable.id, id))
      .returning();

    if (!row) return res.status(404).json({ error: "Announcement not found" });
    return res.json(serializeAnnouncement(row, req));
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
    return res.json(serializeAnnouncement(row, req));
  } catch (err) {
    logger.error({ err }, "Failed to toggle announcement" );
    return res.status(500).json({ error: "Failed to toggle announcement" });
  }
}

router.post("/:id/vote", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Invalid announcement id" });
  const parsed = VoteOnAnnouncementPollBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });

  try {
    const auth = getAuth(req);
    if (!auth?.userId) return res.status(401).json({ error: "Sign in to vote" });
    const [user] = await db.select({ id: usersTable.id }).from(usersTable)
      .where(eq(usersTable.clerkUserId, auth.userId)).limit(1);
    if (!user) return res.status(401).json({ error: "Sign in to vote" });

    const now = new Date();
    const [announcement] = await db.select().from(announcementsTable)
      .where(and(
        eq(announcementsTable.id, id),
        eq(announcementsTable.isActive, true),
        or(isNull(announcementsTable.startAt), lte(announcementsTable.startAt, now)),
        or(isNull(announcementsTable.endAt), gte(announcementsTable.endAt, now)),
      )).limit(1);
    const options = announcement?.pollOptions;
    if (!announcement || !options || options.length < 2) return res.status(404).json({ error: "Poll not found" });
    if (parsed.data.optionIndex < 0 || parsed.data.optionIndex >= options.length) {
      return res.status(400).json({ error: "Invalid poll option" });
    }

    await db.insert(announcementPollVotesTable).values({
      announcementId: id,
      userId: user.id,
      optionIndex: parsed.data.optionIndex,
    }).onConflictDoUpdate({
      target: [announcementPollVotesTable.announcementId, announcementPollVotesTable.userId],
      set: { optionIndex: parsed.data.optionIndex, createdAt: new Date() },
    });

    const voteRows = await db.select({
      optionIndex: announcementPollVotesTable.optionIndex,
      votes: sql<number>`count(*)::int`,
    }).from(announcementPollVotesTable)
      .where(eq(announcementPollVotesTable.announcementId, id))
      .groupBy(announcementPollVotesTable.optionIndex);
    const pollResults = options.map((_, index) =>
      Number(voteRows.find((row) => row.optionIndex === index)?.votes ?? 0),
    );
    return res.json(VoteOnAnnouncementPollResponse.parse({
      pollResults,
      viewerPollOption: parsed.data.optionIndex,
    }));
  } catch (err) {
    logger.error({ err }, "Failed to record announcement poll vote");
    return res.status(500).json({ error: "Failed to submit vote" });
  }
});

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
