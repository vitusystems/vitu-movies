export interface CurrentUserRecord {
  requiresAndroidAppInstall?: boolean;
  [key: string]: unknown;
}

type CachedCurrentUserRequest = {
  userId: string;
  promise: Promise<CurrentUserRecord | null>;
  settled: boolean;
  expiresAt: number;
};

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const CACHE_AFTER_RESPONSE_MS = 750;
let cachedRequest: CachedCurrentUserRequest | null = null;

function getPendingReferralCode(): string | null {
  try {
    const code = localStorage.getItem("vitu_pending_ref");
    return code && /^[A-Z0-9]{6,12}$/i.test(code) ? code.toUpperCase() : null;
  } catch {
    return null;
  }
}

export function getCurrentUserRecord(userId: string): Promise<CurrentUserRecord | null> {
  const now = Date.now();
  if (
    cachedRequest?.userId === userId
    && (!cachedRequest.settled || cachedRequest.expiresAt > now)
  ) {
    return cachedRequest.promise;
  }

  const referralCode = getPendingReferralCode();
  const url = referralCode
    ? `${basePath}/api/users/me?ref=${encodeURIComponent(referralCode)}`
    : `${basePath}/api/users/me`;

  const entry: CachedCurrentUserRequest = {
    userId,
    settled: false,
    expiresAt: Number.POSITIVE_INFINITY,
    promise: Promise.resolve(null),
  };

  entry.promise = fetch(url, {
    cache: "no-store",
    credentials: "same-origin",
  })
    .then(async (response) => {
      if (!response.ok) return null;
      const user = (await response.json()) as CurrentUserRecord;
      if (referralCode) {
        try {
          localStorage.removeItem("vitu_pending_ref");
        } catch {
          // Keep the account sync successful if local storage is unavailable.
        }
      }
      return user;
    })
    .catch(() => null)
    .finally(() => {
      entry.settled = true;
      entry.expiresAt = Date.now() + CACHE_AFTER_RESPONSE_MS;
    });

  cachedRequest = entry;
  return entry.promise;
}
