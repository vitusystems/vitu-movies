import type { Request } from "express";
import { isValidImageKey, keyFromPublicUrl, publicUrlFor } from "./wasabi";

function requestOrigin(req: Request): string | null {
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto === "https" || forwardedProto === "http"
    ? forwardedProto
    : req.protocol;
  const host = req.get("host")?.split(",")[0]?.trim();
  if (!host || /[\\/?#@\s]/.test(host)) return null;

  try {
    return new URL(`${protocol}://${host}`).origin;
  } catch {
    return null;
  }
}

export function imageUrlForClient(imageUrl: string | null | undefined, req: Request): string | null {
  if (!imageUrl) return imageUrl ?? null;
  const key = keyFromPublicUrl(imageUrl);
  if (!key || !isValidImageKey(key)) return imageUrl;

  const path = `/api/media/image?key=${encodeURIComponent(key)}`;
  const origin = requestOrigin(req);
  return origin ? `${origin}${path}` : path;
}

export function imageUrlForStorage(imageUrl: string | null | undefined, req: Request): string | null {
  if (!imageUrl) return imageUrl ?? null;

  const storedKey = keyFromPublicUrl(imageUrl);
  if (storedKey && isValidImageKey(storedKey)) return imageUrl;

  try {
    const origin = requestOrigin(req);
    const parsed = new URL(imageUrl, origin ?? "http://vitu.invalid");
    const isRelativeProxyPath = imageUrl.startsWith("/");
    if (
      parsed.pathname.endsWith("/api/media/image")
      && (isRelativeProxyPath || (origin !== null && parsed.origin === origin))
    ) {
      const proxyKey = parsed.searchParams.get("key");
      if (proxyKey && isValidImageKey(proxyKey)) return publicUrlFor(proxyKey);
    }
  } catch {
    // Keep caller-provided external image URLs unchanged.
  }

  return imageUrl;
}