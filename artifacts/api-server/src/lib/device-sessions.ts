import { getAuth } from "@clerk/express";
import type { RequestHandler } from "express";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, deviceSessionsTable, usersTable } from "@workspace/db";
import { deviceLimitForUser } from "./subscription-entitlements";
import { canAccessWhileRestricted, isUserAccessRestricted } from "./moderation-access";

export type DeviceSessionState = "active" | "blocked" | "revoked";

export async function touchDeviceSession(
  userId: number,
  clerkSessionId: string,
  userAgent: string | null,
  maxDevices: number | null,
): Promise<DeviceSessionState> {
  return db.transaction(async (tx) => {
    // Serialize registrations for one user so concurrent logins cannot exceed the plan cap.
    await tx.execute(sql`select pg_advisory_xact_lock(${userId})`);

    const now = new Date();
    const [existing] = await tx
      .select()
      .from(deviceSessionsTable)
      .where(eq(deviceSessionsTable.clerkSessionId, clerkSessionId))
      .limit(1);

    if (existing?.state === "revoked" || (existing && existing.userId !== userId)) return "revoked";

    const activeRows = await tx
      .select({ clerkSessionId: deviceSessionsTable.clerkSessionId })
      .from(deviceSessionsTable)
      .where(and(eq(deviceSessionsTable.userId, userId), eq(deviceSessionsTable.state, "active")))
      .orderBy(asc(deviceSessionsTable.createdAt), asc(deviceSessionsTable.id));

    if (maxDevices !== null && activeRows.length > maxDevices) {
      for (const excess of activeRows.slice(maxDevices)) {
        await tx
          .update(deviceSessionsTable)
          .set({ state: "blocked" })
          .where(eq(deviceSessionsTable.clerkSessionId, excess.clerkSessionId));
      }
    }

    let state: DeviceSessionState;
    if (maxDevices === null) {
      state = "active";
    } else if (existing?.state === "active") {
      const activeIndex = activeRows.findIndex((row) => row.clerkSessionId === clerkSessionId);
      state = activeIndex >= 0 && activeIndex < maxDevices ? "active" : "blocked";
    } else {
      state = activeRows.length < maxDevices ? "active" : "blocked";
    }

    if (!existing) {
      await tx.insert(deviceSessionsTable).values({
        clerkSessionId,
        userId,
        userAgent,
        state,
        lastSeenAt: now,
      });
    } else {
      const refreshAfter = now.getTime() - existing.lastSeenAt.getTime() >= 60_000;
      if (existing.state !== state || refreshAfter || existing.userAgent !== userAgent) {
        await tx
          .update(deviceSessionsTable)
          .set({ state, lastSeenAt: now, userAgent })
          .where(eq(deviceSessionsTable.clerkSessionId, clerkSessionId));
      }
    }

    return state;
  });
}

const DEVICE_MANAGEMENT_PATH = "/users/me/devices";

export const enforceAccountAccess: RequestHandler = async (req, res, next) => {
  const auth = getAuth(req);
  if (!auth?.userId) return next();

  // Keep authenticated support requests available to users who are blocked by
  // moderation or device limits so they can still contact the Vitu team.
  if (req.method === "POST" && req.path === "/help-requests") return next();

  try {
    const [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.clerkUserId, auth.userId))
      .limit(1);

    // Let the signed-in user finish their first profile sync before enforcing plan limits.
    if (!user) return next();

    if (isUserAccessRestricted(user.moderationStatus)) {
      if (canAccessWhileRestricted(req.method, req.path)) return next();
      const isBanned = user.moderationStatus === "banned";
      return res.status(403).json({
        error: isBanned
          ? "This Vitu account is banned and cannot use the service."
          : "This Vitu account is suspended and cannot use the service.",
        code: isBanned ? "USER_BANNED" : "USER_SUSPENDED",
        moderationStatus: user.moderationStatus,
        reason: user.moderationReason,
      });
    }

    if (user.requiresAndroidAppInstall) {
      const canSyncProfile =
        (req.path === "/users/me" && (req.method === "GET" || req.method === "PUT")) ||
        (req.path === "/users/me/app-install/verify" && req.method === "POST") ||
        (req.path === "/users/signin-event" && req.method === "POST");
      if (!canSyncProfile) {
        return res.status(403).json({
          error: "Sign in from the Vitu Movies Android app to continue.",
          code: "ANDROID_APP_INSTALL_REQUIRED",
        });
      }
    }

    if (!auth.sessionId) return next();

    const maxDevices = deviceLimitForUser(user);
    const state = await touchDeviceSession(
      user.id,
      auth.sessionId,
      req.get("user-agent") ?? null,
      maxDevices,
    );

    // Allow a revoked session to reach only its sign-out path and the read-only recovery view.
    if (state === "revoked") {
      const isLogout = req.method === "POST" && req.path === `${DEVICE_MANAGEMENT_PATH}/current/logout`;
      const isRecoveryRead = (req.method === "GET" && req.path === DEVICE_MANAGEMENT_PATH) ||
        (req.method === "GET" && req.path === "/users/me");
      if (isLogout || isRecoveryRead) return next();
      return res.status(403).json({
        error: "This device has been removed from your account.",
        code: "DEVICE_SESSION_REVOKED",
        maxDevices,
      });
    }

    // Keep account sync and device management reachable so a blocked user can recover access.
    if (
      req.path === "/users/me" ||
      req.path === DEVICE_MANAGEMENT_PATH ||
      req.path.startsWith(`${DEVICE_MANAGEMENT_PATH}/`)
    ) return next();
    if (state === "active") return next();

    return res.status(403).json({
      error: "Your plan's device limit has been reached.",
      code: "DEVICE_LIMIT_REACHED",
      maxDevices,
    });
  } catch (error) {
    return next(error);
  }
};