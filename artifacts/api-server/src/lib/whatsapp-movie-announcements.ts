import { eq } from "drizzle-orm";
import { db, moviesTable, siteSettingsTable } from "@workspace/db";
import { getWhatsAppSocket } from "./whatsapp-session";
import { logger } from "./logger";
import { buildWhatsAppMovieAnnouncement } from "./whatsapp-movie-message";

const ANNOUNCEMENT_GROUPS_KEY = "whatsapp_movie_announcement_group_urls";

function inviteCode(inviteUrl: string): string | null {
  try {
    const url = new URL(inviteUrl);
    if (url.protocol !== "https:" || url.hostname !== "chat.whatsapp.com") return null;
    const code = url.pathname.split("/").filter(Boolean)[0];
    return code && /^[a-zA-Z0-9_-]+$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

export async function sendWhatsAppMovieAnnouncement(
  movie: typeof moviesTable.$inferSelect,
): Promise<void> {
  const wa = getWhatsAppSocket();
  if (!wa) {
    logger.warn({ movieId: movie.id }, "Movie announcement skipped because WhatsApp sender is not connected");
    return;
  }

  const [setting] = await db.select({ value: siteSettingsTable.value })
    .from(siteSettingsTable)
    .where(eq(siteSettingsTable.key, ANNOUNCEMENT_GROUPS_KEY))
    .limit(1);
  const inviteUrls = (setting?.value ?? "")
    .split(/\r?\n/)
    .map((url) => url.trim())
    .filter(Boolean);

  if (inviteUrls.length === 0) {
    logger.info({ movieId: movie.id }, "Movie announcement skipped because no WhatsApp groups are configured");
    return;
  }

  const message = buildWhatsAppMovieAnnouncement(movie);
  const sentGroupIds = new Set<string>();
  let sentCount = 0;

  for (const inviteUrl of inviteUrls) {
    const code = inviteCode(inviteUrl);
    if (!code) {
      logger.warn({ movieId: movie.id }, "Skipping invalid WhatsApp movie-announcement group link");
      continue;
    }

    try {
      const group = await wa.groupGetInviteInfo(code);
      if (!group.id || sentGroupIds.has(group.id)) continue;
      await wa.sendMessage(group.id, { text: message });
      sentGroupIds.add(group.id);
      sentCount += 1;
    } catch (err) {
      logger.warn({ err, movieId: movie.id }, "Could not send movie announcement to a WhatsApp group");
    }
  }

  if (sentCount > 0) {
    logger.info({ movieId: movie.id, groupsSent: sentCount }, "WhatsApp movie announcement sent");
  } else {
    logger.warn({ movieId: movie.id }, "Movie announcement was not delivered to any WhatsApp groups");
  }
}
