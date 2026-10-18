import { useEffect, useState } from "react";
import { VjLayout } from "@/components/vj-layout";
import { vjJson } from "@/lib/vj-fetch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Eye, Minus, Pencil, Plus, PlusCircle, Trash2 } from "lucide-react";
import { Link } from "wouter";
import type { Episode, Season, VjMovie } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MovieShareButton } from "@/components/movie-share-button";
import { MediaUploader } from "@/components/video-uploader";

type Row = VjMovie;

export default function VjMovies() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [publishingMovieId, setPublishingMovieId] = useState<number | null>(null);
  const [editingMovie, setEditingMovie] = useState<Row | null>(null);
  const [editSeasons, setEditSeasons] = useState<Season[]>([]);
  const [uploadingEpisodeKeys, setUploadingEpisodeKeys] = useState<Record<string, boolean>>({});
  const [editForm, setEditForm] = useState({
    title: "", description: "", imageUrl: "", videoUrl: "", genre: "", year: new Date().getFullYear(),
    rating: "", duration: "", actors: "", isFree: false, isFeatured: false, isClearCopy: false,
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingMovieId, setDeletingMovieId] = useState<number | null>(null);
  const { toast } = useToast();
  const hasEpisodeUpload = Object.values(uploadingEpisodeKeys).some(Boolean);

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

  const openEdit = (movie: Row) => {
    setEditingMovie(movie);
    setEditSeasons((movie.seasons ?? []).map((season) => ({
      season: season.season,
      episodes: season.episodes.map(({ ep, title, url }) => ({ ep, title, url })),
    })));
    setUploadingEpisodeKeys({});
    setEditForm({
      title: movie.title,
      description: movie.description,
      imageUrl: movie.imageUrl,
      videoUrl: movie.videoUrl,
      genre: movie.genre,
      year: movie.year,
      rating: movie.rating,
      duration: movie.duration,
      actors: movie.actors ?? "",
      isFree: movie.isFree,
      isFeatured: movie.isFeatured,
      isClearCopy: movie.isClearCopy,
    });
  };

  const addSeason = () => setEditSeasons((seasons) => [
    ...seasons,
    { season: seasons.length + 1, episodes: [{ ep: 1, title: "", url: "" }] },
  ]);

  const removeSeason = (seasonNumber: number) => setEditSeasons((seasons) =>
    seasons.filter((season) => season.season !== seasonNumber)
      .map((season, index) => ({ ...season, season: index + 1 })),
  );

  const addEpisode = (seasonNumber: number) => setEditSeasons((seasons) => seasons.map((season) =>
    season.season === seasonNumber
      ? { ...season, episodes: [...season.episodes, { ep: season.episodes.length + 1, title: "", url: "" }] }
      : season,
  ));

  const removeEpisode = (seasonNumber: number, episodeNumber: number) => setEditSeasons((seasons) => seasons.map((season) =>
    season.season === seasonNumber
      ? {
          ...season,
          episodes: season.episodes
            .filter((episode) => episode.ep !== episodeNumber)
            .map((episode, index) => ({ ...episode, ep: index + 1 })),
        }
      : season,
  ));

  const updateEpisode = (seasonNumber: number, episodeNumber: number, field: keyof Episode, value: string) =>
    setEditSeasons((seasons) => seasons.map((season) => season.season === seasonNumber
      ? {
          ...season,
          episodes: season.episodes.map((episode) =>
            episode.ep === episodeNumber ? { ...episode, [field]: value } : episode,
          ),
        }
      : season,
    ));

  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingMovie) return;
    if (editingMovie.isSeries && (
      editSeasons.length === 0
      || editSeasons.some((season) => season.episodes.length === 0
        || season.episodes.some((episode) => !episode.title.trim() || !episode.url.trim()))
    )) {
      toast({ title: "Complete every episode title and video URL", variant: "destructive" });
      return;
    }
    if (hasEpisodeUpload) {
      toast({ title: "Wait for episode uploads to finish", variant: "destructive" });
      return;
    }
    setSavingEdit(true);
    try {
      const seasons = editingMovie.isSeries
        ? editSeasons.map((season) => ({
            season: season.season,
            episodes: season.episodes.map(({ ep, title, url }) => ({ ep, title: title.trim(), url: url.trim() })),
          }))
        : null;
      await vjJson(`/api/sub-admins/me/movies/${editingMovie.id}`, {
        method: "PUT",
        body: JSON.stringify({
          ...editForm,
          videoUrl: editingMovie.isSeries ? seasons?.[0]?.episodes[0]?.url ?? editForm.videoUrl : editForm.videoUrl,
          actors: editForm.actors || null,
          isSeries: editingMovie.isSeries,
          seasons,
        }),
      });
      setEditingMovie(null);
      setRefresh((value) => value + 1);
      toast({ title: "Movie updated" });
    } catch (error) {
      toast({ title: "Could not update movie", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally {
      setSavingEdit(false);
    }
  };

  const deleteMovie = async (movie: Row) => {
    if (!window.confirm(`Delete "${movie.title}"? This removes the movie record from Vitu.`)) return;
    setDeletingMovieId(movie.id);
    try {
      await vjJson(`/api/sub-admins/me/movies/${movie.id}`, { method: "DELETE" });
      setRows((current) => current.filter((row) => row.id !== movie.id));
      toast({ title: "Movie deleted" });
    } catch (error) {
      toast({ title: "Could not delete movie", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally {
      setDeletingMovieId(null);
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
        <Dialog open={!!editingMovie} onOpenChange={(open) => { if (!open && !savingEdit && !hasEpisodeUpload) setEditingMovie(null); }}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Edit movie</DialogTitle></DialogHeader>
            <form onSubmit={saveEdit} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label>Title</Label><Input required value={editForm.title} onChange={(event) => setEditForm((form) => ({ ...form, title: event.target.value }))} /></div>
                <div className="space-y-1"><Label>Genre</Label><Input required value={editForm.genre} onChange={(event) => setEditForm((form) => ({ ...form, genre: event.target.value }))} /></div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1"><Label>Year</Label><Input required type="number" min={1888} max={2100} value={editForm.year} onChange={(event) => setEditForm((form) => ({ ...form, year: Number(event.target.value) }))} /></div>
                <div className="space-y-1"><Label>Rating</Label><Input value={editForm.rating} onChange={(event) => setEditForm((form) => ({ ...form, rating: event.target.value }))} /></div>
                <div className="space-y-1"><Label>Duration</Label><Input value={editForm.duration} onChange={(event) => setEditForm((form) => ({ ...form, duration: event.target.value }))} /></div>
              </div>
              <div className="space-y-1"><Label>Description</Label><Textarea required rows={4} value={editForm.description} onChange={(event) => setEditForm((form) => ({ ...form, description: event.target.value }))} /></div>
              <div className="space-y-1"><Label>Actors / Cast</Label><Input value={editForm.actors} onChange={(event) => setEditForm((form) => ({ ...form, actors: event.target.value }))} /></div>
              <div className="space-y-1"><Label>Poster URL</Label><Input required type="url" value={editForm.imageUrl} onChange={(event) => setEditForm((form) => ({ ...form, imageUrl: event.target.value }))} /></div>
              {editingMovie?.isSeries ? (
                <section className="space-y-3 rounded-lg border border-border/60 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold">Seasons &amp; episodes</h3>
                      <p className="text-xs text-muted-foreground">Add episodes with a title and video URL, or upload each video to Wasabi.</p>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={addSeason} className="shrink-0 gap-1">
                      <PlusCircle size={14} /> Add season
                    </Button>
                  </div>
                  {editSeasons.map((season) => (
                    <div key={season.season} className="space-y-3 rounded-md border border-border/50 p-3">
                      <div className="flex items-center justify-between">
                        <h4 className="font-medium">Season {season.season}</h4>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="gap-1 text-destructive"
                          disabled={editSeasons.length <= 1 || hasEpisodeUpload}
                          onClick={() => removeSeason(season.season)}
                        >
                          <Minus size={14} /> Remove season
                        </Button>
                      </div>
                      {season.episodes.map((episode) => {
                        const uploadKey = `${season.season}:${episode.ep}`;
                        return (
                          <div key={episode.ep} className="grid grid-cols-1 gap-2 rounded-md bg-muted/20 p-2 sm:grid-cols-[1fr_auto]">
                            <div className="space-y-2">
                              <Label htmlFor={`vj-edit-s${season.season}-e${episode.ep}-title`}>Episode {episode.ep} title</Label>
                              <Input
                                id={`vj-edit-s${season.season}-e${episode.ep}-title`}
                                required
                                value={episode.title}
                                onChange={(event) => updateEpisode(season.season, episode.ep, "title", event.target.value)}
                                placeholder="Episode title"
                              />
                              <Label htmlFor={`vj-edit-s${season.season}-e${episode.ep}-url`}>Episode video URL</Label>
                              <Input
                                id={`vj-edit-s${season.season}-e${episode.ep}-url`}
                                required
                                type="url"
                                value={episode.url}
                                onChange={(event) => updateEpisode(season.season, episode.ep, "url", event.target.value)}
                                placeholder="https://..."
                              />
                              <MediaUploader
                                kind="video"
                                authMode="vj"
                                label="Upload episode video"
                                onUploaded={(url) => updateEpisode(season.season, episode.ep, "url", url)}
                                onUploadStateChange={(uploading) => setUploadingEpisodeKeys((current) => ({
                                  ...current,
                                  [uploadKey]: uploading,
                                }))}
                              />
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove episode ${episode.ep} from season ${season.season}`}
                              className="text-destructive"
                              disabled={season.episodes.length <= 1 || hasEpisodeUpload}
                              onClick={() => removeEpisode(season.season, episode.ep)}
                            >
                              <Minus size={16} />
                            </Button>
                          </div>
                        );
                      })}
                      <Button type="button" variant="ghost" size="sm" onClick={() => addEpisode(season.season)} className="gap-1">
                        <Plus size={14} /> Add episode
                      </Button>
                    </div>
                  ))}
                </section>
              ) : (
                <div className="space-y-1"><Label>Video URL</Label><Input required type="url" value={editForm.videoUrl} onChange={(event) => setEditForm((form) => ({ ...form, videoUrl: event.target.value }))} /></div>
              )}
              <div className="flex flex-wrap gap-5 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={editForm.isFree} onChange={(event) => setEditForm((form) => ({ ...form, isFree: event.target.checked }))} /> Free movie</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={editForm.isFeatured} onChange={(event) => setEditForm((form) => ({ ...form, isFeatured: event.target.checked }))} /> Featured</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={editForm.isClearCopy} onChange={(event) => setEditForm((form) => ({ ...form, isClearCopy: event.target.checked }))} /> Clear copy</label>
              </div>
              <div className="flex justify-end"><Button type="submit" disabled={savingEdit || hasEpisodeUpload}>{savingEdit ? "Saving…" : hasEpisodeUpload ? "Uploading episode…" : "Save changes"}</Button></div>
            </form>
          </DialogContent>
        </Dialog>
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
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Loading...</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No movies uploaded yet</TableCell></TableRow>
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
                  </TableCell>
                  <TableCell className="text-right tabular-nums"><span className="inline-flex items-center gap-1.5"><Eye size={14} className="text-muted-foreground" />{m.viewCount.toLocaleString()}</span></TableCell>
                  <TableCell className="text-right tabular-nums">{m.watchHours.toLocaleString(undefined, { maximumFractionDigits: 2 })}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{new Date(m.createdAt).toLocaleDateString()}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <MovieShareButton movie={m} />
                      <Button type="button" size="icon" variant="ghost" aria-label={`Edit ${m.title}`} data-testid={`button-edit-vj-movie-${m.id}`} onClick={() => openEdit(m)}>
                        <Pencil size={16} />
                      </Button>
                      <Button type="button" size="icon" variant="ghost" className="text-destructive" aria-label={`Delete ${m.title}`} data-testid={`button-delete-vj-movie-${m.id}`} disabled={deletingMovieId === m.id} onClick={() => void deleteMovie(m)}>
                        <Trash2 size={16} />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </VjLayout>
  );
}
