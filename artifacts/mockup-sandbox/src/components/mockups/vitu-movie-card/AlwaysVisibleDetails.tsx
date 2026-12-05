import "./_group.css";
import { Eye, Heart } from "lucide-react";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";

const movie = {
  id: 187,
  title: "Kampala After Dark",
  imageUrl: `${window.location.origin}/api/media/image?key=images%2F1790659459508-314100ec0d25-ice_crem.jfif`,
  viewCount: 12480,
  likeCount: 328,
  duration: "120 min",
  year: 2026,
  rating: "PG",
  isFree: false,
  isSeries: false,
  vj: "VJ Emmy",
};

export function AlwaysVisibleDetails() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-8 font-sans text-foreground">
      <motion.article
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="group relative aspect-[2/3] w-[280px] overflow-hidden rounded-xl border border-border bg-card shadow-md transition-shadow hover:shadow-lg"
      >
        <div className="absolute inset-0 overflow-hidden">
          <img src={movie.imageUrl} alt={movie.title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/95 via-black/55 to-transparent" />
        <div className="pointer-events-none absolute right-3 top-3 z-30 flex flex-col items-end gap-1.5">
          {movie.isSeries && <Badge className="border-none bg-purple-600 font-bold text-white">SERIE</Badge>}
          {movie.isFree && <Badge className="border-none bg-primary font-bold text-primary-foreground">FREE</Badge>}
        </div>
        <div className="pointer-events-none absolute bottom-0 left-0 z-20 w-full p-3 text-white sm:p-4">
          <h4 className="mb-1 line-clamp-2 text-sm font-bold sm:text-base">{movie.title}</h4>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-100 sm:text-sm">
            <span className="inline-flex items-center gap-1" aria-label={`${movie.viewCount} views`}><Eye size={14} />{movie.viewCount.toLocaleString()}</span>
            <span className="inline-flex items-center gap-1" aria-label={`${movie.likeCount} likes`}><Heart size={14} />{movie.likeCount.toLocaleString()}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[10px] text-gray-200 sm:text-[11px]">
            <span>{movie.year}</span><span aria-hidden="true">•</span><span>{movie.duration}</span><span aria-hidden="true">•</span>
            <span className="rounded border border-current px-1">{movie.rating}</span>
          </div>
          <p className="mt-1 truncate text-[10px] font-medium text-gray-100 sm:text-[11px]">VJ: {movie.vj}</p>
        </div>
      </motion.article>
    </main>
  );
}
