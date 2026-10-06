import { useEffect, useState } from "react";
import { VjLayout } from "@/components/vj-layout";
import { vjJson } from "@/lib/vj-fetch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Eye } from "lucide-react";
import { Link } from "wouter";
import type { VjMovie } from "@workspace/api-client-react";
import { Mp4PreparationStatus } from "@/components/mp4-preparation";
import { StreamingPreparation } from "@/components/streaming-preparation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

type Row = VjMovie;

export default function VjMovies() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [publishingMovieId, setPublishingMovieId] = useState<number | null>(null);
  const { toast } = useToast();

  const publishMovie = async (movieId: number) => {
    setPublishingMovieId(movieId);
    try {
      await vjJson(`/api/sub-admins/me/movies/${movieId}/publish`, { method: "POST" });
      toast({ title: "Movie published", description: "Its verified stream is now available to viewers." });
      setRefresh((value) => value + 1);
    } catch (error) {
      toast({
        title: "Could not publish movie",
        description: error instanceof Error ? error.message : "Streaming preparation is not complete yet.",
        variant: "destructive",
      });
    } finally {
      setPublishingMovieId(null);
    }
  };

  useEffect(() => {
    let mounted = true;
    const loadMovies = async () => {
      try {
        const data = await vjJson<Row[]>("/api/sub-admins/me/movies");
        if (mounted) { setRows(data); setLoadError(null); }
      } catch (error) {
        // Keep the last successful list visible if a background refresh fails.
        if (mounted) setLoadError(error instanceof Error ? error.message : "Request failed");
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void loadMovies();
    const interval = window.setInterval(() => void loadMovies(), 3000);
    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, [refresh]);

  return (
    <VjLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">My Movies</h1>
          <p className="text-sm text-muted-foreground mt-1">Unique device views and qualified watch hours by title. Earnings use the pooled total across your paid titles.</p>
        </div>
        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          {loadError && <p role="alert" className="p-3 text-sm text-destructive">Could not refresh movie preparation status. {loadError}</p>}
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Movie</TableHead>
                <TableHead>Genre</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Views</TableHead>
                <TableHead className="text-right">Watch hours</TableHead>
                <TableHead>Uploaded</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Loading...</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">No movies uploaded yet</TableCell></TableRow>
              ) : rows.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>
                    {m.isPublished ? (
                      <Link href={`/movie/${m.id}`} className="flex items-center gap-3 hover:text-primary">
                        <img src={m.imageUrl} alt={m.title} className="w-10 h-14 object-cover rounded bg-muted" />
                        <div>
                          <div className="font-medium flex items-center gap-2">
                            {m.title}
                            {m.isSeries && <Badge variant="outline" className="text-purple-400 border-purple-400/30">Series</Badge>}
                          </div>
                          <div className="text-xs text-muted-foreground">{m.year}</div>
                        </div>
                      </Link>
                    ) : (
                      <div className="flex items-center gap-3">
                      <img src={m.imageUrl} alt={m.title} className="w-10 h-14 object-cover rounded bg-muted" />
                      <div>
                        <div className="font-medium flex items-center gap-2">
                          {m.title}
                          {m.isSeries && <Badge variant="outline" className="text-purple-400 border-purple-400/30">Series</Badge>}
                        </div>
                        <div className="text-xs text-muted-foreground">{m.year}</div>
                      </div>
                      </div>
                    )}
                  </TableCell>
                  <TableCell>{m.genre}</TableCell>
                  <TableCell>
                    {m.isPublished ? (
                      <Badge variant="outline">Published</Badge>
                    ) : (
                      <Badge variant="outline">Draft</Badge>
                    )}
                    {!m.isPublished && m.streamingReady && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="mt-2"
                        disabled={publishingMovieId === m.id}
                        onClick={() => void publishMovie(m.id)}
                      >
                        {publishingMovieId === m.id ? "Publishing…" : "Publish"}
                      </Button>
                    )}
                    <Mp4PreparationStatus movieId={m.id} preparation={m.mp4Preparation} role="vj"
                      onRetried={() => setRefresh((value) => value + 1)} />
                    {[m.videoUrl, ...(m.seasons ?? []).flatMap((season) => season.episodes.map((episode) => episode.url))]
                      .filter(Boolean).map((url) => <StreamingPreparation key={url} videoUrl={url} authMode="vj" />)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums"><span className="inline-flex items-center gap-1.5"><Eye size={14} className="text-muted-foreground" />{m.viewCount.toLocaleString()}</span></TableCell>
                  <TableCell className="text-right tabular-nums">{m.watchHours.toLocaleString(undefined, { maximumFractionDigits: 2 })}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{new Date(m.createdAt).toLocaleDateString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </VjLayout>
  );
}
