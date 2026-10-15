import { useState } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { formatMovieShareText, shareMovieMetadata, type MovieShareMetadata } from "@/lib/movie-sharing";

export function MovieShareButton({ movie }: { movie: MovieShareMetadata }) {
  const { toast } = useToast();
  const [manualText, setManualText] = useState<string | null>(null);

  const share = async () => {
    try {
      const result = await shareMovieMetadata(movie);
      if (result === "copied") {
        toast({ title: "Movie details copied", description: "The metadata and encoded movie link are ready to share." });
      } else if (typeof result === "object") {
        setManualText(result.manualText);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setManualText(formatMovieShareText(movie));
    }
  };

  return (
    <>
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
      <Dialog open={manualText !== null} onOpenChange={(open) => { if (!open) setManualText(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Copy movie details</DialogTitle>
            <DialogDescription>Your browser blocked sharing and clipboard access. Select the text below and copy it manually.</DialogDescription>
          </DialogHeader>
          <Textarea
            readOnly
            rows={9}
            value={manualText ?? ""}
            onFocus={(event) => event.currentTarget.select()}
            aria-label="Movie details and share link"
          />
          <div className="flex justify-end">
            <Button
              type="button"
              onClick={() => {
                if (manualText) void navigator.clipboard.writeText(manualText).then(() => {
                  setManualText(null);
                  toast({ title: "Movie details copied" });
                }).catch(() => {
                  toast({ title: "Select the text to copy it", description: "Your browser blocked clipboard access." });
                });
              }}
            >
              Copy details
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
