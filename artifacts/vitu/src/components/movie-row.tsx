import { useRef } from "react";
import {
  getListMoviesQueryKey,
  useListMovies,
  type Movie,
} from "@workspace/api-client-react";
import { MovieCard } from "@/components/movie-card";
import { Skeleton } from "@/components/ui/skeleton";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { MovieCategoryTheme } from "@/components/movie-category-theme";
import { normalizeMovieCategory } from "@/components/movie-category-theme";

export function MovieRow({
  title,
  movies,
  isLoading = false,
  rowId,
  theme,
}: {
  title: string;
  movies?: Movie[];
  isLoading?: boolean;
  rowId: string;
  theme?: MovieCategoryTheme;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const move = (direction: -1 | 1) => {
    listRef.current?.scrollBy({ left: direction * 640, behavior: "smooth" });
  };

  if (!isLoading && (!movies || movies.length === 0)) return null;

  return (
    <section
      className={`space-y-3 ${theme ? "rounded-xl border p-3 sm:p-4" : ""}`}
      style={theme ? {
        backgroundColor: theme.backgroundColor,
        borderColor: theme.accentColor,
        color: theme.textColor,
      } : undefined}
      aria-label={title}
      data-testid={`movie-row-${rowId}`}
    >
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-bold tracking-tight sm:text-xl">{title}</h2>
        <div className="hidden items-center gap-2 sm:flex">
          <button
            type="button"
            onClick={() => move(-1)}
            className="grid size-9 place-items-center rounded-full border border-border bg-card text-foreground transition hover:bg-muted"
            style={theme ? { borderColor: theme.accentColor, backgroundColor: theme.backgroundColor, color: theme.textColor } : undefined}
            aria-label={`Scroll ${title} left`}
            data-testid={`button-scroll-left-${rowId}`}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            onClick={() => move(1)}
            className="grid size-9 place-items-center rounded-full border border-border bg-card text-foreground transition hover:bg-muted"
            style={theme ? { borderColor: theme.accentColor, backgroundColor: theme.backgroundColor, color: theme.textColor } : undefined}
            aria-label={`Scroll ${title} right`}
            data-testid={`button-scroll-right-${rowId}`}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div
        ref={listRef}
        className="-mx-4 flex snap-x snap-mandatory gap-px overflow-x-auto px-4 pb-0 scrollbar-thin md:mx-0 md:px-0"
        data-testid={`movie-list-${rowId}`}
      >
        {isLoading
          ? Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="aspect-[2/3] w-[148px] shrink-0 rounded-xl sm:w-[168px] md:w-[190px]" />
            ))
          : movies?.map((movie, index) => (
              <div key={movie.id} className="w-[148px] shrink-0 snap-start sm:w-[168px] md:w-[190px]">
                <MovieCard movie={movie} index={index} compactCorners theme={theme} />
              </div>
            ))}
      </div>
    </section>
  );
}

export function GenreMovieRow({ genre, theme }: { genre: string; theme?: MovieCategoryTheme }) {
  const params = { genre, limit: 20, offset: 0 };
  const { data, isLoading } = useListMovies(params, {
    query: {
      queryKey: getListMoviesQueryKey(params),
      staleTime: 60_000,
    },
  });
  const rowId = `genre-${normalizeMovieCategory(genre).replace(/[^a-z0-9]+/g, "-")}`;

  return <MovieRow title={genre} movies={data?.movies} isLoading={isLoading} rowId={rowId} theme={theme} />;
}
