import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { shareMovieMetadata, type MovieShareMetadata } from "@/lib/movie-sharing";

export function MovieShareButton({ movie }: { movie: MovieShareMetadata }) {
  const { toast } = useToast();

  const share = async () => {
    try {
      const result = await shareMovieMetadata(movie);
      if (result === "copied") {
        toast({ title: "Movie details copied", description: "The metadata and encoded movie link are ready to share." });
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast({
        title: "Could not share movie",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={`Share ${movie.title}`}
      data-testid={`button-share-movie-${movie.id}`}
      onClick={() => void share()}
    >
      <Share2 size={16} />
    </Button>
  );
}
