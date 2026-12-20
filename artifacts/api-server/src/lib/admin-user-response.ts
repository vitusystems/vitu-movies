import type { usersTable } from "@workspace/db";

type AdminUserResponseSource = Pick<
  typeof usersTable.$inferSelect,
  | "id"
  | "phone"
  | "name"
  | "email"
  | "avatarUrl"
  | "isSubscribed"
  | "subscriptionPlan"
  | "subscriptionExpiresAt"
  | "moderationStatus"
  | "moderationReason"
  | "moderationUpdatedAt"
  | "clerkUserId"
  | "requiresAndroidAppInstall"
  | "createdAt"
  | "lastSeenAt"
>;

export function formatAdminUser(user: AdminUserResponseSource) {
  return {
    id: user.id,
    phone: user.phone ?? null,
    name: user.name,
    email: user.email ?? null,
    avatarUrl: user.avatarUrl ?? null,
    isSubscribed: user.isSubscribed,
    subscriptionPlan: user.subscriptionPlan ?? null,
    subscriptionExpiresAt: user.subscriptionExpiresAt ? user.subscriptionExpiresAt.toISOString() : null,
    moderationStatus: user.moderationStatus,
    moderationReason: user.moderationReason ?? null,
    moderationUpdatedAt: user.moderationUpdatedAt ? user.moderationUpdatedAt.toISOString() : null,
    canEnforceModeration: Boolean(user.clerkUserId),
    requiresAndroidAppInstall: user.requiresAndroidAppInstall,
    createdAt: user.createdAt.toISOString(),
    lastSeenAt: user.lastSeenAt ? user.lastSeenAt.toISOString() : null,
  };
}
