export type MovieCardLayout = "grid" | "stacked" | "horizontal";

export function getMovieCardListClass(layout: MovieCardLayout): string {
  if (layout === "stacked") return "grid grid-cols-1 gap-4";
  if (layout === "horizontal") return "flex flex-col gap-3";
  return "movie-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-0 md:gap-3 xl:gap-4 -mx-4 md:mx-0";
}