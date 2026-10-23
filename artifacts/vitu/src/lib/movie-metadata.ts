export interface MovieMetadata {
  title?: string;
  description?: string;
  imageUrl?: string;
  genre?: string;
  year?: number;
  rating?: string;
  duration?: string;
  actors?: string;
  streamingDetails?: string;
}

function asText(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) {
    const values = value.map((item) => asText(item)).filter(Boolean);
    return values.length ? values.join(", ") : undefined;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const label = record.name ?? record.title ?? record.provider ?? record.service;
    const url = record.url;
    if (typeof label === "string" && typeof url === "string") return `${label} (${url})`;
    if (typeof label === "string") return label;
    try { return JSON.stringify(value); } catch { return undefined; }
  }
  return undefined;
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true;
  const octets = host.split(".").map(Number);
  if (octets.length === 4 && octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) {
    const [a, b] = octets;
    return a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 100 && b >= 64 && b <= 127);
  }
  return host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:");
}

export async function fetchMovieMetadata(lookupUrl: string, movieId: string): Promise<MovieMetadata> {
  const trimmedUrl = lookupUrl.trim();
  if (!trimmedUrl) throw new Error("Enter a metadata lookup URL.");
  let url: URL;
  try {
    url = new URL(trimmedUrl.replaceAll("{id}", encodeURIComponent(movieId.trim())));
  } catch {
    throw new Error("Enter a valid metadata lookup URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password || isPrivateHost(url.hostname)) {
    throw new Error("Metadata lookup URLs must use a public HTTPS address.");
  }
  if (movieId.trim() && !trimmedUrl.includes("{id}")) {
    url.searchParams.set("id", movieId.trim());
  }
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    credentials: "omit",
    redirect: "error",
  });
  if (!response.ok) throw new Error(`Metadata source returned ${response.status}.`);
  const contentType = response.headers.get("content-type") ?? "";
  if (!/application\/(json|[^;]+\+json)/i.test(contentType)) {
    throw new Error("Metadata URL must return JSON.");
  }
  const text = await response.text();
  if (text.length > 1_000_000) throw new Error("Metadata response is too large (maximum 1 MB).");
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error("Metadata source returned invalid JSON."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Metadata response must be a JSON object.");
  }
  const root = parsed as Record<string, unknown>;
  const nested = (root.movie ?? root.data ?? root) as Record<string, unknown>;
  if (!nested || typeof nested !== "object" || Array.isArray(nested)) {
    throw new Error("Metadata response must contain a movie object.");
  }
  const rawYear = nested.year ?? nested.releaseYear;
  const parsedYear = typeof rawYear === "number" ? rawYear
    : typeof rawYear === "string" && /^\d{4}$/.test(rawYear) ? Number(rawYear) : undefined;
  const year = parsedYear && parsedYear >= 1888 && parsedYear <= 2100 ? parsedYear : undefined;
  const rawDuration = nested.duration ?? nested.runtime;
  const duration = typeof rawDuration === "number" ? `${rawDuration} min` : asText(rawDuration);
  return {
    title: asText(nested.title),
    description: asText(nested.description ?? nested.overview ?? nested.synopsis),
    imageUrl: asText(nested.imageUrl ?? nested.posterUrl ?? nested.poster),
    genre: asText(nested.genre ?? nested.genres),
    year,
    rating: asText(nested.rating ?? nested.certification),
    duration,
    actors: asText(nested.actors ?? nested.cast),
    streamingDetails: asText(nested.streamingDetails ?? nested.streaming ?? nested.providers),
  };
}
