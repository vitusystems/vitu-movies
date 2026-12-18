import { useState, useEffect } from "react";
import { useAuth, useUser } from "@clerk/react";

const DOWNLOAD_ELIGIBLE_PLANS = new Set([
  "3days", "1week", "3weeks", "1month", "1year", "lifetime",
]);

function normalizePlan(plan: string): string | null {
  const normalized = plan.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  return [...DOWNLOAD_ELIGIBLE_PLANS]
    .sort((left, right) => right.length - left.length)
    .find((duration) => normalized === duration || normalized.startsWith(duration)) ?? null;
}

export function planAllowsOfflineDownloads(plan: string | null | undefined): boolean {
  return !!plan && DOWNLOAD_ELIGIBLE_PLANS.has(normalizePlan(plan) ?? "");
}

export interface UserSubscription {
  isSubscribed: boolean;
  plan: string | null;
  expiresAt: string | null;
  canDownload: boolean;
  isLoading: boolean;
}

export function useSubscription(): UserSubscription {
  const { getToken, isSignedIn } = useAuth();
  const { isLoaded } = useUser();
  const [data, setData] = useState<UserSubscription>({
    isSubscribed: false,
    plan: null,
    expiresAt: null,
    canDownload: false,
    isLoading: true,
  });

  const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setData({ isSubscribed: false, plan: null, expiresAt: null, canDownload: false, isLoading: false });
      return;
    }

    let cancelled = false;

    async function fetchSub() {
      try {
        const token = await getToken();
        if (!token) return;

        // Include any pending referral code captured before sign-in so the
        // first /users/me call carries it (avoids a race with UserSyncOnSignIn).
        let refCode: string | null = null;
        try { refCode = localStorage.getItem("vitu_pending_ref"); } catch {}
        const url = refCode
          ? `${basePath}/api/users/me?ref=${encodeURIComponent(refCode)}`
          : `${basePath}/api/users/me`;

        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error("Failed");
        const user = await res.json();
        if (cancelled) return;

        const isSubscribed = user.isSubscribed ?? false;
        const plan: string | null = user.subscriptionPlan ?? null;
        const expiresAt: string | null = user.subscriptionExpiresAt ?? null;

        const isExpired = expiresAt ? new Date(expiresAt) < new Date() : false;
        const activeSubscription = isSubscribed && !isExpired;
        const canDownload = activeSubscription && planAllowsOfflineDownloads(plan);

        setData({ isSubscribed: activeSubscription, plan, expiresAt, canDownload, isLoading: false });
      } catch {
        if (!cancelled) setData((prev) => ({ ...prev, isLoading: false }));
      }
    }

    fetchSub();
    return () => { cancelled = true; };
  }, [isLoaded, isSignedIn, getToken, basePath]);

  return data;
}
