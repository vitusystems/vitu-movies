import { useState } from "react";
import { useRoute, Link } from "wouter";
import { useGetMovie, getGetMovieQueryKey } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { VideoPlayer } from "@/components/video-player";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, Lock, ChevronDown, ChevronUp, Play } from "lucide-react";
import { useUser } from "@clerk/react";
import { cn } from "@/lib/utils";

interface Episode { ep: number; title: string; url: string; }
interface Season { season: number; episodes: Episode[]; }

export default function MovieDetail() {
  const [, params] = useRoute("/movie/:id");
  const movieId = params?.id ? parseInt(params.id) : 0;

  const { data: movie, isLoading } = useGetMovie(movieId, {
    query: { enabled: !!movieId, queryKey: getGetMovieQueryKey(movieId) },
  });

  const { user, isLoaded } = useUser();
  const isSignedIn = !!user;
  const isSubscribed = false;
  const canWatch = movie?.isFree || isSubscribed;

  const seasons: Season[] = (movie as any)?.seasons ?? [];
  const isSeries = (movie as any)?.isSeries ?? false;

  const firstEp = seasons[0]?.episodes[0];
  const [activeSeason, setActiveSeason] = useState<number>(seasons[0]?.season ?? 1);
  const [activeEpisode, setActiveEpisode] = useState<number>(firstEp?.ep ?? 1);
  const [activeUrl, setActiveUrl] = useState<string>(firstEp?.url ?? "");
  const [expandedSeason, setExpandedSeason] = useState<number | null>(seasons[0]?.season ?? null);

  const handleEpisodeChange = (season: number, ep: number, url: string) => {
    setActiveSeason(season);
    setActiveEpisode(ep);
    setActiveUrl(url);
  };

  const videoSrc = isSeries && activeUrl ? activeUrl : (movie?.videoUrl ?? "");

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

        {/* Episode label for series */}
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
                <Button size="lg" className="shadow-[0_0_20px_rgba(74,222,128,0.3)]">View Subscription Plans</Button>
              </Link>
            </div>
          ) : (
            <div className="rounded-xl overflow-hidden border border-border/40 shadow-[0_0_40px_rgba(74,222,128,0.08)]">
              <VideoPlayer
                src={videoSrc}
                poster={movie.imageUrl}
                seasons={isSeries ? seasons : undefined}
                currentSeason={activeSeason}
                currentEpisode={activeEpisode}
                onEpisodeChange={handleEpisodeChange}
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <Badge variant="outline" className="text-muted-foreground border-border/60">{movie.year}</Badge>
                <Badge variant="outline" className="text-muted-foreground border-border/60">{movie.rating}</Badge>
                <Badge variant="outline" className="text-muted-foreground border-border/60">{movie.duration}</Badge>
                <Badge variant="outline" className="text-muted-foreground border-border/60">{movie.genre}</Badge>
                {isSeries && <Badge variant="outline" className="text-purple-400 border-purple-400/30">Series</Badge>}
                {movie.isFree && <Badge className="bg-primary text-primary-foreground border-none font-bold">FREE</Badge>}
              </div>
              <h1 className="text-4xl font-bold tracking-tight mb-4">{movie.title}</h1>
              <p className="text-muted-foreground text-lg leading-relaxed">{movie.description}</p>
            </div>

            {/* Season / Episode Selector */}
            {isSeries && canWatch && isSignedIn && seasons.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-semibold text-lg">Episodes</h3>
                {seasons.map((season) => (
                  <div key={season.season} className="rounded-xl border border-border/50 bg-card overflow-hidden">
                    <button
                      className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-muted/30 transition-colors"
                      onClick={() => setExpandedSeason(expandedSeason === season.season ? null : season.season)}
                    >
                      <span className="font-semibold">Season {season.season}</span>
                      <span className="flex items-center gap-2 text-sm text-muted-foreground">
                        {season.episodes.length} episodes
                        {expandedSeason === season.season ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </span>
                    </button>
                    {expandedSeason === season.season && (
                      <div className="divide-y divide-border/30">
                        {season.episodes.map((ep) => {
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
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-4">
            {!isSubscribed && (
              <div className="p-4 rounded-xl bg-card border border-border/50">
                <h3 className="font-semibold mb-2">Get Full Access</h3>
                <p className="text-sm text-muted-foreground mb-4">Unlock all movies &amp; series from UGX 800</p>
                <Link href="/subscribe"><Button className="w-full">See Plans</Button></Link>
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
