import { useState, useEffect } from "react";
import { useRoute, Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetFeaturedMoviesQueryKey,
  getGetMovieQueryKey,
  getGetRelatedMoviesQueryKey,
  getListMoviesQueryKey,
  useGetMovie,
  useGetRelatedMovies,
  useIncrementMovieView,
  useRecordMovieDownload,
} from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { VideoPlayer } from "@/components/video-player";
import { CommentsSection } from "@/components/comments-section";
import { MovieCard } from "@/components/movie-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { AlertCircle, Lock, ChevronDown, ChevronUp, Play, Heart, Download, Crown, SkipBack, SkipForward, Share2 } from "lucide-react";
import { useUser, useAuth } from "@clerk/react";
import { cn } from "@/lib/utils";
import { useSubscription } from "@/hooks/use-subscription";
import { getOrCreateDeviceId } from "@/lib/device-id";
import { useToast } from "@/hooks/use-toast";
import { decodeMovieShareToken, getMovieShareUrl } from "@/lib/movie-sharing";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

interface Episode { ep: number; title: string; url: string; playbackUrl?: string | null; }
interface Season { season: number; episodes: Episode[]; }

function useLikes(movieId: number) {
  const { getToken, isSignedIn } = useAuth();
  const queryClient = useQueryClient();
  const [liked, setLiked] = useState(false);
  const [count, setCount] = useState(0);
  const [isToggling, setIsToggling] = useState(false);

  useEffect(() => {
    if (!movieId) return;
    getToken().then((token) => {
      fetch(`${basePath}/api/likes/${movieId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
        .then((r) => r.json())
        .then((data) => { setLiked(data.liked); setCount(data.count); })
        .catch(() => {});
    });
  }, [movieId, isSignedIn, getToken]);

  const toggle = async () => {
    if (!isSignedIn || isToggling) return;
    setIsToggling(true);
    try {
      const token = await getToken();
      const res = await fetch(`${basePath}/api/likes/${movieId}/toggle`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      setLiked(data.liked);
      setCount(data.count);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: getListMoviesQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetFeaturedMoviesQueryKey() }),
      ]);
    } catch {}
    finally { setIsToggling(false); }
  };

  return { liked, count, toggle, isToggling };
}

export default function MovieDetail() {
  const [isLegacyRoute, legacyParams] = useRoute("/movie/:id");
  const [isSharedRoute, sharedParams] = useRoute("/m/:token");
  const rawMovieId = isSharedRoute
    ? decodeMovieShareToken(sharedParams?.token ?? "")
    : isLegacyRoute && /^[1-9]\d*$/.test(legacyParams?.id ?? "")
      ? Number(legacyParams?.id)
      : null;
  const movieId = rawMovieId ?? 0;

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [movieId]);

  const { data: movie, isLoading } = useGetMovie(movieId, {
    query: { enabled: !!movieId, queryKey: getGetMovieQueryKey(movieId) },
  });
  const {
    data: relatedMovies = [],
    isLoading: isLoadingRelatedMovies,
    isError: isRelatedMoviesError,
  } = useGetRelatedMovies(movieId, {
    query: {
      enabled: !!movieId && !!movie,
      queryKey: getGetRelatedMoviesQueryKey(movieId),
    },
  });

  const queryClient = useQueryClient();
  const incrementView = useIncrementMovieView({
    mutation: {
      onSuccess: () => Promise.all([
        queryClient.invalidateQueries({ queryKey: getListMoviesQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetFeaturedMoviesQueryKey() }),
      ]),
    },
  });
  const recordDownload = useRecordMovieDownload();
  const { toast } = useToast();
  const [isDownloading, setIsDownloading] = useState(false);
  useEffect(() => {
    if (!movieId) return;
    const deviceId = getOrCreateDeviceId();
    if (!deviceId) return;
    incrementView.mutate({ id: movieId, data: { deviceId } });
  }, [movieId]);

  const { user, isLoaded } = useUser();
  const isSignedIn = !!user;
  const subscription = useSubscription();
  const { liked, count: likeCount, toggle: toggleLike } = useLikes(movieId);

  const canWatch = (movie?.isFree) || subscription.isSubscribed;

  useEffect(() => {
    if (!movie) return;

    const previousTitle = document.title;
    const previousMeta: Array<{ element: HTMLMetaElement; content: string }> = [];
    const createdMeta: HTMLMetaElement[] = [];
    const previousCanonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const previousCanonicalHref = previousCanonical?.href;

    const setMeta = (selector: string, attribute: "name" | "property", key: string, content: string) => {
      let element = document.head.querySelector<HTMLMetaElement>(selector);
      if (!element) {
        element = document.createElement("meta");
        element.setAttribute(attribute, key);
        document.head.append(element);
        createdMeta.push(element);
      } else {
        previousMeta.push({ element, content: element.content });
      }
      element.content = content;
    };

    const title = `${movie.title} | Vitu Movies`;
    const description = movie.description?.trim() || `Watch ${movie.title} on Vitu Movies.`;
    const shareUrl = getMovieShareUrl(movie.id);
    document.title = title;
    setMeta('meta[property="og:title"]', "property", "og:title", title);
    setMeta('meta[property="og:description"]', "property", "og:description", description);
    setMeta('meta[property="og:image"]', "property", "og:image", movie.imageUrl);
    setMeta('meta[property="og:url"]', "property", "og:url", shareUrl);
    setMeta('meta[name="twitter:card"]', "name", "twitter:card", "summary_large_image");
    setMeta('meta[name="twitter:title"]', "name", "twitter:title", title);
    setMeta('meta[name="twitter:description"]', "name", "twitter:description", description);
    setMeta('meta[name="twitter:image"]', "name", "twitter:image", movie.imageUrl);
    setMeta('meta[name="description"]', "name", "description", description);

    let canonical = previousCanonical;
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.append(canonical);
    }
    canonical.href = shareUrl;

    return () => {
      document.title = previousTitle;
      for (const { element, content } of previousMeta) element.content = content;
      for (const element of createdMeta) element.remove();
      if (!previousCanonical && canonical) canonical.remove();
      else if (previousCanonical && previousCanonicalHref) previousCanonical.href = previousCanonicalHref;
    };
  }, [movie]);

  const shareMovie = async () => {
    if (!movie) return;
    const url = getMovieShareUrl(movie.id);
    const details = [movie.description?.trim(), movie.genre, movie.year].filter(Boolean).join(" • ");
    const text = details ? `${movie.title}\n${details}` : movie.title;

    try {
      if (navigator.share) {
        await navigator.share({ title: movie.title, text, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: "Movie link copied", description: "Share it with anyone to open this movie." });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(url);
        toast({ title: "Movie link copied", description: "Share it with anyone to open this movie." });
      } catch {
        toast({ title: "Could not share movie", description: "Please try again.", variant: "destructive" });
      }
    }
  };

  const seasons: Season[] = (movie?.seasons as Season[] | undefined) ?? [];
  const isSeries = movie?.isSeries ?? false;
  const actors: string | null = movie?.actors ?? null;
  const vj: string | null = movie?.vj ?? null;

  const firstEp = seasons[0]?.episodes[0];
  const [activeSeason, setActiveSeason] = useState<number>(seasons[0]?.season ?? 1);
  const [activeEpisode, setActiveEpisode] = useState<number>(firstEp?.ep ?? 1);
  const [activeUrl, setActiveUrl] = useState<string>(firstEp?.playbackUrl ?? firstEp?.url ?? "");
  const [activeOriginalUrl, setActiveOriginalUrl] = useState<string>(firstEp?.url ?? "");
  const [expandedSeason, setExpandedSeason] = useState<number | null>(seasons[0]?.season ?? null);
  const [visibleCounts, setVisibleCounts] = useState<Record<number, number>>({});

  useEffect(() => {
    if (!movie?.id || !firstEp) return;
    setActiveSeason(firstEp ? seasons[0]?.season ?? 1 : 1);
    setActiveEpisode(firstEp.ep);
    setActiveUrl(firstEp.playbackUrl ?? firstEp.url);
    setActiveOriginalUrl(firstEp.url);
  }, [movie?.id, firstEp?.url]);

  const handleEpisodeChange = (season: number, ep: number, url: string) => {
    const episode = seasons.find((item) => item.season === season)?.episodes.find((item) => item.ep === ep);
    setActiveSeason(season);
    setActiveEpisode(ep);
    setActiveUrl(episode?.playbackUrl ?? url);
    setActiveOriginalUrl(episode?.url ?? url);
    setExpandedSeason(season);
    setVisibleCounts((prev) => {
      const seasonObj = seasons.find((s) => s.season === season);
      if (!seasonObj) return prev;
      const idx = seasonObj.episodes.findIndex((e) => e.ep === ep);
      const minNeeded = Math.max(5, Math.ceil((idx + 1) / 5) * 5);
      const current = prev[season] ?? 5;
      if (current >= minNeeded) return prev;
      return { ...prev, [season]: minNeeded };
    });
  };

  const goToAdjacentEpisode = (direction: 1 | -1) => {
    if (!seasons.length) return;
    const sIdx = seasons.findIndex((s) => s.season === activeSeason);
    if (sIdx === -1) return;
    const season = seasons[sIdx];
    const eIdx = season.episodes.findIndex((e) => e.ep === activeEpisode);
    if (eIdx === -1) return;
    const nextEpIdx = eIdx + direction;
    if (nextEpIdx >= 0 && nextEpIdx < season.episodes.length) {
      const ep = season.episodes[nextEpIdx];
      handleEpisodeChange(season.season, ep.ep, ep.url);
      return;
    }
    const nextSeason = seasons[sIdx + direction];
    if (nextSeason?.episodes.length) {
      const ep = direction === 1 ? nextSeason.episodes[0] : nextSeason.episodes[nextSeason.episodes.length - 1];
      handleEpisodeChange(nextSeason.season, ep.ep, ep.url);
    }
  };

  const hasNextEpisode = (() => {
    if (!seasons.length) return false;
    const sIdx = seasons.findIndex((s) => s.season === activeSeason);
    if (sIdx === -1) return false;
    const season = seasons[sIdx];
    const eIdx = season.episodes.findIndex((e) => e.ep === activeEpisode);
    if (eIdx < season.episodes.length - 1) return true;
    return !!seasons[sIdx + 1]?.episodes.length;
  })();

  const hasPrevEpisode = (() => {
    if (!seasons.length) return false;
    const sIdx = seasons.findIndex((s) => s.season === activeSeason);
    if (sIdx === -1) return false;
    const eIdx = seasons[sIdx].episodes.findIndex((e) => e.ep === activeEpisode);
    if (eIdx > 0) return true;
    return !!seasons[sIdx - 1]?.episodes.length;
  })();

  const videoSrc = isSeries && activeUrl ? activeUrl : (movie?.playbackUrl ?? movie?.videoUrl ?? "");
  const downloadCurrentVideo = async () => {
    const originalUrl = isSeries && activeOriginalUrl ? activeOriginalUrl : movie?.videoUrl;
    if (!movie || !movieId || !originalUrl || isDownloading) return;
    setIsDownloading(true);
    try {
      const result = await recordDownload.mutateAsync({
        id: movieId,
        data: { videoUrl: originalUrl },
      });
      const link = document.createElement("a");
      link.href = result.downloadUrl;
      link.rel = "noopener";
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      toast({
        title: "Download failed",
        description: "Vitu couldn't prepare this video. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  if (isLoading || !isLoaded) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-8">
          <Skeleton className="w-full aspect-video rounded-xl mb-8" />
          <div className="space-y-4">
            <Skeleton className="h-12 w-2/3 max-w-md" />
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      </Layout>
    );
  }

  if (!movie) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-24 text-center">
          <h1 className="text-3xl font-bold mb-4">Movie Not Found</h1>
          <Link href="/"><Button>Return to Home</Button></Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container mx-auto px-4 md:px-8 py-6 md:py-10 max-w-6xl">

        {/* Episode label */}
        {isSeries && canWatch && isSignedIn && activeUrl && (
          <div className="mb-2 text-sm text-muted-foreground">
            Season {activeSeason} • Episode {activeEpisode} –{" "}
            {seasons.find((s) => s.season === activeSeason)?.episodes.find((e) => e.ep === activeEpisode)?.title}
          </div>
        )}

        {/* Video area */}
        <div className="mb-8">
          {!isSignedIn ? (
            <div className="w-full aspect-video bg-card border border-border rounded-xl flex flex-col items-center justify-center p-6 text-center">
              <Lock size={48} className="text-muted-foreground mb-4" />
              <h2 className="text-2xl font-bold mb-2">Sign In to Watch</h2>
              <p className="text-muted-foreground mb-6 max-w-md">
                Create a free account to watch free movies, or subscribe for full access.
              </p>
              <div className="flex gap-3">
                <Link href="/sign-in"><Button variant="outline">Sign In</Button></Link>
                <Link href="/sign-up"><Button>Create Account</Button></Link>
              </div>
            </div>
          ) : !canWatch ? (
            <div className="w-full aspect-video bg-card border border-border rounded-xl flex flex-col items-center justify-center p-6 text-center">
              <AlertCircle size={48} className="text-primary mb-4" />
              <h2 className="text-2xl font-bold mb-2">Premium Content</h2>
              <p className="text-muted-foreground mb-6 max-w-md">
                Subscribe to unlock this {isSeries ? "series" : "movie"} and get access to the full premium library.
              </p>
              <Link href="/subscribe">
                <Button size="lg" className="shadow-[0_0_20px_rgba(74,222,128,0.3)] gap-2">
                  <Crown size={18} /> View Subscription Plans
                </Button>
              </Link>
            </div>
          ) : (
            <div className="rounded-xl overflow-hidden border border-border/40 shadow-[0_0_40px_rgba(74,222,128,0.08)]">
              <VideoPlayer
                key={`${movie.id}:${isSeries && activeUrl ? `s${activeSeason}-e${activeEpisode}` : "movie"}`}
                src={videoSrc}
                poster={movie.imageUrl}
                seasons={isSeries ? seasons : undefined}
                currentSeason={activeSeason}
                currentEpisode={activeEpisode}
                onEpisodeChange={handleEpisodeChange}
                downloadable={subscription.canDownload}
                downloadTitle={movie.title}
                onDownload={downloadCurrentVideo}
                downloadPending={isDownloading}
                watchMovieId={movie.id}
                watchSeason={isSeries && activeUrl ? activeSeason : undefined}
                watchEpisode={isSeries && activeUrl ? activeEpisode : undefined}
              />
            </div>
          )}

          {/* Prev / Next episode buttons (below player) */}
          {isSeries && canWatch && isSignedIn && seasons.length > 0 && (
            <div className="mt-4 flex items-center justify-between gap-3">
              <Button
                variant="outline"
                size="sm"
                disabled={!hasPrevEpisode}
                onClick={() => goToAdjacentEpisode(-1)}
                className="gap-2"
              >
                <SkipBack size={16} /> Previous Episode
              </Button>
              <span className="text-xs text-muted-foreground hidden sm:inline">
                S{activeSeason} • E{activeEpisode}
              </span>
              <Button
                variant="default"
                size="sm"
                disabled={!hasNextEpisode}
                onClick={() => goToAdjacentEpisode(1)}
                className="gap-2"
              >
                Next Episode <SkipForward size={16} />
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-8">
            {/* Title + Badges */}
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <Badge variant="outline" className="text-muted-foreground border-border/60">{movie.year}</Badge>
                <Badge variant="outline" className="text-muted-foreground border-border/60">{movie.rating}</Badge>
                <Badge variant="outline" className="text-muted-foreground border-border/60">{movie.duration}</Badge>
                <Badge variant="outline" className="text-muted-foreground border-border/60">{movie.genre}</Badge>
                {isSeries && <Badge variant="outline" className="text-purple-400 border-purple-400/30">Series</Badge>}
                {movie.isFree && <Badge className="bg-primary text-primary-foreground border-none font-bold">FREE</Badge>}
              </div>
              <h1 className="text-4xl font-bold tracking-tight mb-2">{movie.title}</h1>
              {actors && (
                <p className="text-sm text-muted-foreground mb-3">
                  <span className="text-muted-foreground/60">Cast: </span>{actors}
                </p>
              )}

              {/* Episode Selector — above description for series */}
              {isSeries && canWatch && isSignedIn && seasons.length > 0 && (
                <div className="space-y-3 mb-5">
                  <h3 className="font-semibold text-lg">Episodes</h3>
                  {seasons.map((season) => {
                    const visible = visibleCounts[season.season] ?? 5;
                    const shown = season.episodes.slice(0, visible);
                    const remaining = season.episodes.length - shown.length;
                    const isExpanded = expandedSeason === season.season;
                    return (
                      <div key={season.season} className="rounded-xl border border-border/50 bg-card overflow-hidden">
                        <button
                          className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-muted/30 transition-colors"
                          onClick={() => setExpandedSeason(isExpanded ? null : season.season)}
                        >
                          <span className="font-semibold">Season {season.season}</span>
                          <span className="flex items-center gap-2 text-sm text-muted-foreground">
                            {season.episodes.length} episodes
                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </span>
                        </button>
                        {isExpanded && (
                          <>
                            <div className="divide-y divide-border/30">
                              {shown.map((ep) => {
                                const isActive = activeSeason === season.season && activeEpisode === ep.ep;
                                return (
                                  <button
                                    key={ep.ep}
                                    onClick={() => handleEpisodeChange(season.season, ep.ep, ep.url)}
                                    className={cn(
                                      "w-full flex items-center gap-4 px-4 py-3 text-left hover:bg-muted/30 transition-colors",
                                      isActive && "bg-primary/10"
                                    )}
                                  >
                                    <div className={cn(
                                      "flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold",
                                      isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                                    )}>
                                      {isActive ? <Play size={14} className="ml-0.5" /> : ep.ep}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <p className={cn("font-medium truncate", isActive && "text-primary")}>
                                        Episode {ep.ep}: {ep.title}
                                      </p>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                            {remaining > 0 && (
                              <div className="border-t border-border/30 p-2 flex justify-center">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-primary gap-1"
                                  onClick={() =>
                                    setVisibleCounts((prev) => ({
                                      ...prev,
                                      [season.season]: (prev[season.season] ?? 5) + 5,
                                    }))
                                  }
                                >
                                  More ({Math.min(5, remaining)} of {remaining})
                                  <ChevronDown size={14} />
                                </Button>
                              </div>
                            )}
                            {visible > 5 && remaining === 0 && season.episodes.length > 5 && (
                              <div className="border-t border-border/30 p-2 flex justify-center">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-muted-foreground gap-1"
                                  onClick={() =>
                                    setVisibleCounts((prev) => ({ ...prev, [season.season]: 5 }))
                                  }
                                >
                                  Show less <ChevronUp size={14} />
                                </Button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <p className="text-muted-foreground text-lg leading-relaxed mb-4">{movie.description}</p>

              <section className="space-y-4 mb-6" aria-labelledby="related-movies-heading">
                <h2 id="related-movies-heading" className="text-xl font-semibold">Related movies</h2>
                {isLoadingRelatedMovies ? (
                  <p className="text-sm text-muted-foreground">Finding related movies…</p>
                ) : isRelatedMoviesError ? (
                  <p className="text-sm text-muted-foreground">Related movies couldn’t be loaded.</p>
                ) : relatedMovies.length > 0 ? (
                  <div className="movie-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 xl:gap-4">
                    {relatedMovies.map((relatedMovie, index) => (
                      <MovieCard key={relatedMovie.id} movie={relatedMovie} index={index} />
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No related movies found.</p>
                )}
              </section>

              {/* Like button */}
              <div className="flex items-center gap-3">
                <Button variant="outline" onClick={() => void shareMovie()} className="gap-2">
                  <Share2 size={16} /> Share
                </Button>
                <button
                  onClick={toggleLike}
                  disabled={!isSignedIn}
                  className={cn(
                    "flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium transition-all",
                    liked
                      ? "border-red-500/50 bg-red-500/10 text-red-400"
                      : "border-border/50 bg-card text-muted-foreground hover:border-red-500/30 hover:text-red-400",
                    !isSignedIn && "opacity-50 cursor-not-allowed"
                  )}
                  title={isSignedIn ? (liked ? "Unlike" : "Like") : "Sign in to like"}
                >
                  <Heart size={16} className={cn(liked && "fill-current")} />
                  <span>{likeCount}</span>
                </button>

                {/* Download badge (if subscribed 3days+) */}
                {subscription.canDownload && (
                  <button
                    type="button"
                    disabled={isDownloading}
                    onClick={() => void downloadCurrentVideo()}
                    className="flex items-center gap-2 px-4 py-2 rounded-full border border-primary/30 bg-primary/10 text-primary text-sm font-medium hover:bg-primary/20 transition-colors"
                  >
                    <Download size={15} /> {isDownloading ? "Preparing…" : "Download"}
                  </button>
                )}
              </div>
            </div>

            <Separator className="border-border/30" />

            {/* Comments Section */}
            <CommentsSection movieId={movieId} />
          </div>

          {/* Sidebar */}
          <div className="space-y-4">
            {!subscription.isSubscribed && (
              <div className="p-4 rounded-xl bg-card border border-primary/20 relative overflow-hidden">
                <div className="absolute inset-0 bg-primary/5 pointer-events-none" />
                <div className="relative">
                  <Crown size={18} className="text-primary mb-2" />
                  <h3 className="font-semibold mb-1">Get Full Access</h3>
                  <p className="text-sm text-muted-foreground mb-4">Unlock all movies &amp; series from UGX 800</p>
                  <Link href="/subscribe"><Button className="w-full gap-2">See Plans</Button></Link>
                </div>
              </div>
            )}
            {subscription.isSubscribed && subscription.canDownload && (
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 text-center">
                <Download size={16} className="mx-auto text-primary mb-1" />
                <p className="text-xs text-primary font-medium">Download enabled with your plan</p>
              </div>
            )}
            <div className="p-4 rounded-xl bg-card border border-border/50 space-y-3">
              <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">Details</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Genre</span><span>{movie.genre}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Year</span><span>{movie.year}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Rating</span><span>{movie.rating}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Duration</span><span>{movie.duration}</span>
                </div>
                {actors && (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground flex-shrink-0">Cast</span>
                    <span className="text-right text-xs leading-relaxed">{actors}</span>
                  </div>
                )}
                {vj && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">VJ</span><span>{vj}</span>
                  </div>
                )}
                {isSeries && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Seasons</span>
                    <span>{seasons.length}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Access</span>
                  <span className={movie.isFree ? "text-primary font-medium" : "text-muted-foreground"}>
                    {movie.isFree ? "Free" : "Premium"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
