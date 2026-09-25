import { useState } from "react";
import { ChevronLeft, ChevronRight, Film, Languages } from "lucide-react";
import { useListMovies } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { MovieCard } from "@/components/movie-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type CollectionKind = "translated" | "clear-copies";
const PAGE_SIZE = 15;

export default function MovieCollectionPage({ kind }: { kind: CollectionKind }) {
  const isClearCopy = kind === "clear-copies";
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useListMovies({
    isClearCopy,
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
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/30 bg-primary/10">
            <CategoryIcon size={21} className="text-primary" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: PAGE_SIZE }).map((_, index) => (
              <Skeleton key={index} className="aspect-[2/3] rounded-xl" />
            ))}
          </div>
        ) : isError ? (
          <div className="rounded-xl border border-border/50 bg-card/50 py-16 text-center">
            <p className="text-muted-foreground">Couldn’t load these movies.</p>
            <Button onClick={() => void refetch()} className="mt-4">Try again</Button>
          </div>
        ) : movies.length > 0 ? (
          <>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 lg:grid-cols-4 xl:grid-cols-5">
              {movies.map((movie, index) => (
                <MovieCard key={movie.id} movie={movie} index={index} />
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
            <p className="text-muted-foreground">No {title.toLowerCase()} movies yet.</p>
          </div>
        )}
      </section>
    </Layout>
  );
}