import type { Request } from "express";
import { isValidImageKey, keyFromPublicUrl } from "./wasabi";

export function imageUrlForClient(imageUrl: string | null | undefined, req: Request): string | null {
  if (!imageUrl) return imageUrl ?? null;
  const key = keyFromPublicUrl(imageUrl);
  if (!key || !isValidImageKey(key)) return imageUrl;

  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto === "https" || forwardedProto === "http"
    ? forwardedProto
    : req.protocol;
  const host = req.get("host")?.split(",")[0]?.trim();
  if (!host || /[\\/?#@\s]/.test(host)) return imageUrl;

  try {
    const origin = new URL(`${protocol}://${host}`).origin;
    return `${origin}/api/media/image?key=${encodeURIComponent(key)}`;
  } catch {
    return imageUrl;
  }
}