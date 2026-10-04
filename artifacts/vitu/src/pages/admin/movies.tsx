import { useState, useEffect } from "react";
import {
  getGetFeaturedMoviesQueryKey,
  getGetMovieDownloadsQueryKey,
  getListMoviesQueryKey,
  useGetMovieDownloads,
} from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Edit, Trash2, Search, PlusCircle, Minus, ChevronDown, ChevronUp, Eye, Download, ChevronLeft, ChevronRight, Tv, RotateCw, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { MediaUploader } from "@/components/video-uploader";
import { Progress } from "@/components/ui/progress";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminJson } from "@/lib/vj-fetch";

interface Episode { ep: number; title: string; url: string; }
interface Season { season: number; episodes: Episode[]; }
interface AdminVideoJob {
  sourceId: string;
  sourceKey: string | null;
  status: "pending" | "processing" | "ready" | "failed";
  progress: number;
  stage: string;
  error: string | null;
}

interface AdminMovie extends Record<string, any> {
  id: number;
  isPublished: boolean;
  streamingProgress: number;
  streamingStatus: "processing" | "failed" | "ready";
  videoJobs: AdminVideoJob[];
}
interface AdminMovieListResponse {
  movies: AdminMovie[];
  total: number;
}

const defaultEpisode = (ep: number): Episode => ({ ep, title: "", url: "" });
const defaultSeason = (season: number): Season => ({ season, episodes: [defaultEpisode(1)] });
const hasCompleteSeriesEpisodes = (seasons: Season[]) =>
  seasons.length > 0 && seasons.every((season) =>
    season.episodes.length > 0 && season.episodes.every((episode) => episode.title.trim() && episode.url.trim()),
  );

export default function AdminMovies() {
  const [search, setSearch] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [isSaving, setIsSaving] = useState(false);
  const [transcodeActionSource, setTranscodeActionSource] = useState<string | null>(null);
  const [videoProcessing, setVideoProcessing] = useState<Record<string, "processing" | "failed">>({});
  const [videoUploads, setVideoUploads] = useState<Record<string, boolean>>({});
  const PAGE_SIZE = 15;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const invalidateCatalog = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: getListMoviesQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetFeaturedMoviesQueryKey() }),
    queryClient.invalidateQueries({ queryKey: ["admin-movies"] }),
  ]);

  const { data: moviesData, isLoading } = useQuery({
    queryKey: ["admin-movies", search, page],
    queryFn: () => {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String((page - 1) * PAGE_SIZE),
      });
      if (search.trim()) params.set("search", search.trim());
      return adminJson<AdminMovieListResponse>(`/api/movies/admin?${params.toString()}`);
    },
    refetchInterval: 3000,
  });

  const { data: downloadsData } = useGetMovieDownloads({
    query: { queryKey: getGetMovieDownloadsQueryKey(), refetchInterval: 60_000 },
  });
  const downloadsByMovie = new Map<number, number>(
    (downloadsData ?? []).map((d) => [d.movieId, d.downloads]),
  );

  const total = moviesData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => { setPage(1); }, [search]);

  const defaultMovieForm = {
    title: "", description: "", imageUrl: "", videoUrl: "",
    genre: "", year: new Date().getFullYear(), rating: "PG",
    duration: "120 min", isFree: false, isFeatured: false,
    isSeries: false, isClearCopy: false, seasons: [] as Season[],
    actors: "", vj: "",
  };

  const [formData, setFormData] = useState(defaultMovieForm);
  const [expandedSeason, setExpandedSeason] = useState<number | null>(null);
  const setVideoProcessingStatus = (key: string, status: "processing" | "ready" | "failed") => {
    setVideoProcessing((current) => {
      if (status === "ready") {
        const next = { ...current };
        delete next[key];
        return next;
      }
      return { ...current, [key]: status };
    });
  };
  const hasVideoProcessing = Object.values(videoProcessing).includes("processing");
  const hasVideoProcessingFailure = Object.values(videoProcessing).includes("failed");
  const hasVideoUpload = Object.values(videoUploads).some(Boolean);
  const videosBlockSubmit = hasVideoUpload || (isEditOpen && (hasVideoProcessing || hasVideoProcessingFailure));
  const setVideoUploadState = (key: string, uploading: boolean) =>
    setVideoUploads((current) => {
      if (uploading) return { ...current, [key]: true };
      const next = { ...current };
      delete next[key];
      return next;
    });

  // Seasons helpers
  const addSeason = () => {
    const next = formData.seasons.length + 1;
    setFormData({ ...formData, seasons: [...formData.seasons, defaultSeason(next)] });
    setExpandedSeason(next);
  };

  const removeSeason = (seasonNum: number) => {
    const updated = formData.seasons
      .filter((s) => s.season !== seasonNum)
      .map((s, i) => ({ ...s, season: i + 1 }));
    setFormData({ ...formData, seasons: updated });
  };

  const addEpisode = (seasonNum: number) => {
    const updated = formData.seasons.map((s) => {
      if (s.season !== seasonNum) return s;
      const next = s.episodes.length + 1;
      return { ...s, episodes: [...s.episodes, defaultEpisode(next)] };
    });
    setFormData({ ...formData, seasons: updated });
  };

  const removeEpisode = (seasonNum: number, epNum: number) => {
    const updated = formData.seasons.map((s) => {
      if (s.season !== seasonNum) return s;
      const eps = s.episodes.filter((e) => e.ep !== epNum).map((e, i) => ({ ...e, ep: i + 1 }));
      return { ...s, episodes: eps };
    });
    setFormData({ ...formData, seasons: updated });
  };

  const updateEpisode = (seasonNum: number, epNum: number, field: keyof Episode, value: string) => {
    const updated = formData.seasons.map((s) => {
      if (s.season !== seasonNum) return s;
      return {
        ...s,
        episodes: s.episodes.map((e) => e.ep === epNum ? { ...e, [field]: value } : e),
      };
    });
    setFormData({ ...formData, seasons: updated });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.isSeries && !hasCompleteSeriesEpisodes(formData.seasons)) {
      toast({ title: "Complete every series episode title and video URL", variant: "destructive" });
      return;
    }
    setIsSaving(true);
    try {
      const payload: any = {
        ...formData,
        vj: formData.isClearCopy ? null : (formData.vj.trim() || null),
      };
      if (formData.isSeries) {
        payload.videoUrl = formData.seasons[0]?.episodes[0]?.url.trim() ?? "";
      } else {
        payload.seasons = null;
      }
      await adminJson("/api/movies", { method: "POST", body: JSON.stringify(payload) });
      setIsCreateOpen(false);
      setVideoProcessing({});
      setVideoUploads({});
      setFormData(defaultMovieForm);
      toast({ title: "Movie uploaded", description: "Streaming chunks will continue processing in the movie list." });
      await invalidateCatalog();
    } catch (error) {
      toast({
        title: "Could not create movie",
        description: error instanceof Error ? error.message : "Please check the video processing status and try again.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditOpen = (movie: any) => {
    setVideoProcessing({});
    setVideoUploads({});
    setFormData({
      title: movie.title, description: movie.description,
      imageUrl: movie.imageUrl, videoUrl: movie.videoUrl,
      genre: movie.genre, year: movie.year, rating: movie.rating,
      duration: movie.duration, isFree: movie.isFree, isFeatured: movie.isFeatured,
      isSeries: movie.isSeries ?? false,
      isClearCopy: movie.isClearCopy ?? false,
      seasons: movie.seasons ?? [],
      actors: movie.actors ?? "",
      vj: movie.vj ?? "",
    });
    setEditingId(movie.id);
    setExpandedSeason(null);
    setIsEditOpen(true);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    if (formData.isSeries && !hasCompleteSeriesEpisodes(formData.seasons)) {
      toast({ title: "Complete every series episode title and video URL", variant: "destructive" });
      return;
    }
    setIsSaving(true);
    try {
      const payload: any = {
        ...formData,
        vj: formData.isClearCopy ? null : (formData.vj.trim() || null),
      };
      if (formData.isSeries) {
        payload.videoUrl = formData.seasons[0]?.episodes[0]?.url.trim() ?? "";
      } else {
        payload.seasons = null;
      }
      await adminJson(`/api/movies/${editingId}`, { method: "PUT", body: JSON.stringify(payload) });
      setIsEditOpen(false);
      setEditingId(null);
      setVideoProcessing({});
      setVideoUploads({});
      toast({ title: "Movie updated successfully" });
      await invalidateCatalog();
    } catch (error) {
      toast({
        title: "Could not update movie",
        description: error instanceof Error ? error.message : "Please check the video processing status and try again.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (confirm("Are you sure you want to delete this movie?")) {
      try {
        await adminJson(`/api/movies/${id}`, { method: "DELETE" });
        toast({ title: "Movie deleted successfully" });
        await invalidateCatalog();
      } catch {
        toast({ title: "Failed to delete movie", variant: "destructive" });
      }
    }
  };

  const handleFailedTranscodeAction = async (sourceId: string, action: "retry" | "delete") => {
    if (action === "delete" && !confirm("Remove this failed processing job? The uploaded source video will remain in storage.")) {
      return;
    }
    setTranscodeActionSource(sourceId);
    try {
      await adminJson(
        `/api/admin/transcodes/${encodeURIComponent(sourceId)}${action === "retry" ? "/retry" : ""}`,
        { method: action === "retry" ? "POST" : "DELETE" },
      );
      toast({
        title: action === "retry" ? "Video processing restarted" : "Failed job removed",
        description: action === "delete" ? "The uploaded source video was kept." : undefined,
      });
      await queryClient.invalidateQueries({ queryKey: ["admin-movies"] });
    } catch (error) {
      toast({
        title: action === "retry" ? "Could not retry video processing" : "Could not remove failed job",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setTranscodeActionSource(null);
    }
  };

  const renderForm = (onSubmit: (e: React.FormEvent) => void, submitText: string, isPending: boolean) => (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className={formData.isSeries ? "grid grid-cols-1 gap-4" : "grid grid-cols-2 gap-4"}>
        <div className="space-y-2">
          <Label>Title</Label>
          <Input required value={formData.title} onChange={e => setFormData({ ...formData, title: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label>Genre</Label>
          <Input required value={formData.genre} onChange={e => setFormData({ ...formData, genre: e.target.value })} />
        </div>
      </div>

      <div className="space-y-2">
        <Label>Description</Label>
        <Textarea required value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} rows={3} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Image URL (Poster)</Label>
          <Input required value={formData.imageUrl} onChange={e => setFormData({ ...formData, imageUrl: e.target.value })} placeholder="paste URL or upload below" />
          <MediaUploader kind="image" authMode="admin" onUploaded={(url) => setFormData(f => ({ ...f, imageUrl: url }))} label="Upload Poster to Wasabi" />
        </div>
        {!formData.isSeries && (
          <div className="space-y-2">
            <Label>{formData.isClearCopy ? "Clear-Copy Video URL" : "Video URL"}</Label>
            <Input required value={formData.videoUrl} onChange={e => {
              setFormData({ ...formData, videoUrl: e.target.value });
              setVideoProcessingStatus("movie", "ready");
            }} placeholder="paste URL or upload below" />
            <MediaUploader
              kind="video"
              authMode="admin"
              onUploaded={(url) => setFormData(f => ({ ...f, videoUrl: url }))}
              onProcessingChange={(status) => setVideoProcessingStatus("movie", status)}
              onUploadStateChange={(uploading) => setVideoUploadState("movie", uploading)}
              label={formData.isClearCopy ? "Upload Clear-Copy Video to Wasabi" : "Upload Video to Wasabi"}
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label>Year</Label>
          <Input type="number" required value={formData.year} onChange={e => setFormData({ ...formData, year: parseInt(e.target.value) })} />
        </div>
        <div className="space-y-2">
          <Label>Rating</Label>
          <Input required value={formData.rating} onChange={e => setFormData({ ...formData, rating: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label>Duration</Label>
          <Input required value={formData.duration} placeholder="e.g. 120 min" onChange={e => setFormData({ ...formData, duration: e.target.value })} />
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-border/50 bg-muted/20 p-3">
        <Checkbox
          id="isClearCopy"
          checked={formData.isClearCopy}
          onCheckedChange={(value) => setFormData((current) => ({ ...current, isClearCopy: value === true }))}
        />
        <div className="space-y-1">
          <Label htmlFor="isClearCopy">Clear copy (not translated, no VJ)</Label>
          <p className="text-xs text-muted-foreground">
            Use for the original audio version. Saving this clears the VJ name.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Actors / Cast</Label>
          <Input value={formData.actors} placeholder="e.g. Kansiime Anne, Salvado..." onChange={e => setFormData({ ...formData, actors: e.target.value })} />
        </div>
        {formData.isClearCopy ? (
          <div className="space-y-2">
            <Label>VJ</Label>
            <p className="rounded-md border border-border/50 bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
              Not used for a clear copy
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <Label>VJ Name</Label>
            <Input value={formData.vj} placeholder="e.g. VJ Junior, VJ Shiru..." onChange={e => setFormData({ ...formData, vj: e.target.value })} />
          </div>
        )}
      </div>

      <div className="flex items-center gap-6 py-3 border-y border-border/50">
        <div className="flex items-center space-x-2">
          <Checkbox id="isFree" checked={formData.isFree} onCheckedChange={(v) => setFormData({ ...formData, isFree: v as boolean })} />
          <Label htmlFor="isFree">Free Movie</Label>
        </div>
        <div className="flex items-center space-x-2">
          <Checkbox id="isFeatured" checked={formData.isFeatured} onCheckedChange={(v) => setFormData({ ...formData, isFeatured: v as boolean })} />
          <Label htmlFor="isFeatured">Featured (Hero)</Label>
        </div>
        <div className="flex items-center space-x-2">
          <Checkbox id="isSeries" checked={formData.isSeries} onCheckedChange={(v) => {
            const s = v as boolean;
            setFormData({ ...formData, isSeries: s, seasons: s && formData.seasons.length === 0 ? [defaultSeason(1)] : formData.seasons });
            if (s) setExpandedSeason(1);
          }} />
          <Label htmlFor="isSeries">Is Series</Label>
        </div>
      </div>

      {/* Seasons & Episodes */}
      {formData.isSeries && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-base font-semibold">Seasons &amp; Episodes</Label>
            <Button type="button" variant="outline" size="sm" onClick={addSeason} className="gap-1">
              <PlusCircle size={14} /> Add Season
            </Button>
          </div>

          {formData.seasons.map((season) => (
            <div key={season.season} className="border border-border/50 rounded-lg overflow-hidden">
              <div
                className="flex items-center justify-between px-4 py-2.5 bg-muted/30 cursor-pointer"
                onClick={() => setExpandedSeason(expandedSeason === season.season ? null : season.season)}
              >
                <span className="font-medium">Season {season.season}</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">{season.episodes.length} ep</span>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); removeSeason(season.season); }}
                    className="text-destructive hover:text-destructive/80 p-1"
                  >
                    <Minus size={14} />
                  </button>
                  {expandedSeason === season.season ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </div>
              </div>

              {expandedSeason === season.season && (
                <div className="p-3 space-y-2">
                  {season.episodes.map((ep) => (
                    <div key={ep.ep} className="grid grid-cols-[40px_1fr_32px] gap-2 items-center">
                      <span className="text-sm text-muted-foreground text-center font-mono">E{ep.ep}</span>
                      <Input
                        placeholder="Episode title"
                        value={ep.title}
                        onChange={(e) => updateEpisode(season.season, ep.ep, "title", e.target.value)}
                        className="h-8 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => removeEpisode(season.season, ep.ep)}
                        className="text-destructive hover:text-destructive/80 flex items-center justify-center"
                        disabled={season.episodes.length <= 1}
                      >
                        <Minus size={14} />
                      </button>
                      <div className="col-start-2 col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input
                          placeholder={formData.isClearCopy ? "Clear-copy episode video URL" : "Episode video URL"}
                          value={ep.url}
                          onChange={(e) => {
                            updateEpisode(season.season, ep.ep, "url", e.target.value);
                            setVideoProcessingStatus(`episode-${season.season}-${ep.ep}`, "ready");
                          }}
                          className="h-8 text-sm"
                        />
                        <MediaUploader
                          kind="video"
                          authMode="admin"
                          onUploaded={(url) => updateEpisode(season.season, ep.ep, "url", url)}
                          onProcessingChange={(status) =>
                            setVideoProcessingStatus(`episode-${season.season}-${ep.ep}`, status)
                          }
                           onUploadStateChange={(uploading) =>
                             setVideoUploadState(`episode-${season.season}-${ep.ep}`, uploading)
                           }
                          label={formData.isClearCopy ? "Upload Clear-Copy Episode" : "Upload Episode Video"}
                        />
                      </div>
                    </div>
                  ))}
                  <Button type="button" variant="ghost" size="sm" onClick={() => addEpisode(season.season)} className="gap-1 text-xs mt-1">
                    <Plus size={12} /> Add Episode
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex justify-end pt-4">
        <Button type="submit" disabled={isPending || videosBlockSubmit}>
          {isPending
            ? "Saving..."
            : hasVideoUpload
              ? "Uploading video..."
              : isEditOpen && hasVideoProcessingFailure
                ? "Streaming preparation failed"
                : isEditOpen && hasVideoProcessing
                  ? "Preparing videos..."
                  : submitText}
        </Button>
      </div>
      {videosBlockSubmit && (
        <p className="text-right text-xs text-muted-foreground">
          {hasVideoUpload
            ? "Wait for the source upload to reach 100%. Streaming chunks will process in the background."
            : hasVideoProcessingFailure
              ? "A video could not be prepared. Re-upload it before saving changes."
              : "Wait until every video is streaming-ready before saving changes."}
        </p>
      )}
    </form>
  );

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <h1 className="text-3xl font-bold tracking-tight">Movie Library</h1>
          <div className="flex gap-4 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search movies..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
            </div>
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => {
                setVideoProcessing({});
                setVideoUploads({});
                setFormData({ ...defaultMovieForm, isSeries: false });
                setExpandedSeason(null);
                setIsCreateOpen(true);
              }}
            >
              <Plus size={16} /> Add Movie
            </Button>
            <Button
              className="gap-2 bg-purple-600 hover:bg-purple-600/90 text-white"
              onClick={() => {
                setVideoProcessing({});
                setFormData({ ...defaultMovieForm, isSeries: true, seasons: [defaultSeason(1)], duration: "" });
                setExpandedSeason(1);
                setIsCreateOpen(true);
              }}
            >
              <Tv size={16} /> Add Series
            </Button>
            <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
              <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{formData.isSeries ? "Add New Series" : "Add New Movie"}</DialogTitle>
                </DialogHeader>
                {renderForm(handleCreate, formData.isSeries ? "Upload Series" : "Upload Movie", isSaving)}
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Edit Movie / Series</DialogTitle></DialogHeader>
            {renderForm(handleUpdate, "Save Changes", isSaving)}
          </DialogContent>
        </Dialog>

        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Movie</TableHead>
                <TableHead>Genre</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Views</TableHead>
                <TableHead className="text-right">Downloads</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Loading movies...</TableCell>
                </TableRow>
              ) : moviesData?.movies && moviesData.movies.length > 0 ? (
                moviesData.movies.map((movie) => (
                  <TableRow key={movie.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <img src={movie.imageUrl} alt={movie.title} className="w-10 h-14 object-cover rounded bg-muted" />
                        <div>
                          <p className="font-medium">{movie.title}</p>
                          <p className="text-xs text-muted-foreground">{movie.year} • {movie.duration}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>{movie.genre}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        {movie.isFree ? (
                          <Badge variant="outline" className="text-blue-500 border-blue-500/30">Free</Badge>
                        ) : (
                          <Badge variant="outline" className="text-amber-500 border-amber-500/30">Premium</Badge>
                        )}
                        {movie.isFeatured && <Badge className="bg-primary/20 text-primary border-none">Featured</Badge>}
                        {movie.isSeries && <Badge variant="outline" className="text-purple-400 border-purple-400/30">Series</Badge>}
                        {movie.isClearCopy && <Badge variant="outline" className="text-emerald-400 border-emerald-400/30">Clear copy · No VJ</Badge>}
                      </div>
                      {!movie.isPublished && (
                        <div className="mt-2 max-w-sm space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant={movie.streamingStatus === "failed" ? "destructive" : "secondary"}>
                              {movie.streamingStatus === "failed" ? "Streaming failed" : "Processing streaming chunks"}
                            </Badge>
                            <span className="text-xs tabular-nums text-muted-foreground">{movie.streamingProgress}%</span>
                          </div>
                          <Progress value={movie.streamingProgress} className="h-1.5" />
                          {movie.videoJobs.filter((job) => job.status === "failed").map((job) => {
                            const filename = job.sourceKey?.split("/").pop()?.replace(/^\d+-[a-f0-9]+-/i, "")
                              || `Video ${job.sourceId.slice(0, 8)}`;
                            return (
                              <div key={job.sourceId} className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <span className="min-w-0 truncate text-xs text-destructive">{filename}: {job.error || "Processing failed"}</span>
                                <div className="flex shrink-0 gap-1">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 gap-1 px-2"
                                    disabled={transcodeActionSource !== null || !job.sourceKey}
                                    onClick={() => void handleFailedTranscodeAction(job.sourceId, "retry")}
                                  >
                                    {transcodeActionSource === job.sourceId
                                      ? <Loader2 size={12} className="animate-spin" />
                                      : <RotateCw size={12} />}
                                    Retry
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 gap-1 px-2 text-destructive hover:text-destructive"
                                    disabled={transcodeActionSource !== null}
                                    onClick={() => void handleFailedTranscodeAction(job.sourceId, "delete")}
                                  >
                                    <Trash2 size={12} />
                                    Delete
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1.5 text-sm font-medium tabular-nums text-foreground">
                        <Eye size={14} className="text-muted-foreground" />
                        {(movie.viewCount ?? 0).toLocaleString()}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1.5 text-sm font-medium tabular-nums text-foreground">
                        <Download size={14} className="text-muted-foreground" />
                        {(downloadsByMovie.get(movie.id) ?? 0).toLocaleString()}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="icon" onClick={() => handleEditOpen(movie)}><Edit size={16} /></Button>
                        <Button variant="ghost" size="icon" className="text-destructive" onClick={() => handleDelete(movie.id)}><Trash2 size={16} /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">No movies found</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {totalPages > 1 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">
              Showing <span className="text-foreground font-medium">{(page - 1) * PAGE_SIZE + 1}</span>–
              <span className="text-foreground font-medium">{Math.min(page * PAGE_SIZE, total)}</span>
              {" "}of <span className="text-foreground font-medium">{total.toLocaleString()}</span>
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="gap-1.5 border-border/50"
              >
                <ChevronLeft size={16} />
                Previous
              </Button>
              <span className="text-sm text-muted-foreground tabular-nums px-2 min-w-[80px] text-center">
                Page <span className="text-foreground font-semibold">{page}</span> of {totalPages}
              </span>
              <Button
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="gap-1.5"
              >
                Next
                <ChevronRight size={16} />
              </Button>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
