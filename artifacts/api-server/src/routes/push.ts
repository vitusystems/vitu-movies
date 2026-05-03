import { Router } from "express";
import webpush from "web-push";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { pushSubscriptionsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";

const VAPID_PUBLIC_KEY =
  process.env.VAPID_PUBLIC_KEY ||
  "BDV4w9V7iLrrPSm8g_qJgOUNpnffRBu1cQWP3-ORbjiGXoN8BSzhzWFqq55QPL3NPYNVn4KRZBq01lLefRqNrT0";
const VAPID_PRIVATE_KEY =
  process.env.VAPID_PRIVATE_KEY || "p2kczPJImFOW_j-PejJ3yF_-0tiKFLgBwS3duuomH_4";

webpush.setVapidDetails(
  "mailto:bitbyte790@gmail.com",
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY
);

const router = Router();

router.get("/vapid-public-key", (_req, res) => {
  res.json({ publicKey: VAPID_PUBLIC_KEY });
});

router.post("/subscribe", async (req, res) => {
  const { endpoint, keys } = req.body;
  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    return res.status(400).json({ error: "Invalid subscription object" });
  }

  const auth = getAuth(req);
  const clerkUserId = auth?.userId ?? null;

  try {
    await db
      .insert(pushSubscriptionsTable)
      .values({ endpoint, p256dh: keys.p256dh, auth: keys.auth, clerkUserId })
      .onConflictDoUpdate({
        target: pushSubscriptionsTable.endpoint,
        set: { p256dh: keys.p256dh, auth: keys.auth, clerkUserId },
      });
    return res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Failed to save push subscription");
    return res.status(500).json({ error: "Failed to save subscription" });
  }
});

router.delete("/unsubscribe", async (req, res) => {
  const { endpoint } = req.body;
  if (!endpoint) return res.status(400).json({ error: "Missing endpoint" });
  await db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.endpoint, endpoint));
  return res.json({ success: true });
});

router.post("/send", async (req, res) => {
  const adminToken = req.headers["x-admin-token"];
  if (adminToken !== "vitu-admin-token-2024-secure") {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { title, body, url } = req.body;
  if (!title) return res.status(400).json({ error: "title is required" });

  const payload = JSON.stringify({
    title: title || "Vitu Movies",
    body: body || "",
    url: url || "/",
    icon: "/icon-192.svg",
    badge: "/icon-192.svg",
  });

  const subscriptions = await db.select().from(pushSubscriptionsTable);
  let sent = 0;
  let failed = 0;

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload
        );
        sent++;
      } catch (err: any) {
        failed++;
        if (err.statusCode === 410 || err.statusCode === 404) {
          await db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.endpoint, sub.endpoint));
        } else {
          logger.error({ err }, "Push send failed");
        }
      }
    })
  );

  return res.json({ success: true, sent, failed, total: subscriptions.length });
});

export default router;
