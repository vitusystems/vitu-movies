const MAX_PREVIEW_DESCRIPTION_LENGTH = 160;
const PREVIEW_ELLIPSIS = ".....";

export function movieDescriptionPreview(description: string | null | undefined): string {
  const normalized = (description ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (normalized.length <= MAX_PREVIEW_DESCRIPTION_LENGTH) return normalized;

  const excerptLimit = MAX_PREVIEW_DESCRIPTION_LENGTH - PREVIEW_ELLIPSIS.length;
  const excerpt = normalized.slice(0, excerptLimit);
  const lastWordBoundary = excerpt.lastIndexOf(" ");
  const readableExcerpt = lastWordBoundary >= excerptLimit - 24
    ? excerpt.slice(0, lastWordBoundary)
    : excerpt;

  return `${readableExcerpt.trimEnd()}${PREVIEW_ELLIPSIS}`;
}
