import webpush from "web-push";
import { db } from "@workspace/db";
import { pushSubscriptionsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";

const VAPID_PUBLIC_KEY =
  process.env.VAPID_PUBLIC_KEY ||
  "BDV4w9V7iLrrPSm8g_qJgOUNpnffRBu1cQWP3-ORbjiGXoN8BSzhzWFqq55QPL3NPYNVn4KRZBq01lLefRqNrT0";
const VAPID_PRIVATE_KEY =
  process.env.VAPID_PRIVATE_KEY || "p2kczPJImFOW_j-PejJ3yF_-0tiKFLgBwS3duuomH_4";

webpush.setVapidDetails("mailto:bitbyte790@gmail.com", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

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

export async function sendPushToAll(payload: PushPayload) {
  const subscriptions = await db.select().from(pushSubscriptionsTable);
  if (subscriptions.length === 0) {
    logger.info("sendPushToAll: no subscribers — skipping");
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
