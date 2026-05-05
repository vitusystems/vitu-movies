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

export async function sendPushToAll(payload: { title: string; body: string; url: string }) {
  const subscriptions = await db.select().from(pushSubscriptionsTable);
  if (subscriptions.length === 0) return;

  const payloadStr = JSON.stringify({
    ...payload,
    icon: "/icon-192.svg",
    badge: "/icon-192.svg",
  });

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payloadStr
        );
      } catch (err: any) {
        if (err.statusCode === 410 || err.statusCode === 404) {
          await db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.endpoint, sub.endpoint));
        } else {
          logger.error({ err }, "Push send failed");
        }
      }
    })
  );
}
