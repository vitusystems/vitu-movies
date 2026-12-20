import { inArray } from "drizzle-orm";
import { db, moviesTable, siteSettingsTable } from "@workspace/db";
import { getWhatsAppSocket } from "./whatsapp-session";
import { logger } from "./logger";
import { buildWhatsAppMovieAnnouncement } from "./whatsapp-movie-message";
import { isValidImageKey, keyFromPublicUrl } from "./wasabi";

const ANNOUNCEMENT_GROUPS_KEY = "whatsapp_movie_announcement_group_urls";
const ANNOUNCEMENT_CHANNELS_KEY = "whatsapp_movie_announcement_channel_urls";
const PRIMARY_CHANNEL_KEY = "whatsapp_channel_invite_url";
const PUBLIC_SITE_ORIGIN = "https://movies.vitusystems.com";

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

function channelInviteCode(inviteUrl: string): string | null {
  try {
    const url = new URL(inviteUrl);
    if (
      url.protocol !== "https:"
      || !["whatsapp.com", "www.whatsapp.com"].includes(url.hostname)
    ) return null;
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.length !== 2 || segments[0] !== "channel") return null;
    const code = segments[1];
    return /^[a-zA-Z0-9_-]+$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

function publicMovieImageUrl(imageUrl: string): string | null {
  const key = keyFromPublicUrl(imageUrl);
  if (key && isValidImageKey(key)) {
    const proxyUrl = new URL("/api/media/image", PUBLIC_SITE_ORIGIN);
    proxyUrl.searchParams.set("key", key);
    return proxyUrl.toString();
  }
  try {
    const url = new URL(imageUrl);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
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

  const settings = await db.select({
    key: siteSettingsTable.key,
    value: siteSettingsTable.value,
  })
    .from(siteSettingsTable)
    .where(inArray(siteSettingsTable.key, [
      ANNOUNCEMENT_GROUPS_KEY,
      ANNOUNCEMENT_CHANNELS_KEY,
      PRIMARY_CHANNEL_KEY,
    ]));
  const settingsByKey = new Map(settings.map(({ key, value }) => [key, value]));
  const groupInviteUrls = (settingsByKey.get(ANNOUNCEMENT_GROUPS_KEY) ?? "")
    .split(/\r?\n/)
    .map((url) => url.trim())
    .filter(Boolean);
  const channelInviteUrls = [
    settingsByKey.get(PRIMARY_CHANNEL_KEY) ?? "",
    settingsByKey.get(ANNOUNCEMENT_CHANNELS_KEY) ?? "",
  ].join("\n")
    .split(/\r?\n/)
    .map((url) => url.trim())
    .filter(Boolean)
    .filter((url, index, urls) => urls.indexOf(url) === index);

  if (groupInviteUrls.length === 0 && channelInviteUrls.length === 0) {
    logger.info({ movieId: movie.id }, "Movie announcement skipped because no WhatsApp targets are configured");
    return;
  }

  const imageUrl = publicMovieImageUrl(movie.imageUrl);
  const sentTargetIds = new Set<string>();
  let sentCount = 0;

  const sendAnnouncement = async (targetId: string, targetType: "group" | "channel") => {
    if (sentTargetIds.has(targetId)) return;
    const message = buildWhatsAppMovieAnnouncement(movie, undefined, targetType);
    const content = imageUrl
      ? { image: { url: imageUrl }, caption: message }
      : { text: message };
    await wa.sendMessage(targetId, content);
    sentTargetIds.add(targetId);
    sentCount += 1;
    logger.info({ movieId: movie.id, targetType }, "WhatsApp movie announcement sent");
  };

  for (const inviteUrl of groupInviteUrls) {
    const code = inviteCode(inviteUrl);
    if (!code) {
      logger.warn({ movieId: movie.id }, "Skipping invalid WhatsApp movie-announcement group link");
      continue;
    }

    try {
      const group = await wa.groupGetInviteInfo(code);
      if (!group.id) continue;
      await sendAnnouncement(group.id, "group");
    } catch (err) {
      logger.warn({ err, movieId: movie.id }, "Could not send movie announcement to a WhatsApp group");
    }
  }

  for (const inviteUrl of channelInviteUrls) {
    const code = channelInviteCode(inviteUrl);
    if (!code) {
      logger.warn({ movieId: movie.id }, "Skipping invalid WhatsApp movie-announcement channel link");
      continue;
    }

    try {
      const channel = await wa.newsletterMetadata("invite", code) as
        | (NonNullable<Awaited<ReturnType<typeof wa.newsletterMetadata>>> & {
          viewer_metadata?: { role?: string };
        })
        | null;
      const channelId = channel?.id?.endsWith("@newsletter")
        ? channel.id
        : channel?.id
          ? `${channel.id}@newsletter`
          : null;
      const role = channel?.viewer_metadata?.role;
      if (!channelId) {
        logger.warn({ movieId: movie.id }, "Could not resolve WhatsApp movie-announcement channel");
        continue;
      }
      if (role !== "ADMIN" && role !== "OWNER") {
        logger.warn(
          { movieId: movie.id, role: role ?? "unknown" },
          "Skipping WhatsApp channel because connected account is not a verified admin or owner",
        );
        continue;
      }
      await sendAnnouncement(channelId, "channel");
    } catch (err) {
      logger.warn({ err, movieId: movie.id }, "Could not send movie announcement to a WhatsApp channel");
    }
  }

  if (sentCount > 0) {
    logger.info({ movieId: movie.id, targetsSent: sentCount }, "WhatsApp movie announcement delivered");
  } else {
    logger.warn({ movieId: movie.id }, "Movie announcement was not delivered to any WhatsApp targets");
  }
}
