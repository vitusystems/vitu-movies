import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";
import type { Movie } from "@workspace/api-client-react";
import type { MovieCardLayout } from "@/components/movie-card-layout";
import type { MovieCategoryTheme } from "@/components/movie-category-theme";

export function MovieCard({
  movie,
  index,
  layout = "grid",
  compactCorners = false,
  theme,
}: {
  movie: Movie;
  index: number;
  layout?: MovieCardLayout;
  compactCorners?: boolean;
  theme?: MovieCategoryTheme;
}) {
  const isGrid = layout === "grid";
  const isStacked = layout === "stacked";
  const isNew = movie.createdAt
    ? Date.now() - new Date(movie.createdAt).getTime() < 2 * 24 * 60 * 60 * 1000
      && Date.now() - new Date(movie.createdAt).getTime() >= 0
    : false;

  const cardClassName = isGrid
    ? `aspect-[2/3] ${compactCorners ? "rounded-[1px]" : "rounded-none md:rounded-xl"}`
    : isStacked
      ? "flex flex-col rounded-xl"
      : "flex rounded-xl";

  const imageClassName = isGrid
    ? "absolute inset-0"
    : isStacked
      ? "relative aspect-[2/3] w-full shrink-0"
      : "relative aspect-[2/3] w-[34%] min-w-[104px] max-w-[180px] shrink-0";

  const detailsClassName = isGrid
    ? "absolute bottom-0 left-0 z-20 w-full p-2.5 text-white pointer-events-none sm:p-3"
    : isStacked
      ? "relative z-20 p-4 pointer-events-none"
      : "relative z-20 min-w-0 flex-1 p-3 pointer-events-none sm:p-4";

  return (
    <motion.article
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min(index, 10) * 0.03 }}
      whileHover={{ y: -5 }}
      className={`group relative overflow-hidden border border-border bg-card shadow-md transition-shadow hover:shadow-lg ${cardClassName}`}
      style={theme ? { borderColor: theme.accentColor } : undefined}
    >
      <Link href={`/movie/${movie.id}`} className="absolute inset-0 z-10 w-full h-full">
        <span className="sr-only">Watch {movie.title}</span>
      </Link>

      <div className={`${imageClassName} overflow-hidden`}>
        <img
          src={movie.imageUrl}
          alt={movie.title}
          className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
          loading="lazy"
        />
      </div>

      {isGrid && (
        <div
          className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent"
          style={theme ? {
            backgroundImage: `linear-gradient(to top, ${theme.backgroundColor}ee 0%, ${theme.backgroundColor}a8 42%, transparent 100%)`,
          } : undefined}
        />
      )}

      <div className={`pointer-events-none absolute top-2 right-2 z-30 flex flex-col items-end gap-1.5 sm:top-3 sm:right-3 ${isNew ? "christmas-new-movie-badges" : ""}`}>
        {movie.isSeries && (
          <Badge className="bg-purple-600 text-white border-none font-bold tracking-wide shadow-[0_0_10px_rgba(168,85,247,0.5)]">
            SERIE
          </Badge>
        )}
        {movie.isFree && (
          <Badge className="bg-primary text-primary-foreground border-none font-bold">
            FREE
          </Badge>
        )}
      </div>

      {isNew && (
        <>
          <Badge className="pointer-events-none absolute top-2 left-2 z-30 bg-red-500 text-white border-none font-bold animate-pulse sm:top-3 sm:left-3">
            NEW
          </Badge>
          <svg
            viewBox="0 0 48 40"
            aria-hidden="true"
            className="christmas-movie-hat pointer-events-none absolute right-1 top-1 z-40 h-9 w-10 -rotate-12 drop-shadow-md sm:right-2 sm:top-2 sm:h-11 sm:w-12"
            data-testid={`christmas-hat-${movie.id}`}
          >
            <path d="M7 27C12 15 21 6 34 4c3-.5 6 1 7 4 1 3-1 6-4 7-2 1-4 0-5-2-3 6-6 12-8 18L7 27Z" fill="#C92637" />
            <path d="M7 26c8-4 22-4 34 2l-2 7c-10-4-22-4-31 0l-3-6c0-1 1-2 2-3Z" fill="#F7F1E4" />
            <circle cx="40" cy="7" r="4.5" fill="#FFFDF7" />
            <path d="M11 28c8-3 18-3 27 0" fill="none" stroke="#D5A642" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </>
      )}

      <div className={detailsClassName} style={theme ? { color: theme.textColor } : undefined}>
        <h4
          className={`mb-1 line-clamp-2 font-bold ${
            isGrid
              ? `text-xs sm:text-sm ${theme ? "" : "text-white"}`
              : "text-base text-foreground sm:text-lg"
          }`}
        >
          {movie.title}
        </h4>

        <div
          className={`mt-1 flex flex-nowrap items-center gap-x-1 whitespace-nowrap text-[9px] sm:gap-x-2 sm:text-[11px] ${
            isGrid
              ? (theme ? "" : "text-gray-200")
              : "text-muted-foreground"
          }`}
        >
          <span>{movie.year}</span>
          <span aria-hidden="true">•</span>
          <span>{movie.duration}</span>
          <span aria-hidden="true">•</span>
          <span className="rounded border border-current px-1">{movie.rating}</span>
        </div>
        {movie.vj && (
          <p className={`mt-1 truncate text-[10px] font-medium sm:text-[11px] ${
            isGrid ? (theme ? "" : "text-gray-100") : "text-muted-foreground"
          }`}>
            VJ: {movie.vj}
          </p>
        )}
      </div>
    </motion.article>
  );
}