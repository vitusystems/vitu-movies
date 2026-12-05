import "./_group.css";
import { Eye, Heart } from "lucide-react";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";

type Movie = {
  id: number;
  title: string;
  imageUrl: string;
  viewCount: number;
  likeCount: number;
  duration: string;
  year: number;
  rating: string;
  isFree: boolean;
  isSeries: boolean;
  vj?: string | null;
  createdAt: string;
};

const movie: Movie = {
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
  createdAt: new Date().toISOString(),
};

export function Current() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-8 font-sans text-foreground">
      <motion.article className="group relative aspect-[2/3] w-[280px] overflow-hidden rounded-xl border border-border bg-card shadow-md">
        <div className="absolute inset-0 overflow-hidden">
          <img src={movie.imageUrl} alt={movie.title} className="h-full w-full object-cover" />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
        <div className="pointer-events-none absolute right-3 top-3 z-30 flex flex-col items-end gap-1.5">
          {movie.isSeries && <Badge className="border-none bg-purple-600 font-bold text-white">SERIE</Badge>}
          {movie.isFree && <Badge className="border-none bg-primary font-bold text-primary-foreground">FREE</Badge>}
        </div>
        <div className="pointer-events-none absolute bottom-0 left-0 z-20 w-full p-4 text-white">
          <h4 className="mb-1 line-clamp-2 text-base font-bold">{movie.title}</h4>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-200">
            <span className="inline-flex items-center gap-1"><Eye size={14} />{movie.viewCount.toLocaleString()}</span>
            <span className="inline-flex items-center gap-1"><Heart size={14} />{movie.likeCount.toLocaleString()}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 text-[11px] text-gray-300 opacity-0 transition-opacity group-hover:opacity-100">
            <span>{movie.year}</span><span>•</span><span>{movie.duration}</span><span>•</span>
            <span className="rounded border border-current px-1">{movie.rating}</span>
          </div>
        </div>
      </motion.article>
    </main>
  );
}
