import { Router } from "express";
import { db } from "@workspace/db";
import { siteSettingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import { requireAdmin } from "../lib/admin-auth";

const router = Router();
const WHATSAPP_MOVIE_ANNOUNCEMENT_GROUPS_KEY = "whatsapp_movie_announcement_group_urls";
const WHATSAPP_MOVIE_ANNOUNCEMENT_CHANNELS_KEY = "whatsapp_movie_announcement_channel_urls";

const ALLOWED_KEYS = [
  "terms_content",
  "privacy_content",
  "refund_content",
  "twitter_url",
  "whatsapp_url",
  "tiktok_url",
  "facebook_url",
  "instagram_url",
  "get_app_banner_enabled",
  "christmas_design_enabled",
  "christmas_greeting_text",
  "whatsapp_group_invite_url",
  WHATSAPP_MOVIE_ANNOUNCEMENT_GROUPS_KEY,
  WHATSAPP_MOVIE_ANNOUNCEMENT_CHANNELS_KEY,
  "whatsapp_channel_invite_url",
  "whatsapp_help_line",
  "movie_category_themes",
] as const;

type AllowedKey = (typeof ALLOWED_KEYS)[number];

const DEFAULTS: Record<AllowedKey, string> = {
  terms_content:
    "# Terms & Conditions\n\nWelcome to Vitu Movies. By using our service you agree to these terms. Content is for personal viewing only and may not be redistributed.",
  privacy_content:
    "# Privacy Policy\n\nWe collect only the information needed to operate the service. We do not sell your personal data. Contact us for any privacy questions.",
  refund_content:
    "# Refund Policy\n\nSubscriptions are non-refundable once activated. If your payment was charged in error, contact support within 24 hours.",
  twitter_url: "https://twitter.com/vitumovies",
  whatsapp_url: "https://wa.me/256700000000",
  tiktok_url: "https://tiktok.com/@vitumovies",
  facebook_url: "",
  instagram_url: "",
  get_app_banner_enabled: "true",
  christmas_design_enabled: "false",
  christmas_greeting_text: "Season’s greetings from Vitu Movies",
  whatsapp_group_invite_url: "https://chat.whatsapp.com/Htym7w93Tg952UDspnoA6G",
  [WHATSAPP_MOVIE_ANNOUNCEMENT_GROUPS_KEY]: "",
  [WHATSAPP_MOVIE_ANNOUNCEMENT_CHANNELS_KEY]: "",
  whatsapp_channel_invite_url: "https://whatsapp.com/channel/0029Vb8lj1yLSmbhFPiwIV44",
  whatsapp_help_line: "",
  movie_category_themes: "{}",
};

function isValidMovieCategoryThemes(value: string): boolean {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
    return Object.entries(parsed).every(([category, candidate]) => {
      if (!category.trim() || category.length > 100 || ["__proto__", "constructor", "prototype"].includes(category)
        || !candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
        return false;
      }
      const theme = candidate as Record<string, unknown>;
      return ["backgroundColor", "accentColor", "textColor"].every((key) =>
        typeof theme[key] === "string" && /^#[0-9a-f]{6}$/i.test(theme[key] as string),
      );
    });
  } catch {
    return false;
  }
}

function isValidWhatsAppInviteUrl(value: string, kind: "group" | "channel"): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    const segments = url.pathname.split("/").filter(Boolean);
    if (kind === "group") {
      return url.hostname === "chat.whatsapp.com" && Boolean(segments[0]);
    }
    return (url.hostname === "whatsapp.com" || url.hostname === "www.whatsapp.com")
      && segments[0] === "channel"
      && Boolean(segments[1]);
  } catch {
    return false;
  }
}

function isValidWhatsAppHelpLine(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

function isValidMovieAnnouncementGroups(value: string): boolean {
  if (value.length > 8_000) return false;
  const links = value.split(/\r?\n/).map((link) => link.trim()).filter(Boolean);
  return links.length <= 20 && links.every((link) => isValidWhatsAppInviteUrl(link, "group"));
}

function isValidMovieAnnouncementChannels(value: string): boolean {
  if (value.length > 8_000) return false;
  const links = value.split(/\r?\n/).map((link) => link.trim()).filter(Boolean);
  return links.length <= 20 && links.every((link) => isValidWhatsAppInviteUrl(link, "channel"));
}

async function readSettings(includePrivateGroups: boolean): Promise<Record<string, string>> {
  const rows = await db.select().from(siteSettingsTable);
  const map: Record<string, string> = { ...DEFAULTS };
  for (const row of rows) {
    if (!includePrivateGroups && [
      WHATSAPP_MOVIE_ANNOUNCEMENT_GROUPS_KEY,
      WHATSAPP_MOVIE_ANNOUNCEMENT_CHANNELS_KEY,
    ].includes(row.key)) continue;
    map[row.key] = row.value;
  }
  return map;
}

router.get("/", async (_req, res) => {
  try {
    return res.json(await readSettings(false));
  } catch (err) {
    logger.error({ err }, "Failed to fetch settings");
    return res.status(500).json({ error: "Failed to fetch settings" });
  }
});

router.get("/admin", requireAdmin, async (req, res): Promise<void> => {
  try {
    res.setHeader("Cache-Control", "no-store");
    res.json(await readSettings(true));
  } catch (err) {
    req.log.error({ err }, "Failed to fetch admin settings");
    res.status(500).json({ error: "Failed to fetch settings" });
  }
});

router.put("/", requireAdmin, async (req, res) => {
  const updates = req.body as Record<string, string>;
  if (!updates || typeof updates !== "object") {
    return res.status(400).json({ error: "Invalid body" });
  }
  const christmasGreeting = updates.christmas_greeting_text;
  if (christmasGreeting !== undefined
    && (typeof christmasGreeting !== "string" || !christmasGreeting.trim() || christmasGreeting.length > 100)) {
    return res.status(400).json({ error: "Christmas greeting must contain 1 to 100 characters." });
  }
  for (const [key, kind] of [
    ["whatsapp_group_invite_url", "group"],
    ["whatsapp_channel_invite_url", "channel"],
  ] as const) {
    const value = updates[key];
    if (value !== undefined && (typeof value !== "string" || !isValidWhatsAppInviteUrl(value, kind))) {
      const label = kind === "group" ? "group" : "channel";
      return res.status(400).json({ error: `Enter a valid WhatsApp ${label} invite URL.` });
    }
  }
  const announcementGroups = updates[WHATSAPP_MOVIE_ANNOUNCEMENT_GROUPS_KEY];
  if (announcementGroups !== undefined
    && (typeof announcementGroups !== "string" || !isValidMovieAnnouncementGroups(announcementGroups))) {
    return res.status(400).json({ error: "Enter up to 20 valid WhatsApp group invite links, one per line." });
  }
  const announcementChannels = updates[WHATSAPP_MOVIE_ANNOUNCEMENT_CHANNELS_KEY];
  if (announcementChannels !== undefined
    && (typeof announcementChannels !== "string" || !isValidMovieAnnouncementChannels(announcementChannels))) {
    return res.status(400).json({ error: "Enter up to 20 valid WhatsApp channel links, one per line." });
  }
  const helpLine = updates.whatsapp_help_line;
  if (helpLine !== undefined
    && (typeof helpLine !== "string" || (helpLine.trim() && !isValidWhatsAppHelpLine(helpLine)))) {
    return res.status(400).json({ error: "Enter a valid WhatsApp help-line phone number." });
  }

  try {
    for (const [key, value] of Object.entries(updates)) {
      if (!ALLOWED_KEYS.includes(key as AllowedKey)) continue;
      if (typeof value !== "string") continue;
      if (key === "movie_category_themes" && !isValidMovieCategoryThemes(value)) {
        return res.status(400).json({ error: "Category themes must contain valid background, accent, and text colors." });
      }
      await db
        .insert(siteSettingsTable)
        .values({ key, value })
        .onConflictDoUpdate({
          target: siteSettingsTable.key,
          set: { value, updatedAt: new Date() },
        });
    }

    res.setHeader("Cache-Control", "no-store");
    return res.json(await readSettings(true));
  } catch (err) {
    logger.error({ err }, "Failed to update settings");
    return res.status(500).json({ error: "Failed to update settings" });
  }
});

export default router;
