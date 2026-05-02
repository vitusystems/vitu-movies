import { useRoute, Link } from "wouter";
import { useGetMovie, getGetMovieQueryKey } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { VideoPlayer } from "@/components/video-player";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Download, AlertCircle, Lock } from "lucide-react";
import { useUser } from "@clerk/react";

export default function MovieDetail() {
  const [, params] = useRoute("/movie/:id");
  const movieId = params?.id ? parseInt(params.id) : 0;

  const { data: movie, isLoading } = useGetMovie(movieId, {
    query: {
      enabled: !!movieId,
      queryKey: getGetMovieQueryKey(movieId),
    },
  });

  const { user, isLoaded } = useUser();
  const isSignedIn = !!user;

  const isSubscribed = false;
  const canWatch = movie?.isFree || isSubscribed;
  const canDownload = isSubscribed;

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
          <Link href="/">
            <Button>Return to Home</Button>
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container mx-auto px-4 md:px-8 py-6 md:py-10 max-w-6xl">
        <div className="mb-8">
          {!isSignedIn ? (
            <div className="w-full aspect-video bg-card border border-border rounded-xl flex flex-col items-center justify-center p-6 text-center">
              <Lock size={48} className="text-muted-foreground mb-4" />
              <h2 className="text-2xl font-bold mb-2">Sign In to Watch</h2>
              <p className="text-muted-foreground mb-6 max-w-md">
                Create a free account to watch our selection of free movies, or subscribe for premium access.
              </p>
              <div className="flex gap-3">
                <Link href="/sign-in">
                  <Button variant="outline">Sign In</Button>
                </Link>
                <Link href="/sign-up">
                  <Button>Create Account</Button>
                </Link>
              </div>
            </div>
          ) : !canWatch ? (
            <div className="w-full aspect-video bg-card border border-border rounded-xl flex flex-col items-center justify-center p-6 text-center">
              <AlertCircle size={48} className="text-primary mb-4" />
              <h2 className="text-2xl font-bold mb-2">Premium Content</h2>
              <p className="text-muted-foreground mb-6 max-w-md">
                Subscribe to unlock this movie and get access to the full library of premium African cinema.
              </p>
              <Link href="/subscribe">
                <Button size="lg" className="shadow-[0_0_20px_rgba(74,222,128,0.3)]">View Subscription Plans</Button>
              </Link>
            </div>
          ) : (
            <div className="rounded-xl overflow-hidden border border-border/40 shadow-[0_0_40px_rgba(74,222,128,0.08)]">
              <VideoPlayer
                src={movie.videoUrl}
                poster={movie.imageUrl}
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
                {movie.isFree && (
                  <Badge className="bg-primary text-primary-foreground border-none font-bold">FREE</Badge>
                )}
              </div>
              <h1 className="text-4xl font-bold tracking-tight mb-4">{movie.title}</h1>
              <p className="text-muted-foreground text-lg leading-relaxed">{movie.description}</p>
            </div>

            {canDownload && (
              <div className="p-4 rounded-xl bg-card border border-primary/20">
                <h3 className="font-semibold mb-3 text-primary flex items-center gap-2">
                  <Download size={16} /> Offline Viewing
                </h3>
                <p className="text-sm text-muted-foreground mb-3">
                  As a subscriber, you can download this movie for offline viewing.
                </p>
                <a href={movie.videoUrl} download className="inline-block">
                  <Button variant="outline" size="sm" className="border-primary/30 text-primary hover:bg-primary/10 gap-2">
                    <Download size={14} />
                    Download for Offline
                  </Button>
                </a>
              </div>
            )}
          </div>

          <div className="space-y-4">
            {!isSubscribed && (
              <div className="p-4 rounded-xl bg-card border border-border/50">
                <h3 className="font-semibold mb-2">Get Full Access</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Unlock all movies starting from UGX 800
                </p>
                <Link href="/subscribe">
                  <Button className="w-full">See Plans</Button>
                </Link>
              </div>
            )}
            <div className="p-4 rounded-xl bg-card border border-border/50 space-y-3">
              <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">Details</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Genre</span>
                  <span>{movie.genre}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Year</span>
                  <span>{movie.year}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Rating</span>
                  <span>{movie.rating}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Duration</span>
                  <span>{movie.duration}</span>
                </div>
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
