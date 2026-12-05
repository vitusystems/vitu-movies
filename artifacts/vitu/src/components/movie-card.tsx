import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Eye, Heart } from "lucide-react";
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

      <div className="pointer-events-none absolute top-2 right-2 z-30 flex flex-col items-end gap-1.5 sm:top-3 sm:right-3">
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
        <Badge className="pointer-events-none absolute top-2 left-2 z-30 bg-red-500 text-white border-none font-bold animate-pulse sm:top-3 sm:left-3">
          NEW
        </Badge>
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
          className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm ${
            isGrid ? (theme ? "" : "text-gray-100") : "text-muted-foreground"
          }`}
        >
          <span className="inline-flex items-center gap-1" aria-label={`${movie.viewCount} views`}>
            <Eye size={14} aria-hidden="true" />
            {movie.viewCount.toLocaleString()}
          </span>
          <span className="inline-flex items-center gap-1" aria-label={`${movie.likeCount} likes`}>
            <Heart size={14} aria-hidden="true" />
            {movie.likeCount.toLocaleString()}
          </span>
        </div>

        <div
          className={`mt-1 flex flex-wrap items-center gap-x-2 text-[10px] sm:text-[11px] ${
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