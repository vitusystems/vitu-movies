import { useEffect, useState } from "react";
import { VjLayout } from "@/components/vj-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { MediaUploader } from "@/components/video-uploader";
import { useToast } from "@/hooks/use-toast";
import { vjJson } from "@/lib/vj-fetch";
import { useLocation } from "wouter";
import { ChevronDown, ChevronUp, Minus, Plus, PlusCircle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetFeaturedMoviesQueryKey, getListMoviesQueryKey } from "@workspace/api-client-react";
import { openUploadWindow } from "@/components/upload-window-manager";
import { fetchMovieMetadata } from "@/lib/movie-metadata";

interface Episode { ep: number; title: string; url: string; }
interface Season { season: number; episodes: Episode[]; }
const defaultEpisode = (ep: number): Episode => ({ ep, title: "", url: "" });
const defaultSeason = (season: number): Season => ({ season, episodes: [defaultEpisode(1)] });

export default function VjUpload() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [busy, setBusy] = useState(false);
  const [videoSource, setVideoSource] = useState<"upload" | "link">("upload");
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [duplicateMatches, setDuplicateMatches] = useState<Array<{ id: number; title: string; vj: string | null }>>([]);
  const [videoUploads, setVideoUploads] = useState<Record<string, boolean>>({});
  const [expandedSeason, setExpandedSeason] = useState<number | null>(null);
  const [form, setForm] = useState({
    title: "", description: "", genre: "", year: new Date().getFullYear(),
    rating: "PG", duration: "120 min", actors: "", imageUrl: "", videoUrl: "",
    isFree: false, isFeatured: false, isSeries: false, isClearCopy: false,
    seasons: [] as Season[], externalMovieId: "", externalMovieUrl: "", streamingDetails: "",
  });
  const isUploadWindow = new URLSearchParams(window.location.search).has("windowMode");
  const update = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const loadMovieMetadata = async () => {
    setMetadataLoading(true);
    try {
      const metadata = await fetchMovieMetadata(form.externalMovieUrl, form.externalMovieId);
      setForm((current) => ({ ...current, ...metadata }));
      toast({ title: "Movie metadata loaded", description: "Review the details before saving." });
    } catch (error) {
      toast({ title: "Could not load metadata", description: error instanceof Error ? error.message : "Check the lookup URL and try again.", variant: "destructive" });
    } finally { setMetadataLoading(false); }
  };
  const setVideoUploadState = (key: string, uploading: boolean) =>
    setVideoUploads((current) => {
      if (uploading) return { ...current, [key]: true };
      const next = { ...current };
      delete next[key];
      return next;
    });
  const hasVideoUpload = Object.values(videoUploads).some(Boolean);
  const reportUploadProgress = (_key: string, progress: { filename: string; percent: number; active: boolean; status: string } | null) =>
    {
      if (isUploadWindow) window.parent.postMessage({ type: "vitu-upload-progress", progress }, window.location.origin);
    };
  useEffect(() => {
    const title = form.title.trim();
    const externalMovieId = form.externalMovieId.trim();
    const videoUrl = form.videoUrl.trim();
    if (!title && !externalMovieId && !videoUrl) { setDuplicateMatches([]); return; }
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ title, externalMovieId, videoUrl });
      void vjJson<typeof duplicateMatches>(`/api/sub-admins/me/movies/duplicates?${params}`).then(setDuplicateMatches).catch(() => setDuplicateMatches([]));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [form.title, form.externalMovieId, form.videoUrl]);
  const addSeason = () => {
    const season = form.seasons.length + 1;
    update("seasons", [...form.seasons, defaultSeason(season)]);
    setExpandedSeason(season);
  };
  const removeSeason = (season: number) =>
    update("seasons", form.seasons.filter((item) => item.season !== season).map((item, index) => ({ ...item, season: index + 1 })));
  const addEpisode = (season: number) => update("seasons", form.seasons.map((item) =>
    item.season === season ? { ...item, episodes: [...item.episodes, defaultEpisode(item.episodes.length + 1)] } : item,
  ));
  const removeEpisode = (season: number, ep: number) => update("seasons", form.seasons.map((item) =>
    item.season === season
      ? { ...item, episodes: item.episodes.filter((episode) => episode.ep !== ep).map((episode, index) => ({ ...episode, ep: index + 1 })) }
      : item,
  ));
  const updateEpisode = (season: number, ep: number, field: keyof Episode, value: string) =>
    update("seasons", form.seasons.map((item) => item.season === season
      ? { ...item, episodes: item.episodes.map((episode) => episode.ep === ep ? { ...episode, [field]: value } : episode) }
      : item));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.isSeries && !form.videoUrl) { toast({ title: "Please enter or upload a video URL", variant: "destructive" }); return; }
    if (form.isSeries && (!form.seasons.length || form.seasons.some((season) =>
      !season.episodes.length || season.episodes.some((episode) => !episode.title.trim() || !episode.url.trim()),
    ))) {
      toast({ title: "Complete every series episode title and video URL", variant: "destructive" }); return;
    }
    if (hasVideoUpload) return;
    setBusy(true);
    try {
      const payload = {
        ...form,
        videoUrl: form.isSeries ? form.seasons[0]?.episodes[0]?.url.trim() : form.videoUrl,
        seasons: form.isSeries ? form.seasons : null,
        externalMovieId: form.externalMovieId || null,
        externalMovieUrl: form.externalMovieUrl || null,
      };
      const create = (extra: Record<string, unknown> = {}) =>
        vjJson("/api/sub-admins/me/movies", { method: "POST", body: JSON.stringify({ ...payload, ...extra }) });
      try {
        await create();
      } catch (err) {
        const match = err instanceof Error && /^DUPLICATE_MOVIE:(\d+):/.exec(err.message);
        if (!match) throw err;
        const choice = window.prompt(
          "This title or Movie ID already exists. Enter 1 to add a linked VJ translation, or 2 to add a linked non-translated copy. VJs can’t overwrite another VJ’s movie. Cancel to go back.",
        );
        const actions: Record<string, string> = { "1": "translation", "2": "clear_copy" };
        if (!choice || !actions[choice]) return;
        await create({ duplicateAction: actions[choice], duplicateOfId: Number(match[1]) });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListMoviesQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetFeaturedMoviesQueryKey() }),
      ]);
      toast({ title: "Movie saved as a draft", description: "Publish it after streaming preparation is verified." });
      setLocation("/vj/movies");
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setBusy(false); }
  };

  if (!isUploadWindow) {
    return (
      <VjLayout>
        <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-border bg-card p-8 text-center shadow-lg">
          <h1 className="text-2xl font-semibold">Movie uploads</h1>
          <p className="mt-2 text-sm text-muted-foreground">Open a floating upload window. It stays available while you move around the dashboard.</p>
          <Button type="button" className="mt-5" data-testid="button-open-vj-upload-window" onClick={() => openUploadWindow("vj")}>Open upload window</Button>
        </div>
      </VjLayout>
    );
  }

  return (
    <VjLayout>
      <div className="max-w-3xl space-y-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Upload Movie</h1>
          <p className="mt-1 text-sm text-muted-foreground">Add all movie details, then enter URLs or upload media to Wasabi.</p>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-xl border border-border/50 bg-card p-5">
          {duplicateMatches.length > 0 && <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
            <strong>Possible duplicate found.</strong> {duplicateMatches.map((movie) => `"${movie.title}"${movie.vj ? ` · ${movie.vj}` : ""} (ID ${movie.id})`).join(", ")}. Choose an upload option when you submit.
          </div>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Title" required value={form.title} onChange={(e) => update("title", e.target.value)} />
            <Field label="Movie ID (any source)" value={form.externalMovieId} onChange={(e) => update("externalMovieId", e.target.value)} />
          </div>
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <div className="space-y-2">
              <Label>Metadata lookup URL (optional)</Label>
              <Input type="url" value={form.externalMovieUrl} onChange={(e) => update("externalMovieUrl", e.target.value)} placeholder="HTTPS JSON URL; use {id} or ?id=..." />
              <p className="text-xs text-muted-foreground">Returns JSON fields such as title, cast, runtime, and streamingDetails; the source must allow browser requests.</p>
            </div>
            <Button type="button" variant="outline" className="self-end" disabled={metadataLoading || !form.externalMovieUrl.trim()} onClick={() => void loadMovieMetadata()}>
              {metadataLoading ? "Loading…" : "Load metadata"}
            </Button>
          </div>
          <div className="space-y-1"><Label>Description (optional)</Label><Textarea rows={3} value={form.description} onChange={(e) => update("description", e.target.value)} /></div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Year (optional)" type="number" value={form.year} onChange={(e) => update("year", parseInt(e.target.value, 10) || new Date().getFullYear())} />
            <Field label="Rating (optional)" value={form.rating} onChange={(e) => update("rating", e.target.value)} />
            <Field label="Duration (optional)" value={form.duration} onChange={(e) => update("duration", e.target.value)} />
          </div>
          <Field label="Genre (optional)" value={form.genre} onChange={(e) => update("genre", e.target.value)} />
          <Field label="Actors / Cast (optional)" value={form.actors} onChange={(e) => update("actors", e.target.value)} placeholder="e.g. Kansiime Anne, Salvado..." />
          <Field label="Streaming details (optional)" value={form.streamingDetails} onChange={(e) => update("streamingDetails", e.target.value)} />
          <p className="text-sm text-muted-foreground">Movie VJ: your VJ account</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <MediaField label="Poster Image URL (optional)" value={form.imageUrl} onChange={(value) => update("imageUrl", value)} kind="image" />
            {!form.isSeries && (
              <div className="space-y-2">
                <Label>Video source</Label>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant={videoSource === "upload" ? "default" : "outline"} onClick={() => setVideoSource("upload")}>Upload video</Button>
                  <Button type="button" size="sm" variant={videoSource === "link" ? "default" : "outline"} onClick={() => setVideoSource("link")}>Movie link</Button>
                </div>
                {videoSource === "link" ? (
                  <>
                    <Field label="Direct HTTPS video-file URL" required value={form.videoUrl} onChange={(e) => update("videoUrl", e.target.value)} placeholder="https://cdn.example.com/videos/movie" />
                    <p className="text-xs text-muted-foreground">Use the direct video-file URL, not a webpage or share link. An .mp4 suffix is not required.</p>
                  </>
                ) : (
                  <MediaField label={form.isClearCopy ? "Clear-Copy Video URL" : "Video URL"} value={form.videoUrl} onChange={(value) => update("videoUrl", value)} onUploaded={(value) => update("videoUrl", value)} onUploadStateChange={(uploading) => setVideoUploadState("movie", uploading)} onProgressChange={(progress) => reportUploadProgress("movie", progress)} kind="video" />
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-6 border-y border-border/50 py-3">
            <Check id="vj-is-free" checked={form.isFree} onChange={(value) => update("isFree", value)} label="Free movie" />
            <Check id="vj-is-featured" checked={form.isFeatured} onChange={(value) => update("isFeatured", value)} label="Featured (Hero)" />
            <Check id="vj-is-series" checked={form.isSeries} onChange={(value) => {
              update("isSeries", value);
              if (value && !form.seasons.length) { update("seasons", [defaultSeason(1)]); setExpandedSeason(1); }
            }} label="Is Series" />
            <Check id="vj-is-clear-copy" checked={form.isClearCopy} onChange={(value) => update("isClearCopy", value)} label="Clear copy (no VJ credit)" />
          </div>
          {form.isSeries && (
            <div className="space-y-3">
              <div className="flex items-center justify-between"><Label className="text-base font-semibold">Seasons &amp; Episodes</Label><Button type="button" variant="outline" size="sm" onClick={addSeason} className="gap-1"><PlusCircle size={14} /> Add Season</Button></div>
              {form.seasons.map((season) => (
                <div key={season.season} className="overflow-hidden rounded-lg border border-border/50">
                  <div className="flex cursor-pointer items-center justify-between bg-muted/30 px-4 py-2.5" onClick={() => setExpandedSeason(expandedSeason === season.season ? null : season.season)}>
                    <span className="font-medium">Season {season.season}</span>
                    <div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{season.episodes.length} ep</span><button type="button" onClick={(event) => { event.stopPropagation(); removeSeason(season.season); }} className="p-1 text-destructive"><Minus size={14} /></button>{expandedSeason === season.season ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</div>
                  </div>
                  {expandedSeason === season.season && <div className="space-y-2 p-3">
                    {season.episodes.map((episode) => <div key={episode.ep} className="grid grid-cols-[40px_1fr_32px] items-center gap-2">
                      <span className="text-center font-mono text-sm text-muted-foreground">E{episode.ep}</span>
                      <Input required placeholder="Episode title" value={episode.title} onChange={(e) => updateEpisode(season.season, episode.ep, "title", e.target.value)} className="h-8 text-sm" />
                      <button type="button" onClick={() => removeEpisode(season.season, episode.ep)} disabled={season.episodes.length <= 1} className="flex items-center justify-center text-destructive"><Minus size={14} /></button>
                     <div className="col-start-2 col-span-2 space-y-2">
                       <Input
                         required
                         placeholder="Episode video URL"
                         value={episode.url}
                         onChange={(e) => {
                           updateEpisode(season.season, episode.ep, "url", e.target.value);
                         }}
                         className="h-8 text-sm"
                       />
                       <MediaUploader
                         kind="video"
                         authMode="vj"
                         onUploaded={(url) => updateEpisode(season.season, episode.ep, "url", url)}
                          onUploadStateChange={(uploading) => setVideoUploadState(`episode:${season.season}:${episode.ep}`, uploading)}
                          onProgressChange={(progress) => reportUploadProgress(`episode:${season.season}:${episode.ep}`, progress)}
                         label="Upload Episode Video to Wasabi"
                       />
                     </div>
                    </div>)}
                    <Button type="button" variant="ghost" size="sm" onClick={() => addEpisode(season.season)} className="gap-1 text-xs"><Plus size={12} /> Add Episode</Button>
                  </div>}
                </div>
              ))}
            </div>
          )}
          {hasVideoUpload && (
            <p role="status" className="text-sm text-muted-foreground">
              Finish each source upload before publishing.
            </p>
          )}
          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={busy || hasVideoUpload} className="bg-purple-600 hover:bg-purple-600/90">
              {busy ? "Saving..." : hasVideoUpload ? "Uploading video..." : form.isSeries ? "Upload Series" : "Upload Movie"}
            </Button>
          </div>
        </form>
      </div>
    </VjLayout>
  );
}

function Field({ label, required, ...props }: { label: string; required?: boolean } & React.ComponentProps<typeof Input>) {
  return <div className="space-y-1"><Label>{label}</Label><Input required={required} {...props} /></div>;
}
function Check({ id, checked, onChange, label }: { id: string; checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return <div className="flex items-center gap-2"><Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(value === true)} /><Label htmlFor={id}>{label}</Label></div>;
}
function MediaField({
  label,
  value,
  onChange,
  onUploaded,
  onUploadStateChange,
  onProgressChange,
  kind,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onUploaded?: (value: string) => void;
  onUploadStateChange?: (uploading: boolean) => void;
  onProgressChange?: (progress: { filename: string; percent: number; active: boolean; status: string } | null) => void;
  kind: "image" | "video";
}) {
  return <div className="space-y-2"><Label>{label}</Label><Input required value={value} onChange={(e) => onChange(e.target.value)} placeholder="paste URL or upload below" />{kind === "image" && value && <img src={value} alt="Poster preview" className="max-h-40 w-full rounded border border-border/40 bg-muted/20 object-contain" />}<MediaUploader kind={kind} authMode="vj" onUploaded={onUploaded ?? onChange} onUploadStateChange={onUploadStateChange} onProgressChange={onProgressChange} label={kind === "image" ? "Upload Poster to Wasabi" : "Upload Video to Wasabi"} /></div>;
}