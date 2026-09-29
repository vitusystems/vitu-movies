export type MovieCardLayout = "grid" | "stacked" | "horizontal";

const MOVIE_CARD_LAYOUT_KEY = "vitu_movie_card_layout";

export function getSavedMovieCardLayout(): MovieCardLayout {
  if (typeof window === "undefined") return "grid";
  try {
    const saved = window.localStorage.getItem(MOVIE_CARD_LAYOUT_KEY);
    if (saved === "stacked" || saved === "horizontal" || saved === "grid") return saved;
  } catch {
    // Use the default layout when browser storage is unavailable.
  }
  return "grid";
}

export function saveMovieCardLayout(layout: MovieCardLayout): void {
  try {
    window.localStorage.setItem(MOVIE_CARD_LAYOUT_KEY, layout);
  } catch {
    // The selected layout still works for the current session without persistence.
  }
}

export function getMovieCardListClass(layout: MovieCardLayout): string {
  if (layout === "stacked") return "grid grid-cols-1 gap-4";
  if (layout === "horizontal") return "flex flex-col gap-3";
  return "grid grid-cols-2 gap-0 -mx-4 md:mx-0";
}