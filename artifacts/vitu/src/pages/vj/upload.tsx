import { useState } from "react";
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

export default function VjUpload() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    title: "", description: "", genre: "", year: new Date().getFullYear(),
    rating: "PG", duration: "120 min", actors: "", vj: "",
    imageUrl: "", videoUrl: "", isFree: false,
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.imageUrl) { toast({ title: "Please upload a poster", variant: "destructive" }); return; }
    if (!form.videoUrl) { toast({ title: "Please upload a video", variant: "destructive" }); return; }
    setBusy(true);
    try {
      // VJs post via /api/movies which requires admin token; use a VJ-specific create proxy:
      // We'll route VJs through admin movies endpoint by attaching VJ token AND letting server attribute uploadedById.
      // Simpler: re-use /api/movies but server doesn't know VJ. We need a VJ-create endpoint; for now use admin endpoint via VJ — won't work.
      // Add /api/sub-admins/me/movies POST to create.
      await vjJson("/api/sub-admins/me/movies", {
        method: "POST",
        body: JSON.stringify(form),
      });
      toast({ title: "Movie uploaded!" });
      setLocation("/vj/movies");
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setBusy(false); }
  };

  return (
    <VjLayout>
      <div className="space-y-5 max-w-3xl">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Upload Movie</h1>
          <p className="text-sm text-muted-foreground mt-1">Upload a poster image and video file. They will be stored on Wasabi.</p>
        </div>

        <form onSubmit={submit} className="space-y-4 border border-border/50 rounded-xl bg-card p-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label>Title</Label>
              <Input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div className="space-y-1"><Label>Genre</Label>
              <Input required value={form.genre} onChange={(e) => setForm({ ...form, genre: e.target.value })} /></div>
          </div>
          <div className="space-y-1"><Label>Description</Label>
            <Textarea required rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1"><Label>Year</Label>
              <Input type="number" required value={form.year} onChange={(e) => setForm({ ...form, year: parseInt(e.target.value) })} /></div>
            <div className="space-y-1"><Label>Rating</Label>
              <Input required value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })} /></div>
            <div className="space-y-1"><Label>Duration</Label>
              <Input required value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label>Actors</Label>
              <Input value={form.actors} onChange={(e) => setForm({ ...form, actors: e.target.value })} /></div>
            <div className="space-y-1"><Label>VJ</Label>
              <Input value={form.vj} onChange={(e) => setForm({ ...form, vj: e.target.value })} /></div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="space-y-2">
              <Label>Poster Image</Label>
              {form.imageUrl && <img src={form.imageUrl} alt="preview" className="w-full max-h-40 object-contain rounded border border-border/40 bg-muted/20" />}
              <MediaUploader kind="image" authMode="vj" onUploaded={(url) => setForm((f) => ({ ...f, imageUrl: url }))} />
            </div>
            <div className="space-y-2">
              <Label>Video File</Label>
              {form.videoUrl && <p className="text-xs text-muted-foreground break-all">{form.videoUrl}</p>}
              <MediaUploader kind="video" authMode="vj" onUploaded={(url) => setForm((f) => ({ ...f, videoUrl: url }))} />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <Checkbox id="isFree" checked={form.isFree} onCheckedChange={(v) => setForm({ ...form, isFree: !!v })} />
            <Label htmlFor="isFree">Free movie (anyone signed in can watch)</Label>
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={busy} className="bg-purple-600 hover:bg-purple-600/90">
              {busy ? "Saving..." : "Publish Movie"}
            </Button>
          </div>
        </form>
      </div>
    </VjLayout>
  );
}
