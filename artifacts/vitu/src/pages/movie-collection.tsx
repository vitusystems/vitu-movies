import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Film, Languages, Search, X } from "lucide-react";
import { useListMovies } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { MovieCard } from "@/components/movie-card";
import { MovieCardLayoutToggle } from "@/components/movie-card-layout-toggle";
import {
  getMovieCardListClass,
  getSavedMovieCardLayout,
  saveMovieCardLayout,
  type MovieCardLayout,
} from "@/components/movie-card-layout";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type CollectionKind = "translated" | "clear-copies";
const PAGE_SIZE = 50;

export default function MovieCollectionPage({ kind }: { kind: CollectionKind }) {
  const isClearCopy = kind === "clear-copies";
  const [page, setPage] = useState(1);
  const [cardLayout, setCardLayout] = useState<MovieCardLayout>(getSavedMovieCardLayout);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    saveMovieCardLayout(cardLayout);
  }, [cardLayout]);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isError, refetch } = useListMovies({
    isClearCopy,
    search: search || undefined,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  const movies = data?.movies ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const title = isClearCopy ? "Clear copies" : "Translated";
  const description = isClearCopy
    ? "Movies without VJ translation."
    : "Movies with VJ translation.";
  const CategoryIcon = isClearCopy ? Film : Languages;

  return (
    <Layout>
      <section className="container mx-auto w-full max-w-screen-2xl px-4 py-8 md:px-8 md:py-12">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/30 bg-primary/10">
              <CategoryIcon size={21} className="text-primary" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            </div>
          </div>
          <MovieCardLayoutToggle value={cardLayout} onChange={setCardLayout} />
        </div>

        <div className="relative mb-6 max-w-xl">
          <Search
            size={17}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(1);
            }}
            placeholder={`Search ${title.toLowerCase()} movies`}
            aria-label={`Search ${title.toLowerCase()} movies`}
            data-testid="input-movie-collection-search"
            className="h-11 w-full rounded-lg border border-border/60 bg-card pl-10 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
          {searchInput && (
            <button
              type="button"
              aria-label="Clear search"
              data-testid="button-clear-movie-search"
              onClick={() => {
                setSearchInput("");
                setPage(1);
              }}
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>

        {isLoading ? (
          <div className={getMovieCardListClass(cardLayout)}>
            {Array.from({ length: 10 }).map((_, index) => (
              <Skeleton
                key={index}
                className={cardLayout === "horizontal" ? "h-36 rounded-xl" : "aspect-[2/3] rounded-xl"}
              />
            ))}
          </div>
        ) : isError ? (
          <div className="rounded-xl border border-border/50 bg-card/50 py-16 text-center">
            <p className="text-muted-foreground">Couldn’t load these movies.</p>
            <Button onClick={() => void refetch()} className="mt-4">Try again</Button>
          </div>
        ) : movies.length > 0 ? (
          <>
            <div className={getMovieCardListClass(cardLayout)}>
              {movies.map((movie, index) => (
                <MovieCard key={movie.id} movie={movie} index={index} layout={cardLayout} />
              ))}
            </div>
            {totalPages > 1 && (
              <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
                <p className="text-sm text-muted-foreground">
                  Showing {(page - 1) * PAGE_SIZE + 1}–
                  {Math.min(page * PAGE_SIZE, total)} of {total.toLocaleString()} movies
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    disabled={page === 1}
                    aria-label="Previous page"
                  >
                    <ChevronLeft size={16} />
                    Previous
                  </Button>
                  <span className="px-2 text-sm text-muted-foreground">
                    Page {page} of {totalPages}
                  </span>
                  <Button
                    size="sm"
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                    disabled={page === totalPages}
                    aria-label="Next page"
                  >
                    Next
                    <ChevronRight size={16} />
                  </Button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="rounded-xl border border-border/50 bg-card/50 py-16 text-center">
            <CategoryIcon size={36} className="mx-auto mb-3 text-muted-foreground/50" aria-hidden="true" />
            <p className="text-muted-foreground">
              {search
                ? `No ${title.toLowerCase()} movies match “${search}”.`
                : `No ${title.toLowerCase()} movies yet.`}
            </p>
          </div>
        )}
      </section>
    </Layout>
  );
}