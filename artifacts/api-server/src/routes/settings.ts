import { Router } from "express";
import { db } from "@workspace/db";
import { siteSettingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import { requireAdmin } from "../lib/admin-auth";

const router = Router();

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
  "whatsapp_channel_invite_url",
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
  whatsapp_channel_invite_url: "https://whatsapp.com/channel/0029Vb8lj1yLSmbhFPiwIV44",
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

router.get("/", async (_req, res) => {
  try {
    const rows = await db.select().from(siteSettingsTable);
    const map: Record<string, string> = { ...DEFAULTS };
    for (const r of rows) {
      map[r.key] = r.value;
    }
    return res.json(map);
  } catch (err) {
    logger.error({ err }, "Failed to fetch settings");
    return res.status(500).json({ error: "Failed to fetch settings" });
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

    const rows = await db.select().from(siteSettingsTable);
    const map: Record<string, string> = { ...DEFAULTS };
    for (const r of rows) {
      map[r.key] = r.value;
    }
    return res.json(map);
  } catch (err) {
    logger.error({ err }, "Failed to update settings");
    return res.status(500).json({ error: "Failed to update settings" });
  }
});

export default router;
