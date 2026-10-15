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

export interface MovieShareMetadata {
  id: number;
  title: string;
  description: string;
  imageUrl: string;
  rating: string;
  duration: string;
  year: number;
}

export function formatMovieShareText(movie: MovieShareMetadata): string {
  const url = getMovieShareUrl(movie.id);
  return [
    movie.title,
    movie.description,
    `Rating: ${movie.rating}`,
    `Duration: ${movie.duration}`,
    `Release date: ${movie.year}`,
    `Poster: ${movie.imageUrl}`,
    `Watch: ${url}`,
  ].filter(Boolean).join("\n");
}

export async function shareMovieMetadata(
  movie: MovieShareMetadata,
): Promise<"shared" | "copied" | { manualText: string }> {
  const url = getMovieShareUrl(movie.id);
  const text = formatMovieShareText(movie);

  if (navigator.share) {
    let posterFile: File | undefined;
    const canShare = (navigator as { canShare?: (data?: ShareData) => boolean }).canShare?.bind(navigator);
    if (canShare && movie.imageUrl) {
      try {
        const response = await fetch(movie.imageUrl);
        if (response.ok) {
          const blob = await response.blob();
          if (blob.type.startsWith("image/")) {
            posterFile = new File([blob], `${movie.title.replace(/[^\w-]+/g, "-")}-poster`, {
              type: blob.type,
            });
          }
        }
      } catch {
        // Some poster hosts block cross-origin reads; the poster URL remains in the shared text.
      }
    }

    const shareData: ShareData = { title: movie.title, text, url };
    if (posterFile && canShare?.({ files: [posterFile] })) {
      shareData.files = [posterFile];
      try {
        await navigator.share(shareData);
        return "shared";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") throw error;
        // A browser may reject sharing files while still allowing a regular link share.
      }
    }

    try {
      await navigator.share({ title: movie.title, text, url });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      // Continue with clipboard/manual copy when the browser blocks its share sheet.
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return { manualText: text };
  }
}
