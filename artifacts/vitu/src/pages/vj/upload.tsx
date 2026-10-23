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
  const [advancedUploadEnabled, setAdvancedUploadEnabled] = useState(false);
  const [uploadMode, setUploadMode] = useState<"manual" | "ids">("manual");
  const [catalog, setCatalog] = useState<"tmdb" | "imdb">("tmdb");
  const [lookupId, setLookupId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [hasSavedTmdbKey, setHasSavedTmdbKey] = useState(false);
  const [credentialSetupOpen, setCredentialSetupOpen] = useState(false);
  const [credentialPin, setCredentialPin] = useState("");
  const [revealedApiKey, setRevealedApiKey] = useState("");
  const [credentialBusy, setCredentialBusy] = useState(false);
  const [externalMovieId, setExternalMovieId] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [duplicateMatches, setDuplicateMatches] = useState<Array<{ id: number; title: string; vj: string | null }>>([]);
  const [videoUploads, setVideoUploads] = useState<Record<string, boolean>>({});
  const [expandedSeason, setExpandedSeason] = useState<number | null>(null);
  const [form, setForm] = useState({
    title: "", description: "", genre: "", year: new Date().getFullYear(),
    rating: "PG", duration: "120 min", actors: "", imageUrl: "", videoUrl: "",
    isFree: false, isFeatured: false, isSeries: false, isClearCopy: false,
    seasons: [] as Season[],
  });
  const isUploadWindow = new URLSearchParams(window.location.search).has("windowMode");
  const update = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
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
    void vjJson<{ advancedUploadEnabled?: boolean; hasTmdbApiKey?: boolean }>("/api/sub-admins/me")
      .then((profile) => {
        setAdvancedUploadEnabled(profile.advancedUploadEnabled === true);
        setHasSavedTmdbKey(profile.hasTmdbApiKey === true);
      })
      .catch(() => setAdvancedUploadEnabled(false));
  }, []);
  useEffect(() => {
    const title = form.title.trim();
    const videoUrl = form.videoUrl.trim();
    if (!title && !videoUrl) { setDuplicateMatches([]); return; }
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ title, videoUrl });
      void vjJson<typeof duplicateMatches>(`/api/sub-admins/me/movies/duplicates?${params}`).then(setDuplicateMatches).catch(() => setDuplicateMatches([]));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [form.title, form.videoUrl]);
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

  const lookupMetadata = async () => {
    setLookingUp(true);
    try {
      const metadata = await vjJson<{
        title: string; description: string; year: number | null; genre: string;
        duration: string; actors: string; imageUrl: string; externalMovieId: string;
      }>("/api/sub-admins/me/movie-metadata", {
        method: "POST",
        body: JSON.stringify({ catalog, id: lookupId.trim() }),
      });
      setForm((current) => ({
        ...current,
        title: metadata.title || current.title,
        description: metadata.description || current.description,
        year: metadata.year || current.year,
        genre: metadata.genre || current.genre,
        duration: metadata.duration || current.duration,
        actors: metadata.actors || current.actors,
        imageUrl: metadata.imageUrl || current.imageUrl,
      }));
      setExternalMovieId(metadata.externalMovieId);
      toast({ title: "Movie details loaded", description: "Review and edit the details before submitting." });
    } catch (error) {
      toast({ title: "Metadata lookup failed", description: error instanceof Error ? error.message : "Check the ID and API key.", variant: "destructive" });
    } finally {
      setLookingUp(false);
    }
  };

  const saveTmdbCredentials = async () => {
    setCredentialBusy(true);
    try {
      await vjJson<{ saved: boolean }>("/api/sub-admins/me/tmdb-credentials", {
        method: "POST",
        body: JSON.stringify({ apiKey: apiKey.trim(), pin: credentialPin }),
      });
      setHasSavedTmdbKey(true);
      setApiKey("");
      setCredentialPin("");
      setRevealedApiKey("");
      setCredentialSetupOpen(false);
      toast({ title: "TMDB API key saved", description: "It will be used automatically for future metadata lookups." });
    } catch (error) {
      toast({ title: "Could not save API key", description: error instanceof Error ? error.message : "Check the key and PIN, then try again.", variant: "destructive" });
    } finally {
      setCredentialBusy(false);
    }
  };

  const revealTmdbCredentials = async () => {
    setCredentialBusy(true);
    try {
      const result = await vjJson<{ apiKey: string }>("/api/sub-admins/me/tmdb-credentials/reveal", {
        method: "POST",
        body: JSON.stringify({ pin: credentialPin }),
      });
      setRevealedApiKey(result.apiKey);
      setCredentialPin("");
    } catch (error) {
      toast({ title: "Could not reveal API key", description: error instanceof Error ? error.message : "Check your PIN and try again.", variant: "destructive" });
    } finally {
      setCredentialBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.description.trim() || !form.genre.trim() || !form.imageUrl.trim()
      || !form.year || !form.rating.trim() || !form.duration.trim() || !form.actors.trim()) {
      toast({ title: "Complete all movie details before uploading", variant: "destructive" });
      return;
    }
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
        externalMovieId: uploadMode === "ids" ? externalMovieId : undefined,
        videoUrl: form.isSeries ? form.seasons[0]?.episodes[0]?.url.trim() : form.videoUrl,
        seasons: form.isSeries ? form.seasons : null,
      };
      const create = (extra: Record<string, unknown> = {}) =>
        vjJson("/api/sub-admins/me/movies", { method: "POST", body: JSON.stringify({ ...payload, ...extra }) });
      try {
        await create();
      } catch (err) {
        const match = err instanceof Error && /^DUPLICATE_MOVIE:(\d+):/.exec(err.message);
        if (!match) throw err;
        const choice = window.prompt(
          "This title already exists. Enter 1 to add a linked VJ translation, or 2 to add a linked non-translated copy. VJs can’t overwrite another VJ’s movie. Cancel to go back.",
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
          {advancedUploadEnabled && (
            <div className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant={uploadMode === "manual" ? "default" : "outline"} onClick={() => { setUploadMode("manual"); setVideoSource("upload"); }}>Manual upload</Button>
                <Button type="button" size="sm" variant={uploadMode === "ids" ? "default" : "outline"} onClick={() => setUploadMode("ids")}>IDs + movie link</Button>
              </div>
              {uploadMode === "ids" && (
                <div className="space-y-3">
                  <div className="rounded-md border border-border/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium">TMDB API key</p>
                        <p className="text-xs text-muted-foreground">
                          {hasSavedTmdbKey ? "Saved securely on your VJ profile. Used automatically for lookups." : "Save your key once to use it for future metadata lookups."}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => { setCredentialSetupOpen((open) => !open); setRevealedApiKey(""); setCredentialPin(""); }}>
                          {hasSavedTmdbKey ? "Change key" : "Save API key"}
                        </Button>
                        {hasSavedTmdbKey && revealedApiKey && <Button type="button" size="sm" variant="outline" onClick={() => setRevealedApiKey("")}>Hide key</Button>}
                      </div>
                    </div>
                    {credentialSetupOpen && (
                      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                        <Field label="TMDB API key" required type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} autoComplete="new-password" />
                        <Field label="Set a 6–12 digit PIN" required type="password" inputMode="numeric" maxLength={12} value={credentialPin} onChange={(event) => setCredentialPin(event.target.value.replace(/\D/g, ""))} autoComplete="new-password" />
                        <Button type="button" disabled={credentialBusy || !apiKey.trim() || !/^\d{6,12}$/.test(credentialPin)} onClick={saveTmdbCredentials}>{credentialBusy ? "Saving…" : "Save key"}</Button>
                        <p className="text-xs text-muted-foreground sm:col-span-3">The PIN protects revealing the key later. Changing the key also sets a new PIN.</p>
                      </div>
                    )}
                    {hasSavedTmdbKey && !revealedApiKey && !credentialSetupOpen && (
                      <div className="mt-3 flex flex-wrap items-end gap-2">
                        <Field label="Enter PIN to reveal" type="password" inputMode="numeric" maxLength={12} value={credentialPin} onChange={(event) => setCredentialPin(event.target.value.replace(/\D/g, ""))} autoComplete="off" />
                        <Button type="button" variant="outline" disabled={credentialBusy || !/^\d{6,12}$/.test(credentialPin)} onClick={revealTmdbCredentials}>{credentialBusy ? "Verifying…" : "Reveal key"}</Button>
                      </div>
                    )}
                    {revealedApiKey && <div className="mt-3 space-y-1"><Label>Saved TMDB API key</Label><Input readOnly value={revealedApiKey} autoComplete="off" /></div>}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[110px_1fr_auto] sm:items-end">
                  <div className="space-y-1"><Label>Catalog</Label><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={catalog} onChange={(e) => setCatalog(e.target.value as "tmdb" | "imdb")}><option value="tmdb">TMDB ID</option><option value="imdb">IMDb ID</option></select></div>
                  <Field label={catalog === "imdb" ? "IMDb ID" : "TMDB ID"} required value={lookupId} onChange={(e) => setLookupId(e.target.value)} placeholder={catalog === "imdb" ? "tt1234567" : "12345"} />
                  <Button type="button" disabled={lookingUp || !lookupId.trim() || !hasSavedTmdbKey} onClick={lookupMetadata}>{lookingUp ? "Looking up…" : "Load details"}</Button>
                  {!hasSavedTmdbKey && <p className="text-xs text-muted-foreground sm:col-span-3">Save a TMDB API key above before loading metadata. IMDb IDs are resolved through TMDB.</p>}
                  </div>
                </div>
              )}
            </div>
          )}
          {duplicateMatches.length > 0 && <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
            <strong>Possible duplicate found.</strong> {duplicateMatches.map((movie) => `"${movie.title}"${movie.vj ? ` · ${movie.vj}` : ""} (ID ${movie.id})`).join(", ")}. Choose an upload option when you submit.
          </div>}
          <div className="grid grid-cols-1 gap-3">
            <Field label="Title" required value={form.title} onChange={(e) => update("title", e.target.value)} />
          </div>
          <div className="space-y-1"><Label>Description</Label><Textarea required rows={3} value={form.description} onChange={(e) => update("description", e.target.value)} /></div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Year" required type="number" value={form.year} onChange={(e) => update("year", parseInt(e.target.value, 10) || new Date().getFullYear())} />
            <Field label="Rating" required value={form.rating} onChange={(e) => update("rating", e.target.value)} />
            <Field label="Duration" required value={form.duration} onChange={(e) => update("duration", e.target.value)} />
          </div>
          <Field label="Genre" required value={form.genre} onChange={(e) => update("genre", e.target.value)} />
          <Field label="Actors / Cast" required value={form.actors} onChange={(e) => update("actors", e.target.value)} placeholder="e.g. Kansiime Anne, Salvado..." />
          <p className="text-sm text-muted-foreground">Movie VJ: your VJ account</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <MediaField label="Poster Image URL" value={form.imageUrl} onChange={(value) => update("imageUrl", value)} kind="image" />
            {!form.isSeries && (
              <div className="space-y-2">
                <Label>Video source</Label>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant={videoSource === "upload" ? "default" : "outline"} onClick={() => setVideoSource("upload")}>Upload video</Button>
                  {advancedUploadEnabled && uploadMode === "ids" && <Button type="button" size="sm" variant={videoSource === "link" ? "default" : "outline"} onClick={() => setVideoSource("link")}>Movie link</Button>}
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
  const [imageSource, setImageSource] = useState<"upload" | "link">("upload");
  if (kind === "image") return <div className="space-y-2"><Label>{label}</Label><div className="flex gap-2"><Button type="button" size="sm" variant={imageSource === "upload" ? "default" : "outline"} onClick={() => { setImageSource("upload"); onChange(""); }}>Upload image</Button><Button type="button" size="sm" variant={imageSource === "link" ? "default" : "outline"} onClick={() => { setImageSource("link"); onChange(""); }}>Image link</Button></div>{imageSource === "link" ? <Input required value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://example.com/poster.jpg" /> : <MediaUploader kind="image" authMode="vj" onUploaded={onUploaded ?? onChange} label="Upload Poster to Wasabi" />}{value && <img src={value} alt="Poster preview" className="max-h-40 w-full rounded border border-border/40 bg-muted/20 object-contain" />}</div>;
  return <div className="space-y-2"><Label>{label}</Label><Input required value={value} onChange={(e) => onChange(e.target.value)} placeholder="paste URL or upload below" /><MediaUploader kind={kind} authMode="vj" onUploaded={onUploaded ?? onChange} onUploadStateChange={onUploadStateChange} onProgressChange={onProgressChange} label="Upload Video to Wasabi" /></div>;
}