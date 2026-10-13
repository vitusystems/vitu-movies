import { useState, useEffect, useRef, useMemo } from "react";
import {
  getGetMostWatchedMoviesQueryKey,
  getGetFeaturedMoviesQueryKey,
  getListMoviesQueryKey,
  useGetFeaturedMovies,
  useGetMostWatchedMovies,
  useListGenres,
  useListMovies,
} from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { MovieCard } from "@/components/movie-card";
import { getMovieCardListClass } from "@/components/movie-card-layout";
import { GenreMovieRow, MovieRow } from "@/components/movie-row";
import { useNewMoviesBadge } from "@/components/install-banner";
// VJ filter buttons removed — VJ search is via the search input


import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { Eye, Heart, CreditCard, ChevronRight, Search, ChevronLeft, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function Home() {
  const { markAllSeen } = useNewMoviesBadge();
  const sharedQuery = new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
  useEffect(() => {
    const t = setTimeout(() => { markAllSeen(); }, 2000);
    return () => clearTimeout(t);
  }, [markAllSeen]);

  const [selectedGenre, setSelectedGenre] = useState<string | undefined>();
  const [searchInput, setSearchInput] = useState(sharedQuery);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [heroIndex, setHeroIndex] = useState(0);
  const heroTimerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const PAGE_SIZE = 50;
  const hasActiveFilter = !!debouncedSearch || !!selectedGenre;
  const browseRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sharedQuery) browseRef.current?.scrollIntoView({ behavior: "auto", block: "start" });
  }, [sharedQuery]);

  const { data: featuredMovies, isLoading: isLoadingFeatured } = useGetFeaturedMovies({
    query: {
      queryKey: getGetFeaturedMoviesQueryKey(),
      refetchInterval: 15_000,
      refetchIntervalInBackground: false,
      refetchOnMount: "always",
    },
  });
  const { data: genres } = useListGenres();
  const { data: mostWatchedMovies, isLoading: isLoadingMostWatched } = useGetMostWatchedMovies({
    query: {
      queryKey: getGetMostWatchedMoviesQueryKey(),
      refetchInterval: 60_000,
      refetchIntervalInBackground: false,
    },
  });
  const uniqueGenres = useMemo(() => {
    const seen = new Set<string>();
    return (genres ?? []).filter((genre) => {
      const normalized = genre.trim().toLocaleLowerCase();
      if (!normalized || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
  }, [genres]);
  const movieListParams = {
    genre: selectedGenre,
    search: debouncedSearch || undefined,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  };
  const { data: moviesData, isLoading: isLoadingMovies } = useListMovies(movieListParams, {
    query: {
      queryKey: getListMoviesQueryKey(movieListParams),
      enabled: hasActiveFilter,
      refetchInterval: 15_000,
      refetchIntervalInBackground: false,
      refetchOnMount: "always",
    },
  });

  const total = moviesData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const observedTotalRef = useRef<number | null>(null);

  useEffect(() => {
    const previousTotal = observedTotalRef.current;
    observedTotalRef.current = total;
    if (
      previousTotal !== null
      && total > previousTotal
      && !selectedGenre
      && !debouncedSearch
      && page > 1
    ) {
      setPage(1);
    }
  }, [total, selectedGenre, debouncedSearch, page]);

  // Reset to page 1 whenever a filter or search changes
  useEffect(() => {
    setPage(1);
  }, [selectedGenre, debouncedSearch]);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const goToPage = (p: number) => {
    const next = Math.min(Math.max(1, p), totalPages);
    setPage(next);
    if (browseRef.current) {
      browseRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Hero auto-scroll every 5s
  useEffect(() => {
    if (!featuredMovies || featuredMovies.length <= 1) return;
    heroTimerRef.current = setInterval(() => {
      setHeroIndex((i) => (i + 1) % featuredMovies.length);
    }, 5000);
    return () => clearInterval(heroTimerRef.current);
  }, [featuredMovies]);

  const heroMovies = featuredMovies ?? [];
  const heroMovie = heroMovies[heroIndex] ?? null;

  const goHero = (idx: number) => {
    setHeroIndex(idx);
    clearInterval(heroTimerRef.current);
    heroTimerRef.current = setInterval(() => {
      setHeroIndex((i) => (i + 1) % heroMovies.length);
    }, 5000);
  };

  return (
    <Layout>
      {/* Hero Section */}
      <section className="relative w-full h-[50svh] min-h-[320px] md:h-[72vh] md:min-h-[520px] flex items-end overflow-hidden">
        {isLoadingFeatured ? (
          <Skeleton className="absolute inset-0 w-full h-full bg-muted" />
        ) : heroMovie ? (
          <>
            <AnimatePresence mode="sync">
              <motion.div
                key={heroMovie.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.7 }}
                className="absolute inset-0 z-0"
              >
                <img
                  src={heroMovie.imageUrl}
                  alt={heroMovie.title}
                  className="w-full h-full object-cover object-top opacity-100 md:opacity-75"
                />
                <div className="absolute inset-0 hidden bg-gradient-to-t from-background via-background/50 to-transparent md:block" />
                <div className="absolute inset-0 hidden bg-gradient-to-r from-background/70 via-background/20 to-transparent md:block" />
                <div className="mobile-hero-blur pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[55%] md:hidden" />
              </motion.div>
            </AnimatePresence>

            <div className="container relative z-10 mx-auto px-4 md:px-8 pb-10 md:pb-16">
              <AnimatePresence mode="wait">
                <motion.div
                  key={heroMovie.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.5 }}
                  className="w-full max-w-2xl"
                >
                  <div className="flex flex-wrap gap-1.5 mb-2 text-[11px] md:gap-2 md:mb-4 md:text-sm font-medium">
                    <span className="bg-primary/20 text-primary px-1.5 py-0.5 rounded md:px-2 md:py-1">{heroMovie.year}</span>
                    <span className="bg-primary/20 text-primary px-1.5 py-0.5 rounded md:px-2 md:py-1">{heroMovie.rating}</span>
                    <span className="bg-primary/20 text-primary px-1.5 py-0.5 rounded md:px-2 md:py-1">{heroMovie.duration}</span>
                    {(heroMovie as any).vj && (
                      <span className="bg-white/10 text-white/80 px-1.5 py-0.5 rounded text-[10px] md:px-2 md:py-1 md:text-xs">VJ: {(heroMovie as any).vj}</span>
                    )}
                  </div>
                  <h1 className="text-2xl leading-tight sm:text-3xl md:text-7xl font-bold tracking-tighter mb-1 md:mb-4 text-white drop-shadow-lg line-clamp-2 md:line-clamp-none">
                    {heroMovie.title}
                  </h1>
                  <p className="text-sm leading-snug md:text-xl text-gray-200 mb-3 md:mb-8 line-clamp-2 md:line-clamp-3 drop-shadow">
                    {heroMovie.description}
                  </p>
                  <div className="flex gap-2 md:gap-4">
                    <Link href={`/movie/${heroMovie.id}`}>
                      <Button
                        size="lg"
                        aria-label={`${heroMovie.viewCount.toLocaleString()} views, ${heroMovie.likeCount.toLocaleString()} likes`}
                        className="h-10 px-3 md:h-11 md:px-8 gap-2 md:gap-5 text-xs md:text-sm shadow-[0_0_20px_rgba(74,222,128,0.3)]"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Eye size={17} className="h-3.5 w-3.5 md:h-[17px] md:w-[17px]" aria-hidden="true" />
                          {heroMovie.viewCount.toLocaleString()}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Heart size={17} className="h-3.5 w-3.5 md:h-[17px] md:w-[17px]" aria-hidden="true" />
                          {heroMovie.likeCount.toLocaleString()}
                        </span>
                      </Button>
                    </Link>
                    {!heroMovie.isFree && (
                      <Link href="/subscribe">
                        <Button size="lg" variant="outline" className="h-10 px-3 md:h-11 md:px-8 gap-1.5 md:gap-2 border-white/30 text-xs md:text-sm text-white hover:bg-white/10">
                          <CreditCard size={20} className="h-4 w-4 md:h-5 md:w-5" />
                          Subscribe
                        </Button>
                      </Link>
                    )}
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Hero indicators & navigation */}
            {heroMovies.length > 1 && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
                {heroMovies.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => goHero(i)}
                    className={`transition-all duration-300 rounded-full ${
                      i === heroIndex
                        ? "w-6 h-2 bg-primary"
                        : "w-2 h-2 bg-white/40 hover:bg-white/60"
                    }`}
                    aria-label={`Go to slide ${i + 1}`}
                  />
                ))}
              </div>
            )}

            {heroMovies.length > 1 && (
              <>
                <button
                  onClick={() => goHero((heroIndex - 1 + heroMovies.length) % heroMovies.length)}
                  className="absolute left-3 top-[38%] md:top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 flex items-center justify-center text-white hover:bg-black/60 transition-colors"
                >
                  <ChevronLeft size={20} />
                </button>
                <button
                  onClick={() => goHero((heroIndex + 1) % heroMovies.length)}
                  className="absolute right-3 top-[38%] md:top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 flex items-center justify-center text-white hover:bg-black/60 transition-colors"
                >
                  <ChevronRight size={20} />
                </button>
              </>
            )}
          </>
        ) : (
          <div className="absolute inset-0 bg-muted flex items-center justify-center">
            <p className="text-muted-foreground">No featured movies available</p>
          </div>
        )}
      </section>

      {/* Main Content */}
      <div className="container mx-auto px-4 md:px-8 pt-0 pb-12 space-y-16">
        <section ref={browseRef} className="scroll-mt-20">
          <div className="flex flex-col gap-5 mb-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <h2 className="text-xl md:text-3xl font-bold tracking-tight">Browse Library</h2>
              {/* Search */}
              <div className="relative w-full sm:w-72">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search by title, actor, year..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="pl-9 pr-9 bg-card border-border/50 h-9 text-sm"
                />
                {searchInput && (
                  <button
                    onClick={() => setSearchInput("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            {/* Genre Filter */}
            <div className="flex overflow-x-auto overflow-y-hidden pb-2 -mx-4 px-4 md:mx-0 md:px-0 hide-scrollbar gap-2 whitespace-nowrap">
              <Button
                variant={selectedGenre === undefined ? "default" : "outline"}
                onClick={() => { setSelectedGenre(undefined); }}
                size="sm"
                className={`flex-shrink-0 ${!selectedGenre ? "shadow-[0_0_10px_rgba(74,222,128,0.2)]" : "border-border/50 text-muted-foreground hover:text-white"}`}
              >
                All
              </Button>
              {genres?.map((genre) => (
                <Button
                  key={genre}
                  variant={selectedGenre === genre ? "default" : "outline"}
                  onClick={() => { setSelectedGenre(genre); }}
                  size="sm"
                  className={`flex-shrink-0 ${selectedGenre === genre ? "shadow-[0_0_10px_rgba(74,222,128,0.2)]" : "border-border/50 text-muted-foreground hover:text-white"}`}
                >
                  {genre}
                </Button>
              ))}
            </div>

            {hasActiveFilter && (
              <button
                onClick={() => { setSelectedGenre(undefined); setSearchInput(""); }}
                className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1 self-start"
              >
                <X size={12} /> Clear filters
              </button>
            )}
          </div>

          {hasActiveFilter ? isLoadingMovies ? (
            <div className={getMovieCardListClass("grid")}>
              {Array.from({ length: 10 }).map((_, i) => (
                <Skeleton key={i} className="aspect-[2/3] rounded-xl" />
              ))}
            </div>
          ) : moviesData?.movies && moviesData.movies.length > 0 ? (
            <>
              <div className={getMovieCardListClass("grid")}>
                {moviesData.movies.map((movie, index) => (
                  <MovieCard key={movie.id} movie={movie} index={index} />
                ))}
              </div>

              {totalPages > 1 && (
                <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <p className="text-sm text-muted-foreground">
                    Showing <span className="text-foreground font-medium">{(page - 1) * PAGE_SIZE + 1}</span>–
                    <span className="text-foreground font-medium">{Math.min(page * PAGE_SIZE, total)}</span>
                    {" "}of <span className="text-foreground font-medium">{total.toLocaleString()}</span> movies
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => goToPage(page - 1)}
                      disabled={page <= 1}
                      className="gap-1.5 border-border/50"
                    >
                      <ChevronLeft size={16} />
                      Previous
                    </Button>
                    <span className="text-sm text-muted-foreground tabular-nums px-2 min-w-[80px] text-center">
                      Page <span className="text-foreground font-semibold">{page}</span> of {totalPages}
                    </span>
                    <Button
                      size="sm"
                      onClick={() => goToPage(page + 1)}
                      disabled={page >= totalPages}
                      className="gap-1.5 shadow-[0_0_10px_rgba(74,222,128,0.2)]"
                    >
                      Next
                      <ChevronRight size={16} />
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-20 text-center border border-border/50 rounded-xl bg-card/50">
              <Search size={40} className="mx-auto mb-4 text-muted-foreground opacity-40" />
              <p className="text-muted-foreground text-lg">No movies found.</p>
              {hasActiveFilter && (
                <button
                  onClick={() => { setSelectedGenre(undefined); setSearchInput(""); }}
                  className="mt-3 text-sm text-primary hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-[2px]">
              {uniqueGenres.map((genre) => (
                <GenreMovieRow key={genre.trim().toLocaleLowerCase()} genre={genre} />
              ))}
              <MovieRow
                title="Most Watched"
                movies={mostWatchedMovies}
                isLoading={isLoadingMostWatched}
                rowId="most-watched"
              />
            </div>
          )}
        </section>

        {/* Subscription Banner */}
        <section className="relative overflow-hidden rounded-2xl border border-primary/20 bg-card">
          <div className="absolute inset-0 bg-primary/5" />
          <div className="absolute -top-24 -right-24 w-96 h-96 bg-primary/20 blur-[100px] rounded-full" />
          <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-primary/10 blur-[100px] rounded-full" />
          <div className="relative p-8 md:p-12 flex flex-col md:flex-row items-center justify-between gap-8 text-center md:text-left z-10">
            <div>
              <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-4 text-white">
                Unlock Premium African Cinema
              </h2>
              <p className="text-muted-foreground text-lg max-w-xl">
                Get unlimited access to our entire library. Pay conveniently with MTN MoMo or Airtel Money.
              </p>
            </div>
            <Link href="/subscribe">
              <Button size="lg" className="text-lg px-8 h-14 shadow-[0_0_20px_rgba(74,222,128,0.4)]">
                View Subscription Plans
                <ChevronRight className="ml-2" />
              </Button>
            </Link>
          </div>
        </section>
      </div>
    </Layout>
  );
}
