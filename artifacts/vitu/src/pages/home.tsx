import { useState } from "react";
import { useListMovies, useGetFeaturedMovies, useListGenres, useListSubscriptionPlans } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { MovieCard } from "@/components/movie-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { Play, CreditCard, ChevronRight } from "lucide-react";
import { motion } from "framer-motion";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export default function Home() {
  const [selectedGenre, setSelectedGenre] = useState<string | undefined>();
  
  const { data: featuredMovies, isLoading: isLoadingFeatured } = useGetFeaturedMovies();
  const { data: genres } = useListGenres();
  const { data: moviesData, isLoading: isLoadingMovies } = useListMovies({ 
    genre: selectedGenre, 
    limit: 20 
  });
  const { data: plans } = useListSubscriptionPlans();

  const heroMovie = featuredMovies && featuredMovies.length > 0 ? featuredMovies[0] : null;

  return (
    <Layout>
      {/* Hero Section */}
      <section className="relative w-full h-[70vh] min-h-[500px] flex items-end">
        {isLoadingFeatured ? (
          <Skeleton className="absolute inset-0 w-full h-full bg-muted" />
        ) : heroMovie ? (
          <>
            <div className="absolute inset-0 z-0">
              <img 
                src={heroMovie.imageUrl} 
                alt={heroMovie.title} 
                className="w-full h-full object-cover object-top opacity-60"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-transparent"></div>
              <div className="absolute inset-0 bg-gradient-to-r from-background via-background/40 to-transparent"></div>
            </div>
            
            <div className="container relative z-10 mx-auto px-4 md:px-8 pb-16">
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
                className="max-w-2xl"
              >
                <div className="flex gap-2 mb-4 text-sm font-medium text-primary">
                  <span className="bg-primary/20 text-primary px-2 py-1 rounded">{heroMovie.year}</span>
                  <span className="bg-primary/20 text-primary px-2 py-1 rounded">{heroMovie.rating}</span>
                  <span className="bg-primary/20 text-primary px-2 py-1 rounded">{heroMovie.duration}</span>
                </div>
                <h1 className="text-5xl md:text-7xl font-bold tracking-tighter mb-4 text-white">
                  {heroMovie.title}
                </h1>
                <p className="text-lg md:text-xl text-gray-300 mb-8 line-clamp-3">
                  {heroMovie.description}
                </p>
                <div className="flex gap-4">
                  <Link href={`/movie/${heroMovie.id}`}>
                    <Button size="lg" className="gap-2 text-md shadow-[0_0_20px_rgba(74,222,128,0.3)]">
                      <Play fill="currentColor" size={20} />
                      Watch Now
                    </Button>
                  </Link>
                  {!heroMovie.isFree && (
                    <Link href="/subscribe">
                      <Button size="lg" variant="outline" className="gap-2 border-primary/50 text-white hover:bg-primary/20">
                        <CreditCard size={20} />
                        Subscribe
                      </Button>
                    </Link>
                  )}
                </div>
              </motion.div>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 bg-muted flex items-center justify-center">
            <p className="text-muted-foreground">No featured movies available</p>
          </div>
        )}
      </section>

      {/* Main Content */}
      <div className="container mx-auto px-4 md:px-8 py-12 space-y-16">
        
        {/* Movie Grid Section */}
        <section>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
            <h2 className="text-3xl font-bold tracking-tight">Browse Library</h2>
            
            {/* Genres Filter */}
            <div className="flex overflow-x-auto pb-2 -mx-4 px-4 md:mx-0 md:px-0 hide-scrollbar gap-2">
              <Button
                variant={selectedGenre === undefined ? "default" : "outline"}
                onClick={() => setSelectedGenre(undefined)}
                className={selectedGenre === undefined ? "shadow-[0_0_10px_rgba(74,222,128,0.2)]" : "border-border/50 text-muted-foreground hover:text-white"}
                size="sm"
              >
                All
              </Button>
              {genres?.map(genre => (
                <Button
                  key={genre}
                  variant={selectedGenre === genre ? "default" : "outline"}
                  onClick={() => setSelectedGenre(genre)}
                  className={selectedGenre === genre ? "shadow-[0_0_10px_rgba(74,222,128,0.2)]" : "border-border/50 text-muted-foreground hover:text-white"}
                  size="sm"
                >
                  {genre}
                </Button>
              ))}
            </div>
          </div>
          
          {isLoadingMovies ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 md:gap-6">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => (
                <Skeleton key={i} className="aspect-[2/3] rounded-xl" />
              ))}
            </div>
          ) : moviesData?.movies && moviesData.movies.length > 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 md:gap-6">
              {moviesData.movies.map((movie, index) => (
                <MovieCard key={movie.id} movie={movie} index={index} />
              ))}
            </div>
          ) : (
            <div className="py-20 text-center border border-border/50 rounded-xl bg-card/50">
              <p className="text-muted-foreground text-lg">No movies found.</p>
            </div>
          )}
        </section>

        {/* Subscription Banner */}
        <section className="relative overflow-hidden rounded-2xl border border-primary/20 bg-card">
          <div className="absolute inset-0 bg-primary/5"></div>
          <div className="absolute -top-24 -right-24 w-96 h-96 bg-primary/20 blur-[100px] rounded-full"></div>
          <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-primary/10 blur-[100px] rounded-full"></div>
          
          <div className="relative p-8 md:p-12 flex flex-col md:flex-row items-center justify-between gap-8 text-center md:text-left z-10">
            <div>
              <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-4 text-white">
                Unlock Premium African Cinema
              </h2>
              <p className="text-muted-foreground text-lg max-w-xl">
                Get unlimited access to our entire library of exclusive movies. Pay conveniently with Mobile Money.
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