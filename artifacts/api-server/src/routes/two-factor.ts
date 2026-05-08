import { Router } from "express";
import { getAuth } from "@clerk/express";
import { clerkClient } from "@clerk/express";
import { issueTwoFactorCode, verifyTwoFactorCode, markSessionVerified, isSessionVerified } from "../lib/two-factor";

const router = Router();

// Naive in-memory rate limiter
const attempts = new Map<string, { count: number; resetAt: number }>();
function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const cur = attempts.get(key);
  if (!cur || cur.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  cur.count += 1;
  if (cur.count > max) return false;
  return true;
}

router.get("/status", (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId || !auth?.sessionId) return res.json({ verified: false });
  return res.json({ verified: isSessionVerified(auth.userId, auth.sessionId) });
});

router.post("/request", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Not signed in" });
  if (!rateLimit(`req:${auth.userId}`, 5, 60 * 1000)) {
    return res.status(429).json({ error: "Too many code requests. Please wait a minute." });
  }
  try {
    const user = await clerkClient.users.getUser(auth.userId);
    const email = user.primaryEmailAddress?.emailAddress
      || user.emailAddresses?.[0]?.emailAddress
      || null;
    if (!email) return res.status(400).json({ error: "No email on account" });
    await issueTwoFactorCode({
      clerkUserId: auth.userId,
      email,
      userName: [user.firstName, user.lastName].filter(Boolean).join(" ") || null,
    });
    return res.json({ success: true, sentTo: email.replace(/(.{2}).*(@.*)/, "$1***$2") });
  } catch (err) {
    req.log?.error?.({ err }, "2fa request failed");
    return res.status(500).json({ error: "Failed to send code" });
  }
});

router.post("/verify", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId || !auth?.sessionId) return res.status(401).json({ error: "Not signed in" });
  if (!rateLimit(`ver:${auth.userId}`, 10, 5 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many attempts. Please request a new code." });
  }
  const code = String(req.body?.code ?? "");
  const ok = await verifyTwoFactorCode({ clerkUserId: auth.userId, code });
  if (!ok) return res.status(400).json({ error: "Invalid or expired code" });
  markSessionVerified(auth.userId, auth.sessionId);
  return res.json({ success: true });
});

export default router;
