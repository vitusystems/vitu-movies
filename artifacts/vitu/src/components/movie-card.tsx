import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Eye, Heart } from "lucide-react";
import { motion } from "framer-motion";
import type { Movie } from "@workspace/api-client-react";

export function MovieCard({ movie, index }: { movie: Movie, index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.05 }}
      whileHover={{ y: -5 }}
      className="group relative rounded-xl overflow-hidden aspect-[2/3] bg-card border border-border shadow-md"
    >
      <Link href={`/movie/${movie.id}`} className="absolute inset-0 z-10 w-full h-full">
        <span className="sr-only">Watch {movie.title}</span>
      </Link>
      
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent z-0"></div>
      
      <img 
        src={movie.imageUrl} 
        alt={movie.title} 
        className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
        loading="lazy"
      />
      
      {/* Top-right stack: SERIE badge above FREE badge if both apply */}
      <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-1.5">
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

      {(() => {
        if (!movie.createdAt) return null;
        const age = Date.now() - new Date(movie.createdAt).getTime();
        if (age < 0 || age >= 2 * 24 * 60 * 60 * 1000) return null;
        return (
          <Badge className="absolute top-3 left-3 z-20 bg-red-500 text-white border-none font-bold animate-pulse">
            NEW
          </Badge>
        );
      })()}
      
      <div className="absolute bottom-0 left-0 w-full p-4 z-20">
        <div className="transition-transform duration-300 group-hover:-translate-y-1">
          <h3 className="font-bold text-lg text-white mb-1 line-clamp-1">{movie.title}</h3>
          
          <div className="flex items-center gap-2 text-xs text-gray-300 mb-3 opacity-0 group-hover:opacity-100 transition-opacity duration-300 delay-100">
            <span>{movie.year}</span>
            <span>•</span>
            <span>{movie.duration}</span>
            <span>•</span>
            <span className="border border-gray-500 px-1 rounded">{movie.rating}</span>
          </div>
          
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-200">
            <span className="inline-flex items-center gap-1.5" aria-label={`${movie.viewCount} views`}>
              <Eye size={14} aria-hidden="true" />
              {movie.viewCount.toLocaleString()} views
            </span>
            <span className="inline-flex items-center gap-1.5" aria-label={`${movie.likeCount} likes`}>
              <Heart size={14} aria-hidden="true" />
              {movie.likeCount.toLocaleString()} likes
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}