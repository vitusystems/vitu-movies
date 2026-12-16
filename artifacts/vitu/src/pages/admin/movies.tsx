import { useState, useEffect, useMemo } from "react";
import {
  getGetFeaturedMoviesQueryKey,
  getGetMovieDownloadsQueryKey,
  getListMoviesQueryKey,
  useListGenres,
  useGetMovieDownloads,
  type AdminMovieListResponse,
} from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Edit, Trash2, Search, PlusCircle, Minus, ChevronDown, ChevronUp, Eye, Heart, Download, ChevronLeft, ChevronRight, Tv, Minimize2, Maximize2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { MediaUploader, type UploadProgressInfo } from "@/components/video-uploader";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminJson } from "@/lib/vj-fetch";
import { Progress } from "@/components/ui/progress";
import { Link } from "wouter";
import { openUploadWindow } from "@/components/upload-window-manager";
import { MovieShareButton } from "@/components/movie-share-button";
import { DEFAULT_MOVIE_CATEGORY_THEME, normalizeMovieCategory, parseMovieCategoryThemes, type MovieCategoryTheme } from "@/components/movie-category-theme";
import { useSiteSettings } from "@/hooks/use-settings";
import { getVideoUploadRecovery } from "@/lib/video-upload-recovery";

interface Episode { ep: number; title: string; url: string; }
interface Season { season: number; episodes: Episode[]; }

const defaultEpisode = (ep: number): Episode => ({ ep, title: "", url: "" });
const defaultSeason = (season: number): Season => ({ season, episodes: [defaultEpisode(1)] });
const hasCompleteSeriesEpisodes = (seasons: Season[]) =>
  seasons.length > 0 && seasons.every((season) =>
    season.episodes.length > 0 && season.episodes.every((episode) => episode.title.trim() && episode.url.trim()),
  );

export default function AdminMovies() {
  const uploadParams = new URLSearchParams(window.location.search);
  const isUploadWindow = uploadParams.has("windowMode");
  const resumeUploadId = uploadParams.get("resumeUploadId");
  const resumeTarget = uploadParams.get("resumeTarget") ?? "movie";
  const [isRecoveryReady, setIsRecoveryReady] = useState(!resumeUploadId);
  const [search, setSearch] = useState(() => uploadParams.get("search") ?? "");
  const [isCreateOpen, setIsCreateOpen] = useState(() => uploadParams.get("newUpload") === "1" || !!resumeUploadId);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [isSaving, setIsSaving] = useState(false);
  const [publishingMovieId, setPublishingMovieId] = useState<number | null>(null);
  const [videoUploads, setVideoUploads] = useState<Record<string, boolean>>({});
  const [videoSource, setVideoSource] = useState<"upload" | "link">("upload");
  const [imageSource, setImageSource] = useState<"upload" | "link">("upload");
  const [duplicateMatches, setDuplicateMatches] = useState<Array<{ id: number; title: string; vj: string | null }>>([]);
  const [uploadProgress, setUploadProgress] = useState<Record<string, UploadProgressInfo>>({});
  const [isCreateMinimized, setIsCreateMinimized] = useState(false);
  const PAGE_SIZE = 15;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: genreNames = [], isLoading: isLoadingGenres } = useListGenres();
  const { data: siteSettings } = useSiteSettings();
  const categoryThemes = useMemo(
    () => parseMovieCategoryThemes(siteSettings?.movie_category_themes),
    [siteSettings?.movie_category_themes],
  );
  const [selectedThemeGenre, setSelectedThemeGenre] = useState("");
  const [themeDraft, setThemeDraft] = useState<MovieCategoryTheme>(DEFAULT_MOVIE_CATEGORY_THEME);
  const [isSavingTheme, setIsSavingTheme] = useState(false);
  useEffect(() => {
    if (!genreNames.length) return;
    setSelectedThemeGenre((current) => genreNames.includes(current) ? current : genreNames[0]);
  }, [genreNames]);
  useEffect(() => {
    if (!selectedThemeGenre) return;
    setThemeDraft(categoryThemes[normalizeMovieCategory(selectedThemeGenre)] ?? DEFAULT_MOVIE_CATEGORY_THEME);
  }, [selectedThemeGenre, categoryThemes]);
  const invalidateCatalog = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: getListMoviesQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetFeaturedMoviesQueryKey() }),
    queryClient.invalidateQueries({ queryKey: ["admin-movies"] }),
  ]);
  const saveCategoryTheme = async (nextThemes: Record<string, MovieCategoryTheme>) => {
    setIsSavingTheme(true);
    try {
      await adminJson("/api/settings", {
        method: "PUT",
        body: JSON.stringify({ movie_category_themes: JSON.stringify(nextThemes) }),
      });
      await queryClient.invalidateQueries({ queryKey: ["site-settings"] });
      toast({ title: "Category colors saved" });
    } catch (error) {
      toast({
        title: "Could not save category colors",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setIsSavingTheme(false);
    }
  };
  const handleSaveCategoryTheme = () => {
    const key = normalizeMovieCategory(selectedThemeGenre);
    if (!key) return;
    void saveCategoryTheme({ ...categoryThemes, [key]: themeDraft });
  };
  const handleResetCategoryTheme = () => {
    const key = normalizeMovieCategory(selectedThemeGenre);
    if (!key) return;
    const next = { ...categoryThemes };
    delete next[key];
    void saveCategoryTheme(next);
  };

  const { data: moviesData, isLoading, error: moviesError } = useQuery({
    queryKey: ["admin-movies", search, page],
    queryFn: () => {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String((page - 1) * PAGE_SIZE),
      });
      if (search.trim()) params.set("search", search.trim());
      return adminJson<AdminMovieListResponse>(`/api/movies/admin?${params.toString()}`);
    },
    enabled: !isUploadWindow,
    staleTime: 30_000,
    refetchInterval: isUploadWindow ? false : 3_000,
    refetchIntervalInBackground: !isUploadWindow,
  });

  const { data: downloadsData } = useGetMovieDownloads({
    query: { queryKey: getGetMovieDownloadsQueryKey(), enabled: !isUploadWindow, staleTime: 60_000 },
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

  const [formData, setFormData] = useState(() => {
    return uploadParams.get("series") === "1"
      ? { ...defaultMovieForm, isSeries: true, seasons: [defaultSeason(1)], duration: "" }
      : { ...defaultMovieForm, title: uploadParams.get("title") ?? "" };
  });
  useEffect(() => {
    const title = formData.title.trim();
    const videoUrl = formData.videoUrl.trim();
    if (!title && !videoUrl) { setDuplicateMatches([]); return; }
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ title, videoUrl });
      void adminJson<typeof duplicateMatches>(`/api/movies/admin/duplicates?${params}`).then(setDuplicateMatches).catch(() => setDuplicateMatches([]));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [formData.title, formData.videoUrl]);
  const [expandedSeason, setExpandedSeason] = useState<number | null>(null);
  useEffect(() => {
    if (!resumeUploadId) return;
    let cancelled = false;
    void getVideoUploadRecovery(resumeUploadId).then((stored) => {
      if (cancelled) return;
      const metadata = stored?.recovery.metadata;
      if (metadata && typeof metadata === "object") {
        const restored = { ...defaultMovieForm, ...(metadata as Partial<typeof defaultMovieForm>) };
        if (!Array.isArray(restored.seasons)) restored.seasons = [];
        setFormData(restored);
        setVideoSource("upload");
        if (resumeTarget.startsWith("episode-")) {
          const seasonNumber = Number(resumeTarget.split("-")[1]);
          if (Number.isInteger(seasonNumber)) setExpandedSeason(seasonNumber);
        }
      }
    }).catch((error) => {
      console.error("Could not restore the saved movie form", error);
    }).finally(() => {
      if (!cancelled) setIsRecoveryReady(true);
    });
    return () => { cancelled = true; };
  }, [resumeUploadId]);
  const hasVideoUpload = Object.values(videoUploads).some(Boolean);
  const videosBlockSubmit = hasVideoUpload;
  const setVideoUploadState = (key: string, uploading: boolean) =>
    setVideoUploads((current) => {
      if (uploading) return { ...current, [key]: true };
      const next = { ...current };
      delete next[key];
      return next;
    });
  const reportUploadProgress = (key: string, progress: UploadProgressInfo | null) => {
    if (isUploadWindow) window.parent.postMessage({ type: "vitu-upload-progress", progress }, window.location.origin);
    setUploadProgress((current) => {
      if (progress) return { ...current, [key]: progress };
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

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
      const create = (extra: Record<string, unknown> = {}) =>
        adminJson("/api/movies", { method: "POST", body: JSON.stringify({ ...payload, ...extra }) });
      try {
        await create();
      } catch (error) {
        const match = error instanceof Error && /^DUPLICATE_MOVIE:(\d+):/.exec(error.message);
        if (!match) throw error;
        const choice = window.prompt(
          "This title or Movie Link already exists. Enter 1 to overwrite it, 2 to add a linked VJ translation, or 3 to add a linked non-translated copy. Cancel to go back.",
        );
        const actions: Record<string, string> = { "1": "overwrite", "2": "translation", "3": "clear_copy" };
        if (!choice || !actions[choice]) return;
        await create({ duplicateAction: actions[choice], duplicateOfId: Number(match[1]) });
      }
      setIsCreateOpen(false);
      setIsCreateMinimized(false);
      setVideoUploads({});
      setUploadProgress({});
      setFormData(defaultMovieForm);
      toast({ title: "Movie saved as a draft", description: "Publish it after streaming preparation is verified." });
      await invalidateCatalog();
    } catch (error) {
      toast({
        title: "Could not create movie",
        description: error instanceof Error ? error.message : "Please check the uploaded video and try again.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditOpen = (movie: any) => {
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
      setVideoUploads({});
      toast({ title: "Movie updated successfully" });
      await invalidateCatalog();
    } catch (error) {
      toast({
        title: "Could not update movie",
        description: error instanceof Error ? error.message : "Please check the uploaded video and try again.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handlePublish = async (movieId: number) => {
    setPublishingMovieId(movieId);
    try {
      await adminJson(`/api/movies/${movieId}/publish`, { method: "POST" });
      toast({ title: "Movie published", description: "Its verified stream is now available to viewers." });
      await invalidateCatalog();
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

  const renderForm = (onSubmit: (e: React.FormEvent) => void, submitText: string, isPending: boolean) => (
    <form onSubmit={onSubmit} className="space-y-4">
      {duplicateMatches.length > 0 && <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
        <strong>Possible duplicate found.</strong> {duplicateMatches.map((movie) => `"${movie.title}"${movie.vj ? ` · ${movie.vj}` : ""} (ID ${movie.id})`).join(", ")}. Choose an upload option when you submit.
      </div>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label>Title <span aria-hidden="true">*</span></Label>
          <Input required value={formData.title} onChange={e => setFormData({ ...formData, title: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label>Genre <span aria-hidden="true">*</span></Label>
          <Input required value={formData.genre} onChange={e => setFormData({ ...formData, genre: e.target.value })} />
        </div>
      </div>

      <div className="space-y-2">
        <Label>Description <span aria-hidden="true">*</span></Label>
        <Textarea required value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} rows={3} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Poster image <span aria-hidden="true">*</span></Label>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant={imageSource === "upload" ? "default" : "outline"} onClick={() => { setImageSource("upload"); setFormData((current) => ({ ...current, imageUrl: "" })); }}>Upload image</Button>
            <Button type="button" size="sm" variant={imageSource === "link" ? "default" : "outline"} onClick={() => { setImageSource("link"); setFormData((current) => ({ ...current, imageUrl: "" })); }}>Image link</Button>
          </div>
          {imageSource === "link" ? (
            <Input required value={formData.imageUrl} onChange={e => setFormData({ ...formData, imageUrl: e.target.value })} placeholder="https://example.com/poster.jpg" />
          ) : (
            <MediaUploader kind="image" authMode="admin" onUploaded={(url) => setFormData(f => ({ ...f, imageUrl: url }))} label="Upload Poster to Wasabi" />
          )}
        </div>
        {!formData.isSeries && (
          <div className="space-y-2">
            <Label>{videoSource === "link" ? "Movie Link (direct HTTPS video URL)" : formData.isClearCopy ? "Clear-Copy Video URL" : "Video URL"}</Label>
            <div className="mb-2 flex gap-2">
              <Button type="button" size="sm" variant={videoSource === "upload" ? "default" : "outline"} onClick={() => setVideoSource("upload")}>Upload video</Button>
              <Button type="button" size="sm" variant={videoSource === "link" ? "default" : "outline"} onClick={() => setVideoSource("link")}>Movie link</Button>
            </div>
            <Input required value={formData.videoUrl} onChange={e => setFormData({ ...formData, videoUrl: e.target.value })} placeholder={videoSource === "link" ? "https://cdn.example.com/videos/movie" : "video URL or upload below"} />
            {videoSource === "link" && <p className="text-xs text-muted-foreground">Use a direct video-file URL, not a webpage or share link. The URL does not need an .mp4 suffix.</p>}
            {videoSource === "upload" && <MediaUploader
              kind="video"
              authMode="admin"
              onUploaded={(url) => setFormData(f => ({ ...f, videoUrl: url }))}
              onUploadStateChange={(uploading) => setVideoUploadState("movie", uploading)}
              onProgressChange={(progress) => reportUploadProgress("movie", progress)}
              recoveryId={resumeTarget === "movie" ? resumeUploadId ?? undefined : undefined}
              recoveryTarget="movie"
              recoveryMetadata={formData}
              label={formData.isClearCopy ? "Upload Clear-Copy Video to Wasabi" : "Upload Video to Wasabi"}
            />}
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label>Year <span aria-hidden="true">*</span></Label>
          <Input required type="number" value={formData.year} onChange={e => setFormData({ ...formData, year: parseInt(e.target.value) })} />
        </div>
        <div className="space-y-2">
          <Label>Rating <span aria-hidden="true">*</span></Label>
          <Input required value={formData.rating} onChange={e => setFormData({ ...formData, rating: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label>Duration <span aria-hidden="true">*</span></Label>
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
          <Label>Actors / Cast <span aria-hidden="true">*</span></Label>
          <Input required value={formData.actors} placeholder="e.g. Kansiime Anne, Salvado..." onChange={e => setFormData({ ...formData, actors: e.target.value })} />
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
          <Label>Movie VJ <span aria-hidden="true">*</span></Label>
          <Input required={!formData.isClearCopy} value={formData.vj} placeholder="e.g. VJ Junior, VJ Shiru..." onChange={e => setFormData({ ...formData, vj: e.target.value })} />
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
                          onChange={(e) => updateEpisode(season.season, ep.ep, "url", e.target.value)}
                          className="h-8 text-sm"
                        />
                        <MediaUploader
                          kind="video"
                          authMode="admin"
                          recoveryId={resumeTarget === `episode-${season.season}-${ep.ep}` ? resumeUploadId ?? undefined : undefined}
                          recoveryTarget={`episode-${season.season}-${ep.ep}`}
                          recoveryMetadata={formData}
                          onUploaded={(url) => updateEpisode(season.season, ep.ep, "url", url)}
                          onUploadStateChange={(uploading) =>
                            setVideoUploadState(`episode-${season.season}-${ep.ep}`, uploading)
                          }
                          onProgressChange={(progress) => reportUploadProgress(`episode-${season.season}-${ep.ep}`, progress)}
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
              : submitText}
        </Button>
      </div>
      {videosBlockSubmit && (
        <p className="text-right text-xs text-muted-foreground">
          Wait for the source upload to finish before saving.
        </p>
      )}
    </form>
  );

  if (isUploadWindow) {
    return (
      <AdminLayout>
        <div className="mx-auto max-w-3xl space-y-4">
          <h1 className="text-2xl font-bold">Upload Movie</h1>
          {isRecoveryReady
            ? renderForm(handleCreate, formData.isSeries ? "Upload Series" : "Upload Movie", isSaving)
            : <p role="status" className="py-8 text-center text-sm text-muted-foreground">Restoring saved upload details…</p>}
        </div>
      </AdminLayout>
    );
  }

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
                openUploadWindow("admin", false);
              }}
            >
              <Plus size={16} /> Add Movie
            </Button>
            <Button
              className="gap-2 bg-purple-600 hover:bg-purple-600/90 text-white"
              onClick={() => {
                openUploadWindow("admin", true);
              }}
            >
              <Tv size={16} /> Add Series
            </Button>
            <Dialog open={isCreateOpen} modal={!isCreateMinimized} onOpenChange={(open) => {
              if (isUploadWindow && !open) return;
              if (!open && hasVideoUpload) {
                setIsCreateMinimized(true);
                return;
              }
              setIsCreateOpen(open);
              if (!open) setIsCreateMinimized(false);
            }}>
              <DialogContent
                overlayClassName={isCreateMinimized ? "hidden" : undefined}
                className={isCreateMinimized
                  ? "fixed bottom-4 right-4 left-auto top-auto w-[min(26rem,calc(100vw-2rem))] max-h-[45vh] translate-x-0 translate-y-0 overflow-y-auto"
                  : "max-w-2xl max-h-[90vh] overflow-y-auto"}
              >
                <DialogHeader className="flex-row items-center justify-between space-y-0 pr-8">
                  <DialogTitle>{formData.isSeries ? "Add New Series" : "Add New Movie"}</DialogTitle>
                  {!isUploadWindow && <Button type="button" variant="ghost" size="sm" data-testid={isCreateMinimized ? "button-maximize-movie-upload" : "button-minimize-movie-upload"} onClick={() => setIsCreateMinimized((value) => !value)} aria-label={isCreateMinimized ? "Maximize upload window" : "Minimize upload window"}>
                    {isCreateMinimized ? <Maximize2 size={16} /> : <Minimize2 size={16} />}
                  </Button>}
                </DialogHeader>
                <div style={{ display: isCreateMinimized ? "none" : undefined }}>
                  {isRecoveryReady
                    ? renderForm(handleCreate, formData.isSeries ? "Upload Series" : "Upload Movie", isSaving)
                    : <p role="status" className="py-8 text-center text-sm text-muted-foreground">Restoring saved upload details…</p>}
                </div>
                {isCreateMinimized && (
                  <div className="space-y-3">
                    <p className="text-sm font-medium">Movie upload progress</p>
                    {Object.entries(uploadProgress).map(([key, item]) => (
                      <div key={key} className="space-y-1">
                        <div className="flex justify-between gap-2 text-xs"><span className="truncate">{item.filename}</span><span>{item.percent}%</span></div>
                        <Progress value={item.percent} className="h-2" />
                        {item.totalBytes !== undefined && <p className="text-xs text-muted-foreground">Remaining {formatUploadBytes(item.remainingBytes ?? item.totalBytes)} of {formatUploadBytes(item.totalBytes)}</p>}
                        <p className="text-xs text-muted-foreground">{item.status}</p>
                      </div>
                    ))}
                    <Button type="button" className="w-full" data-testid="button-restore-movie-upload" onClick={() => setIsCreateMinimized(false)}>Restore upload window</Button>
                    <Link href="/admin/movies?newUpload=1" target="_blank" rel="noreferrer" data-testid="link-open-another-movie-upload" className="block text-center text-sm text-primary hover:underline">
                      Open another movie upload
                    </Link>
                  </div>
                )}
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <section className="rounded-xl border border-border bg-card p-4 sm:p-5" data-testid="section-category-themes">
          <div className="mb-4">
            <h2 className="text-lg font-semibold">Category row colors</h2>
            <p className="mt-1 text-sm text-muted-foreground">Choose a category and set its row background, accent, and text colors. The saved theme appears on the home page and its movie cards.</p>
          </div>
          {isLoadingGenres ? (
            <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">Loading movie categories…</p>
          ) : genreNames.length ? (
            <div className="grid gap-4 lg:grid-cols-[minmax(12rem,0.8fr)_2fr]">
              <div className="space-y-2">
                <Label htmlFor="category-theme-genre">Movie category</Label>
                <select
                  id="category-theme-genre"
                  data-testid="select-category-theme-genre"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={selectedThemeGenre}
                  onChange={(event) => setSelectedThemeGenre(event.target.value)}
                >
                  {genreNames.map((genre) => <option key={genre} value={genre}>{genre}</option>)}
                </select>
                <div
                  className="rounded-lg border p-4"
                  style={{ backgroundColor: themeDraft.backgroundColor, borderColor: themeDraft.accentColor, color: themeDraft.textColor }}
                  data-testid="preview-category-theme"
                >
                  <p className="text-xs opacity-75">Preview</p>
                  <p className="mt-1 font-semibold">{selectedThemeGenre}</p>
                  <p className="mt-2 text-xs">Movie title · 1.2k views · 80 likes</p>
                </div>
              </div>
              <div className="flex flex-col justify-between gap-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  {([
                    ["backgroundColor", "Row background"],
                    ["accentColor", "Accent"],
                    ["textColor", "Text"],
                  ] as const).map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
                      <span>{label}</span>
                      <input
                        type="color"
                        aria-label={`${label} color`}
                        data-testid={`input-category-theme-${key}`}
                        className="h-9 w-12 cursor-pointer rounded border border-border bg-background p-1"
                        value={themeDraft[key]}
                        onChange={(event) => setThemeDraft((current) => ({ ...current, [key]: event.target.value }))}
                      />
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button data-testid="button-save-category-theme" disabled={isSavingTheme || !selectedThemeGenre} onClick={handleSaveCategoryTheme}>
                    {isSavingTheme ? "Saving…" : `Save ${selectedThemeGenre} colors`}
                  </Button>
                  <Button data-testid="button-reset-category-theme" variant="outline" disabled={isSavingTheme || !categoryThemes[normalizeMovieCategory(selectedThemeGenre)]} onClick={handleResetCategoryTheme}>
                    Reset to default
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">Add a movie with a category first to customize category colors.</p>
          )}
        </section>

        <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Edit Movie / Series</DialogTitle></DialogHeader>
            {renderForm(handleUpdate, "Save Changes", isSaving)}
          </DialogContent>
        </Dialog>

        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          {moviesError && <p role="alert" className="p-3 text-sm text-destructive">Could not refresh movie preparation status. {moviesError.message}</p>}
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Movie</TableHead>
                <TableHead>Genre</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Views</TableHead>
                <TableHead className="text-right">Likes</TableHead>
                <TableHead className="text-right">Downloads</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Loading movies...</TableCell>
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
                      <div className="mt-2">
                        <Badge variant={movie.isPublished ? "secondary" : "outline"}>
                          {movie.isPublished ? "Published" : "Draft"}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1.5 text-sm font-medium tabular-nums text-foreground">
                        <Eye size={14} className="text-muted-foreground" />
                        {(movie.viewCount ?? 0).toLocaleString()}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1.5 text-sm font-medium tabular-nums text-foreground">
                        <Heart size={14} className="text-muted-foreground" />
                        {(movie.likeCount ?? 0).toLocaleString()}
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
                        <MovieShareButton movie={movie} />
                        {!movie.isPublished && movie.streamingReady && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={publishingMovieId === movie.id}
                            onClick={() => void handlePublish(movie.id)}
                          >
                            {publishingMovieId === movie.id ? "Publishing…" : "Publish"}
                          </Button>
                        )}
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

function formatUploadBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}
