export type MovieCardLayout = "grid" | "stacked" | "horizontal";

export function getMovieCardListClass(layout: MovieCardLayout): string {
  if (layout === "stacked") return "grid grid-cols-1 gap-4";
  if (layout === "horizontal") return "flex flex-col gap-3";
  return "grid grid-cols-2 gap-0 -mx-4 md:mx-0";
}