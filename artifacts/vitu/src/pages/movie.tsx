import { useRoute } from "wouter";
import { useGetMovie, getGetMovieQueryKey } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { VideoPlayer } from "@/components/video-player";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Download, AlertCircle, CheckCircle2 } from "lucide-react";
import { useSession } from "@/lib/session";
import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";

export default function MovieDetail() {
  const [, params] = useRoute("/movie/:id");
  const movieId = params?.id ? parseInt(params.id) : 0;
  
  const { data: movie, isLoading } = useGetMovie(movieId, {
    query: {
      enabled: !!movieId,
      queryKey: getGetMovieQueryKey(movieId),
    }
  });

  const { subscription, isAuthModalOpen, setIsAuthModalOpen, user } = useSession();

  const canWatch = movie?.isFree || subscription?.isSubscribed;
  const canDownload = subscription?.isSubscribed;

  if (isLoading) {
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
        {/* Video Player Section */}
        <div className="mb-8">
          {!user ? (
            <div className="w-full aspect-video bg-card border border-border rounded-xl flex flex-col items-center justify-center p-6 text-center">
              <AlertCircle size={48} className="text-muted-foreground mb-4" />
              <h2 className="text-2xl font-bold mb-2">Join Vitu to Watch</h2>
              <p className="text-muted-foreground mb-6 max-w-md">
                Create a free account to watch our selection of free movies, or subscribe for premium access.
              </p>
              <Button size="lg" onClick={() => setIsAuthModalOpen(true)}>Create Account / Login</Button>
            </div>
          ) : !canWatch ? (
            <div className="w-full aspect-video bg-card border border-border rounded-xl flex flex-col items-center justify-center p-6 text-center relative overflow-hidden">
              <div className="absolute inset-0 z-0">
                <img src={movie.imageUrl} alt={movie.title} className="w-full h-full object-cover opacity-20 blur-md" />
                <div className="absolute inset-0 bg-black/60"></div>
              </div>
              <div className="relative z-10 flex flex-col items-center">
                <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center text-primary mb-4">
                  <CreditCard size={32} />
                </div>
                <h2 className="text-2xl font-bold mb-2 text-white">Premium Content</h2>
                <p className="text-gray-300 mb-6 max-w-md">
                  This movie requires an active subscription. Unlock unlimited access to premium African cinema.
                </p>
                <Link href="/subscribe">
                  <Button size="lg" className="shadow-[0_0_20px_rgba(74,222,128,0.3)]">View Subscription Plans</Button>
                </Link>
              </div>
            </div>
          ) : (
            <VideoPlayer src={movie.videoUrl} poster={movie.imageUrl} />
          )}
        </div>

        {/* Movie Info */}
        <div className="flex flex-col md:flex-row gap-8 items-start">
          <div className="flex-1 space-y-6">
            <div>
              <div className="flex flex-wrap items-center gap-3 mb-4">
                {movie.isFree && <Badge className="bg-primary text-primary-foreground border-none font-bold">FREE</Badge>}
                <Badge variant="outline" className="border-border/50">{movie.genre}</Badge>
                <span className="text-sm text-muted-foreground">{movie.year}</span>
                <span className="text-sm text-muted-foreground">•</span>
                <span className="text-sm text-muted-foreground">{movie.duration}</span>
                <span className="text-sm text-muted-foreground">•</span>
                <span className="text-xs border border-border px-1.5 py-0.5 rounded text-muted-foreground">{movie.rating}</span>
              </div>
              <h1 className="text-3xl md:text-5xl font-bold tracking-tight mb-4">{movie.title}</h1>
              <p className="text-lg text-muted-foreground leading-relaxed">
                {movie.description}
              </p>
            </div>
          </div>

          <div className="w-full md:w-72 flex-shrink-0 space-y-4">
            <div className="p-6 rounded-xl bg-card border border-border">
              <h3 className="font-semibold mb-4 text-white">Download Options</h3>
              
              {canDownload ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-sm text-primary">
                    <CheckCircle2 size={16} />
                    <span>Available for offline viewing</span>
                  </div>
                  <Button className="w-full gap-2" variant="outline">
                    <Download size={18} />
                    Download for Offline
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Downloading is only available for premium subscribers.
                  </p>
                  <Link href="/subscribe">
                    <Button className="w-full" variant="secondary">Upgrade to Download</Button>
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
// Required import
import { CreditCard } from "lucide-react";