import type { User } from "@workspace/db";

const PLAN_DAYS: Record<string, number> = {
  "4hours": 1 / 6,
  "1day": 1,
  "3days": 3,
  "1week": 7,
  "3weeks": 21,
  "1month": 30,
  "1year": 365,
  lifetime: 0,
};

const WEEKLY_PLANS = new Set(["1week", "3weeks"]);
const UNLIMITED_PLANS = new Set(["1month", "1year", "lifetime"]);
const OFFLINE_DOWNLOAD_PLANS = new Set(["3days", "1week", "3weeks", "1month", "1year", "lifetime"]);

export function normalizePlanDuration(plan: string | null | undefined): string | null {
  if (!plan) return null;
  const normalized = plan.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  return Object.keys(PLAN_DAYS)
    .sort((left, right) => right.length - left.length)
    .find((duration) => normalized === duration || normalized.startsWith(duration)) ?? null;
}

export function getPlanDurationDays(plan: string | null | undefined): number | undefined {
  const duration = normalizePlanDuration(plan);
  return duration ? PLAN_DAYS[duration] : undefined;
}

export function canDownloadWithPlan(plan: string | null | undefined): boolean {
  return OFFLINE_DOWNLOAD_PLANS.has(normalizePlanDuration(plan) ?? "");
}

export function downloadLimitForUser(user: Pick<User, "subscriptionPlan" | "subscriptionSource">): number | null {
  const duration = normalizePlanDuration(user.subscriptionPlan);
  return duration && OFFLINE_DOWNLOAD_PLANS.has(duration) ? null : 0;
}

export function subscriptionPeriodStartedAt(
  user: Pick<User, "subscriptionPlan" | "subscriptionStartedAt" | "subscriptionExpiresAt" | "createdAt">,
): Date {
  if (user.subscriptionStartedAt) return user.subscriptionStartedAt;
  const days = getPlanDurationDays(user.subscriptionPlan);
  if (user.subscriptionExpiresAt && days && days > 0) {
    return new Date(user.subscriptionExpiresAt.getTime() - days * 86_400_000);
  }
  return user.createdAt;
}

export function isSubscriptionActive(
  user: Pick<User, "isSubscribed" | "subscriptionPlan" | "subscriptionExpiresAt">,
  now = new Date(),
): boolean {
  const plan = normalizePlanDuration(user.subscriptionPlan);
  return user.isSubscribed && (plan === "lifetime" || !user.subscriptionExpiresAt || user.subscriptionExpiresAt > now);
}

export function canEarnVjWatchHours(
  movieIsFree: boolean,
  user: Pick<User, "isSubscribed" | "subscriptionPlan" | "subscriptionExpiresAt"> | null | undefined,
  intervalStart: Date,
  intervalEnd: Date,
): boolean {
  return !movieIsFree
    && !!user
    && isSubscriptionActive(user, intervalStart)
    && isSubscriptionActive(user, intervalEnd);
}

export function deviceLimitForUser(
  user: Pick<User, "isSubscribed" | "subscriptionPlan" | "subscriptionExpiresAt">,
  now = new Date(),
): number | null {
  const plan = normalizePlanDuration(user.subscriptionPlan);
  if (!isSubscriptionActive(user, now)) return 2;
  if (plan && UNLIMITED_PLANS.has(plan)) return null;
  if (plan && WEEKLY_PLANS.has(plan)) return 4;
  return 2;
}