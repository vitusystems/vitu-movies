const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export function encodeMovieShareToken(movieId: number): string {
  if (!Number.isSafeInteger(movieId) || movieId <= 0) {
    throw new Error("Movie ID must be a positive integer.");
  }

  return `v1_${btoa(String(movieId)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")}`;
}

export function decodeMovieShareToken(token: string): number | null {
  const match = /^v1_([A-Za-z0-9_-]+)$/.exec(token);
  if (!match) return null;

  try {
    const base64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
    if (!/^[1-9]\d*$/.test(decoded)) return null;
    const movieId = Number(decoded);
    return Number.isSafeInteger(movieId) ? movieId : null;
  } catch {
    return null;
  }
}

export function getMovieShareUrl(movieId: number): string {
  const token = encodeMovieShareToken(movieId);
  return new URL(`${basePath}/m/${token}`, window.location.origin).toString();
}
