import webpush from "web-push";
import { db } from "@workspace/db";
import { pushSubscriptionsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const pushConfigured = Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);

if (pushConfigured && VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails("mailto:bitbyte790@gmail.com", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
} else {
  logger.warn("VAPID keys not configured — push notifications disabled");
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  /** Large preview image (e.g. movie poster). Must be an https URL. */
  image?: string | null;
  /** Per-notification tag — different tags stack as separate alerts. */
  tag?: string;
  /** Custom data echoed back on click. */
  data?: Record<string, unknown>;
  /** Optional notification action buttons. */
  actions?: Array<{ action: string; title: string; icon?: string }>;
}

async function sendPushToSubscriptions(
  subscriptions: Array<{ endpoint: string; p256dh: string; auth: string }>,
  payload: PushPayload,
) {
  if (!pushConfigured) return { sent: 0, failed: 0, total: 0 };
  if (subscriptions.length === 0) {
    logger.info("Push skipped: no subscribers");
    return { sent: 0, failed: 0, total: 0 };
  }

  const payloadStr = JSON.stringify({
    ...payload,
    icon: "/icon-192.svg",
    badge: "/icon-192.svg",
    timestamp: Date.now(),
  });

  let sent = 0;
  let failed = 0;

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payloadStr,
          { TTL: 60 * 60 * 24, urgency: "high" }
        );
        sent++;
      } catch (err: any) {
        failed++;
        if (err.statusCode === 410 || err.statusCode === 404) {
          // Subscription expired — clean it up
          await db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.endpoint, sub.endpoint));
        } else {
          logger.error({ err: err?.message ?? err, statusCode: err?.statusCode }, "Push send failed");
        }
      }
    })
  );

  logger.info({ sent, failed, total: subscriptions.length, title: payload.title }, "Push broadcast complete");
  return { sent, failed, total: subscriptions.length };
}

export async function sendPushToAll(payload: PushPayload) {
  const subscriptions = await db.select().from(pushSubscriptionsTable);
  return sendPushToSubscriptions(subscriptions, payload);
}

export async function sendPushToAllExcept(clerkUserIds: string[], payload: PushPayload) {
  const excludedUsers = new Set(clerkUserIds);
  const subscriptions = await db.select().from(pushSubscriptionsTable);
  return sendPushToSubscriptions(
    subscriptions.filter((subscription) =>
      !subscription.clerkUserId || !excludedUsers.has(subscription.clerkUserId),
    ),
    payload,
  );
}

export async function sendPushToUser(clerkUserId: string, payload: PushPayload) {
  const subscriptions = await db
    .select()
    .from(pushSubscriptionsTable)
    .where(eq(pushSubscriptionsTable.clerkUserId, clerkUserId));
  return sendPushToSubscriptions(subscriptions, payload);
}
