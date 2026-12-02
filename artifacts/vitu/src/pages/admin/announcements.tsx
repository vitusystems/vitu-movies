import { useState, type CSSProperties, type ReactNode } from "react";
import { AdminLayout } from "@/components/admin-layout";
import { MediaUploader } from "@/components/video-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { Plus, Edit, Trash2, Eye, EyeOff, Clock, Bell, Send, Image as ImageIcon, Link2, Sparkles, X, AlignLeft, AlignCenter, AlignRight } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListAllAnnouncements,
  useCreateAnnouncement,
  useUpdateAnnouncement,
  useDeleteAnnouncement,
  useToggleAnnouncement,
  getListAllAnnouncementsQueryKey,
  getListUsersQueryKey,
  useListUsers,
} from "@workspace/api-client-react";
import "@/components/announcement-banner.css";

type AnnouncementAnimation = "none" | "fade" | "slide" | "glow";
type AnnouncementContentAlignment = "left" | "center" | "right";
type AnnouncementDisplayMode = "banner" | "popup";

interface AnnouncementForm {
  heading: string;
  body: string;
  contentAlignment: AnnouncementContentAlignment;
  displayMode: AnnouncementDisplayMode;
  pollOptions: string[];
  bannerColor: string;
  textColor: string;
  headingColor: string;
  fontSize: string;
  headingSize: string;
  fontFamily: string;
  fontWeight: string;
  headingWeight: string;
  buttonText: string;
  buttonLink: string;
  linkText: string;
  linkUrl: string;
  buttonColor: string;
  buttonTextColor: string;
  imageUrl: string;
  imagePreviewUrl: string;
  animation: AnnouncementAnimation;
  animationDurationMs: number;
  isActive: boolean;
  recipientUserIds: number[];
  startAt: string;
  endAt: string;
}

const FONTS = ["Inter", "Georgia", "Arial", "Verdana", "Trebuchet MS", "Impact", "Courier New"];
const WEIGHTS = [
  { label: "Thin", value: "100" },
  { label: "Light", value: "300" },
  { label: "Regular", value: "400" },
  { label: "Medium", value: "500" },
  { label: "Semibold", value: "600" },
  { label: "Bold", value: "700" },
  { label: "Extrabold", value: "800" },
  { label: "Black", value: "900" },
];
const ANIMATIONS: { value: AnnouncementAnimation; label: string; detail: string }[] = [
  { value: "none", label: "Still", detail: "No movement" },
  { value: "fade", label: "Fade", detail: "Soft reveal" },
  { value: "slide", label: "Slide", detail: "Drops into place" },
  { value: "glow", label: "Glow", detail: "Subtle pulse" },
];
const CONTENT_ALIGNMENTS: {
  value: AnnouncementContentAlignment;
  label: string;
  icon: typeof AlignLeft;
}[] = [
  { value: "left", label: "Left", icon: AlignLeft },
  { value: "center", label: "Center", icon: AlignCenter },
  { value: "right", label: "Right", icon: AlignRight },
];

function contentAlignmentStyle(alignment: AnnouncementContentAlignment): CSSProperties {
  return {
    textAlign: alignment,
    alignItems: alignment === "left" ? "flex-start" : alignment === "center" ? "center" : "flex-end",
  };
}

const defaultForm = (): AnnouncementForm => ({
  heading: "",
  body: "",
  contentAlignment: "left",
  displayMode: "banner",
  pollOptions: [],
  bannerColor: "#1e3a24",
  textColor: "#e8f5e2",
  headingColor: "#4ade80",
  fontSize: "14",
  headingSize: "18",
  fontFamily: "Inter",
  fontWeight: "400",
  headingWeight: "700",
  buttonText: "",
  buttonLink: "",
  linkText: "",
  linkUrl: "",
  buttonColor: "#4ade80",
  buttonTextColor: "#0d1f11",
  imageUrl: "",
  imagePreviewUrl: "",
  animation: "fade",
  animationDurationMs: 680,
  isActive: false,
  recipientUserIds: [],
  startAt: "",
  endAt: "",
});

function motionStyle(duration: number) {
  return { "--announcement-duration": `${duration}ms` } as CSSProperties;
}

function AnnouncementPreview({ form }: { form: AnnouncementForm }) {
  const displayedImageUrl = form.imagePreviewUrl || form.imageUrl;
  return (
    <div className="rounded-xl border border-border/60 bg-background/40 p-2 sm:p-3">
      <div
        data-announcement-animation={form.animation}
        style={{ backgroundColor: form.bannerColor, ...motionStyle(form.animationDurationMs) }}
        className="vitu-announcement-motion relative w-full overflow-hidden rounded-lg px-3 py-[10px] sm:px-4"
      >
        <div className="flex items-stretch gap-3 sm:gap-4">
          {displayedImageUrl && (
            <div className="relative min-h-14 w-[clamp(7rem,38vw,16rem)] shrink-0 self-stretch overflow-hidden rounded-md border border-white/10 bg-black/10">
               <img src={displayedImageUrl} alt={form.heading || form.body || "Announcement image"} className="absolute inset-0 h-full w-full object-cover" data-testid="img-announcement-preview" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-col gap-1.5" style={contentAlignmentStyle(form.contentAlignment)}>
              {form.heading && (
                <span
                  style={{ color: form.headingColor, fontSize: `${form.headingSize}px`, fontFamily: form.fontFamily, fontWeight: form.headingWeight }}
                  className="block w-full leading-tight"
                  data-testid="text-preview-heading"
                >
                  {form.heading}
                </span>
              )}
              {form.body && (
                <span
                  style={{ color: form.textColor, fontSize: `${form.fontSize}px`, fontFamily: form.fontFamily, fontWeight: form.fontWeight }}
                  className="block w-full min-w-0 leading-relaxed"
                  data-testid="text-preview-body"
                >
                  {form.body}
                </span>
              )}
              {form.buttonText && (
                <span
                  style={{ backgroundColor: form.buttonColor, color: form.buttonTextColor, fontFamily: form.fontFamily }}
                  className="inline-flex w-fit shrink-0 items-center rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                  data-testid="text-preview-button"
                >
                  {form.buttonText}
                </span>
              )}
            </div>
          </div>
          <span style={{ color: form.textColor }} className="shrink-0 p-1 opacity-60" aria-hidden="true">
            <X size={15} />
          </span>
        </div>
      </div>
    </div>
  );
}

function ColorField({ label, id, value, onChange }: { label: string; id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <div className="flex items-center gap-2">
        <input type="color" id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-10 cursor-pointer rounded border border-border bg-background p-0.5" />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="h-9 flex-1 bg-background font-mono text-sm" placeholder="#000000" data-testid={`input-${id}`} />
      </div>
    </div>
  );
}

function SectionHeading({ children }: { children: ReactNode }) {
  return <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{children}</h3>;
}

export default function AdminAnnouncements() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<AnnouncementForm>(defaultForm());
  const { data: announcements = [], isLoading, isError, refetch } = useListAllAnnouncements({
    query: { queryKey: getListAllAnnouncementsQueryKey(), staleTime: 30_000 },
  });
  const { data: users = [] } = useListUsers({
    query: { queryKey: getListUsersQueryKey(), enabled: isOpen, staleTime: 60_000 },
  });
  const createMutation = useCreateAnnouncement();
  const updateMutation = useUpdateAnnouncement();
  const deleteMutation = useDeleteAnnouncement();
  const toggleMutation = useToggleAnnouncement();
  const [pushTitle, setPushTitle] = useState("");
  const [pushBody, setPushBody] = useState("");
  const [pushUrl, setPushUrl] = useState("");
  const [isSendingPush, setIsSendingPush] = useState(false);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/announcements"] });
  const setField = <K extends keyof AnnouncementForm>(key: K, value: AnnouncementForm[K]) => setForm((current) => ({ ...current, [key]: value }));

  const openCreate = () => {
    setEditingId(null);
    setForm(defaultForm());
    setIsOpen(true);
  };

  const openEdit = (a: any) => {
    setEditingId(a.id);
    setForm({
      heading: a.heading ?? "",
      body: a.body ?? "",
      contentAlignment: a.contentAlignment ?? "left",
      displayMode: a.displayMode === "popup" ? "popup" : "banner",
      pollOptions: Array.isArray(a.pollOptions) ? a.pollOptions : [],
      bannerColor: a.bannerColor ?? "#1e3a24",
      textColor: a.textColor ?? "#e8f5e2",
      headingColor: a.headingColor ?? "#4ade80",
      fontSize: a.fontSize ?? "14",
      headingSize: a.headingSize ?? "18",
      fontFamily: a.fontFamily ?? "Inter",
      fontWeight: a.fontWeight ?? "400",
      headingWeight: a.headingWeight ?? "700",
      buttonText: a.buttonText ?? "",
      buttonLink: a.buttonLink ?? "",
      linkText: a.linkText ?? "",
      linkUrl: a.linkUrl ?? "",
      buttonColor: a.buttonColor ?? "#4ade80",
      buttonTextColor: a.buttonTextColor ?? "#0d1f11",
      imageUrl: a.imageUrl ?? "",
      imagePreviewUrl: a.imageUrl ?? "",
      animation: a.animation ?? "none",
       animationDurationMs: Math.min(2000, Math.max(200, Math.round(Number(a.animationDurationMs ?? 680)))),
      isActive: Boolean(a.isActive),
      recipientUserIds: Array.isArray(a.recipientUserIds) ? a.recipientUserIds : [],
      startAt: a.startAt ? a.startAt.slice(0, 16) : "",
      endAt: a.endAt ? a.endAt.slice(0, 16) : "",
    });
    setIsOpen(true);
  };

  const handleSave = async () => {
    if (!form.body.trim() && !form.heading.trim()) {
      toast({ title: "Heading or body is required", variant: "destructive" });
      return;
    }
    const payload = {
      heading: form.heading.trim() || undefined,
      body: form.body.trim(),
      contentAlignment: form.contentAlignment,
      displayMode: form.displayMode,
      pollOptions: form.pollOptions.map((option) => option.trim()).filter(Boolean).length >= 2
        ? form.pollOptions.map((option) => option.trim()).filter(Boolean)
        : null,
      bannerColor: form.bannerColor,
      textColor: form.textColor,
      headingColor: form.headingColor,
      fontSize: form.fontSize,
      headingSize: form.headingSize,
      fontFamily: form.fontFamily,
      fontWeight: form.fontWeight,
      headingWeight: form.headingWeight,
      buttonText: form.buttonText.trim() || undefined,
      buttonLink: form.buttonLink.trim() || undefined,
      linkText: form.linkText.trim() || undefined,
      linkUrl: form.linkUrl.trim() || undefined,
      buttonColor: form.buttonColor,
      buttonTextColor: form.buttonTextColor,
      imageUrl: form.imageUrl.trim() || null,
      animation: form.animation,
       animationDurationMs: Math.min(2000, Math.max(200, Math.round(form.animationDurationMs))),
      isActive: form.isActive,
      recipientUserIds: form.recipientUserIds,
      startAt: form.startAt || undefined,
      endAt: form.endAt || undefined,
    };
    try {
      if (editingId) {
        await updateMutation.mutateAsync({ data: payload, id: editingId });
        toast({ title: "Announcement updated" });
      } else {
        await createMutation.mutateAsync({ data: payload });
        toast({ title: "Announcement created" });
      }
      setIsOpen(false);
      invalidate();
    } catch {
      toast({ title: "Failed to save announcement", variant: "destructive" });
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Delete this announcement?")) return;
    try {
      await deleteMutation.mutateAsync({ id });
      toast({ title: "Announcement deleted" });
      invalidate();
    } catch {
      toast({ title: "Failed to delete", variant: "destructive" });
    }
  };

  const handleToggle = async (id: number) => {
    try {
      await toggleMutation.mutateAsync({ id });
      invalidate();
    } catch {
      toast({ title: "Failed to toggle", variant: "destructive" });
    }
  };

  const handleSendPush = async () => {
    if (!pushTitle.trim()) {
      toast({ title: "Title is required", variant: "destructive" });
      return;
    }
    setIsSendingPush(true);
    const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
    try {
      const res = await fetch(`${basePath}/api/push/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-token": localStorage.getItem("vitu_admin_token") ?? "" },
        body: JSON.stringify({ title: pushTitle.trim(), body: pushBody.trim(), url: pushUrl.trim() || "/" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast({ title: `Notification sent to ${data.sent} device${data.sent !== 1 ? "s" : ""}${data.failed > 0 ? ` (${data.failed} failed)` : ""}` });
      setPushTitle("");
      setPushBody("");
      setPushUrl("");
    } catch (err: any) {
      toast({ title: err.message || "Failed to send notification", variant: "destructive" });
    } finally {
      setIsSendingPush(false);
    }
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <AdminLayout>
      <div className="space-y-6 pb-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-primary">
              <Sparkles size={13} /> Audience messaging
            </div>
            <h1 className="text-3xl font-bold tracking-tight">Announcements</h1>
            <p className="mt-1 max-w-xl text-muted-foreground">Publish a banner below navigation or a separate in-app popup with a poll, image, and links.</p>
          </div>
          <Button onClick={openCreate} className="w-full gap-2 sm:w-auto" data-testid="button-new-announcement">
            <Plus size={16} /> New Announcement
          </Button>
        </div>

        <Card className="overflow-hidden border-border/50 bg-card/60">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><Bell size={16} className="text-primary" /> Push Notification</CardTitle>
            <p className="text-xs text-muted-foreground">Send an instant notification to all subscribed devices.</p>
          </CardHeader>
          <Separator className="border-border/40" />
          <CardContent className="space-y-3 pt-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label className="text-xs">Title *</Label><Input placeholder="New release on Vitu" value={pushTitle} onChange={(e) => setPushTitle(e.target.value)} className="h-9 text-sm" data-testid="input-push-title" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Link (optional)</Label><Input placeholder="/movie/123" value={pushUrl} onChange={(e) => setPushUrl(e.target.value)} className="h-9 text-sm" data-testid="input-push-url" /></div>
            </div>
            <div className="space-y-1.5"><Label className="text-xs">Message (optional)</Label><Textarea placeholder="A new story from African cinema is ready to watch." value={pushBody} onChange={(e) => setPushBody(e.target.value)} className="resize-none text-sm" rows={2} data-testid="input-push-body" /></div>
            <div className="flex justify-end"><Button onClick={handleSendPush} disabled={isSendingPush || !pushTitle.trim()} className="w-full gap-2 sm:w-auto" data-testid="button-send-push">{isSendingPush ? "Sending..." : <><Send size={14} /> Send Notification</>}</Button></div>
          </CardContent>
        </Card>

        {isLoading ? (
          <div className="space-y-3" aria-label="Loading announcements"><div className="h-48 animate-pulse rounded-xl bg-muted/60" /><div className="h-32 animate-pulse rounded-xl bg-muted/40" /></div>
        ) : isError ? (
          <Card className="border-dashed border-destructive/40"><CardContent className="flex flex-col items-center gap-3 py-14 text-center"><p className="font-semibold">Announcements could not be loaded</p><p className="text-sm text-muted-foreground">Try again to reconnect to the publishing workspace.</p><Button variant="outline" onClick={() => refetch()} data-testid="button-retry-announcements">Try Again</Button></CardContent></Card>
        ) : announcements.length === 0 ? (
          <Card className="border-dashed border-border/50"><CardContent className="flex flex-col items-center justify-center gap-4 py-16 text-center"><div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10"><Eye size={28} className="text-primary" /></div><div><p className="text-lg font-semibold">Your announcements are empty</p><p className="mt-1 text-sm text-muted-foreground">Create a banner or an in-app popup for viewers.</p></div><Button onClick={openCreate} className="gap-2" data-testid="button-create-first-announcement"><Plus size={16} /> Create First</Button></CardContent></Card>
        ) : (
          <div className="space-y-4">
            {(announcements as any[]).map((a) => {
              const animation = a.animation ?? "none";
              return (
                <Card key={a.id} className="overflow-hidden border-border/50 transition-colors hover:border-primary/30" data-testid={`card-announcement-${a.id}`}>
                  <CardContent className="space-y-4 p-3 sm:p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <Badge className={a.isActive ? "border-primary/30 bg-primary/15 text-primary" : "border-border/50 bg-muted text-muted-foreground"} data-testid={`status-announcement-${a.id}`}>{a.isActive ? "Active" : "Inactive"}</Badge>
                        {a.imageUrl && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><ImageIcon size={12} /> Image</span>}
                        <Badge variant="outline">{a.displayMode === "popup" ? "Popup" : "Banner"}</Badge>
                        {a.pollOptions?.length >= 2 && <Badge variant="outline">Poll</Badge>}
                        {animation !== "none" && <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:inline-flex"><Sparkles size={12} /> {animation}</span>}
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground">#{a.id}</span>
                    </div>
                    <div
                      data-announcement-animation={animation}
                      style={{ backgroundColor: a.bannerColor, ...motionStyle(Math.min(2000, Math.max(200, Number(a.animationDurationMs ?? 680)))) }}
                      className="vitu-announcement-motion relative w-full overflow-hidden rounded-lg px-3 py-3 sm:px-4"
                    >
                      <div className="flex items-start gap-3 sm:gap-4">
                         {a.imageUrl && <div className="h-14 w-20 shrink-0 overflow-hidden rounded-md border border-white/10 bg-black/10 sm:h-16 sm:w-28"><img src={a.imageUrl} alt={a.heading || a.body || "Announcement image"} className="h-full w-full object-cover" data-testid={`img-announcement-card-${a.id}`} /></div>}
                        <div className="min-w-0 flex-1"><div className="flex min-w-0 flex-col gap-1.5" style={contentAlignmentStyle(a.contentAlignment ?? "left")}>
                          {a.heading && <span style={{ color: a.headingColor, fontSize: `${a.headingSize}px`, fontFamily: a.fontFamily, fontWeight: a.headingWeight }} className="block w-full leading-tight">{a.heading}</span>}
                          {a.body && <span style={{ color: a.textColor, fontSize: `${a.fontSize}px`, fontFamily: a.fontFamily, fontWeight: a.fontWeight }} className="block w-full min-w-0 leading-relaxed">{a.body}</span>}
                          {a.buttonText && <span style={{ backgroundColor: a.buttonColor, color: a.buttonTextColor, fontFamily: a.fontFamily }} className="inline-flex w-fit shrink-0 items-center rounded-md px-3 py-1.5 text-xs font-semibold">{a.buttonText}</span>}
                        </div></div>
                        <X size={15} className="shrink-0 opacity-50" style={{ color: a.textColor }} aria-hidden="true" />
                      </div>
                    </div>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {(a.startAt || a.endAt) && <span className="flex items-center gap-1"><Clock size={12} /> {a.startAt ? new Date(a.startAt).toLocaleDateString() : "Now"} <span aria-hidden="true">→</span> {a.endAt ? new Date(a.endAt).toLocaleDateString() : "Open ended"}</span>}
                        {a.animationDurationMs && animation !== "none" && <span className="rounded-full bg-muted px-2 py-1">{a.animationDurationMs} ms</span>}
                      </div>
                      <div className="flex flex-wrap gap-2 sm:justify-end">
                        <Button size="sm" variant="outline" onClick={() => handleToggle(a.id)} className={`h-8 gap-1.5 ${a.isActive ? "border-amber-500/30 text-amber-500 hover:bg-amber-500/10" : "border-primary/30 text-primary hover:bg-primary/10"}`} data-testid={`button-toggle-announcement-${a.id}`}>{a.isActive ? <EyeOff size={13} /> : <Eye size={13} />}{a.isActive ? "Deactivate" : "Activate"}</Button>
                        <Button size="sm" variant="outline" onClick={() => openEdit(a)} className="h-8 gap-1.5" data-testid={`button-edit-announcement-${a.id}`}><Edit size={13} /> Edit</Button>
                        <Button size="sm" variant="outline" onClick={() => handleDelete(a.id)} className="h-8 gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10" data-testid={`button-delete-announcement-${a.id}`}><Trash2 size={13} /> Delete</Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-h-[92dvh] w-[calc(100%-1rem)] max-w-3xl overflow-y-auto border-border/60 bg-card p-4 sm:w-full sm:p-6">
          <DialogHeader><DialogTitle className="text-xl font-bold">{editingId ? "Edit Announcement" : "New Announcement"}</DialogTitle><p className="text-sm text-muted-foreground">{form.displayMode === "popup" ? "Compose a separate in-app popup. It will not appear below the navigation." : "Compose a banner displayed below the navigation."}</p></DialogHeader>
          <div className="space-y-7 py-2">
            <div className="space-y-2"><Label className="text-xs uppercase tracking-wider text-muted-foreground">Live Preview</Label><AnnouncementPreview form={form} /></div>

            <section className="space-y-3 rounded-xl border border-border/60 bg-background/50 p-4">
              <div>
                <Label>Who should receive this announcement?</Label>
                <p className="mt-1 text-xs text-muted-foreground">{form.recipientUserIds.length ? `${form.recipientUserIds.length} selected users` : "All users"}</p>
              </div>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setField("recipientUserIds", [])}>Send to everyone</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setField("recipientUserIds", (users as any[]).map((user) => user.id))}>Select all users</Button>
              </div>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-border/50 p-2">
                {(users as any[]).map((user) => (
                  <label key={user.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
                    <input type="checkbox" checked={form.recipientUserIds.includes(user.id)}
                      onChange={(event) => setField("recipientUserIds", event.target.checked
                        ? [...form.recipientUserIds, user.id]
                        : form.recipientUserIds.filter((id) => id !== user.id))}
                    />
                    <span className="truncate">{user.name}{user.email ? ` · ${user.email}` : ""}</span>
                  </label>
                ))}
              </div>
            </section>

            <div className="space-y-4">
              <SectionHeading><Bell size={14} className="text-primary" /> Display format</SectionHeading>
              <div className="grid grid-cols-2 gap-2">
                {(["banner", "popup"] as const).map((mode) => (
                  <button key={mode} type="button" aria-pressed={form.displayMode === mode}
                    onClick={() => setField("displayMode", mode)}
                    className={`rounded-lg border p-3 text-left text-sm capitalize ${form.displayMode === mode ? "border-primary bg-primary/10 text-primary" : "border-border/60 bg-background hover:border-primary/40"}`}>
                    {mode === "popup" ? "Popup in the app" : "Banner below navigation"}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <SectionHeading><span className="h-1.5 w-1.5 rounded-full bg-primary" /> Content</SectionHeading>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2"><Label htmlFor="heading">Heading <span className="text-xs text-muted-foreground">(optional)</span></Label><Input id="heading" value={form.heading} onChange={(e) => setField("heading", e.target.value)} placeholder="A note from Vitu" className="bg-background" data-testid="input-announcement-heading" /></div>
                <div className="space-y-2 sm:col-span-2"><Label htmlFor="body">Body Text</Label><Textarea id="body" value={form.body} onChange={(e) => setField("body", e.target.value)} placeholder="Your announcement message here..." className="resize-none bg-background" rows={2} data-testid="input-announcement-body" /></div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>Content alignment</Label>
                  <div role="group" aria-label="Announcement content alignment" className="grid grid-cols-3 gap-2">
                    {CONTENT_ALIGNMENTS.map(({ value, label, icon: Icon }) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={form.contentAlignment === value}
                        onClick={() => setField("contentAlignment", value)}
                        className={`inline-flex h-10 items-center justify-center gap-2 rounded-md border text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${form.contentAlignment === value ? "border-primary bg-primary/10 text-primary" : "border-border/60 bg-background hover:border-primary/40"}`}
                        data-testid={`button-alignment-${value}`}
                      >
                        <Icon size={15} aria-hidden="true" />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <SectionHeading><ImageIcon size={14} className="text-primary" /> Image</SectionHeading>
              <div className="grid gap-4 sm:grid-cols-[1fr_1.2fr]">
                <div className="space-y-2"><Label className="text-xs">Upload image</Label><MediaUploader kind="image" authMode="admin" onUploaded={(url, previewUrl) => setForm((current) => ({ ...current, imageUrl: url, imagePreviewUrl: previewUrl ?? url }))} label="Upload banner image" /><p className="text-xs text-muted-foreground">Landscape artwork works best. Images are cropped to fit.</p></div>
                <div className="space-y-2"><Label htmlFor="imageUrl" className="text-xs">Direct image URL <span className="text-muted-foreground">(optional)</span></Label><div className="flex gap-2"><Input id="imageUrl" value={form.imageUrl} onChange={(e) => setForm((current) => ({ ...current, imageUrl: e.target.value, imagePreviewUrl: e.target.value }))} placeholder="https://..." className="bg-background" data-testid="input-announcement-image-url" />{form.imageUrl && <Button type="button" variant="outline" size="icon" onClick={() => setForm((current) => ({ ...current, imageUrl: "", imagePreviewUrl: "" }))} aria-label="Remove image" data-testid="button-remove-announcement-image"><X size={15} /></Button>}</div><div className="flex items-center gap-2 text-xs text-muted-foreground"><Link2 size={12} /> Paste a public image URL or upload one.</div></div>
              </div>
            </div>

            <div className="space-y-4">
              <SectionHeading><Sparkles size={14} className="text-primary" /> Motion</SectionHeading>
              <div className="grid gap-3 sm:grid-cols-4">
                         {ANIMATIONS.map((item) => <button key={item.value} type="button" aria-pressed={form.animation === item.value} onClick={() => setField("animation", item.value)} className={`rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${form.animation === item.value ? "border-primary bg-primary/10" : "border-border/60 bg-background hover:border-primary/40"}`} data-testid={`button-animation-${item.value}`}><span className="block text-sm font-medium">{item.label}</span><span className="mt-1 block text-xs text-muted-foreground">{item.detail}</span></button>)}
              </div>
               <div className="flex flex-col gap-2 rounded-lg border border-border/60 bg-background/50 p-3 sm:flex-row sm:items-center sm:justify-between"><div><Label htmlFor="animationDurationMs" className="text-sm">Animation duration</Label><p className="text-xs text-muted-foreground">Between 200 and 2000 milliseconds.</p></div><div className="flex items-center gap-2"><Input id="animationDurationMs" type="number" min={200} max={2000} step={40} value={form.animationDurationMs} onChange={(e) => setField("animationDurationMs", Math.min(2000, Math.max(200, Math.round(Number(e.target.value) || 200))))} className="h-9 w-28 bg-background text-right tabular-nums" data-testid="input-animation-duration" /><span className="text-xs text-muted-foreground">ms</span></div></div>
            </div>

            <div className="space-y-4">
              <SectionHeading><span className="h-1.5 w-1.5 rounded-full bg-primary" /> Typography</SectionHeading>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2"><Label htmlFor="fontFamily" className="text-xs">Font Family</Label><select id="fontFamily" value={form.fontFamily} onChange={(e) => setField("fontFamily", e.target.value)} className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm">{FONTS.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}</select></div>
                <div className="space-y-1.5"><Label className="text-xs">Heading Size (px)</Label><Input type="number" min={10} max={64} value={form.headingSize} onChange={(e) => setField("headingSize", e.target.value)} className="bg-background" /></div>
                <div className="space-y-1.5"><Label className="text-xs">Heading Weight</Label><select value={form.headingWeight} onChange={(e) => setField("headingWeight", e.target.value)} className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm">{WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}</select></div>
                <div className="space-y-1.5"><Label className="text-xs">Body Size (px)</Label><Input type="number" min={10} max={48} value={form.fontSize} onChange={(e) => setField("fontSize", e.target.value)} className="bg-background" /></div>
                <div className="space-y-1.5"><Label className="text-xs">Body Weight</Label><select value={form.fontWeight} onChange={(e) => setField("fontWeight", e.target.value)} className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm">{WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}</select></div>
              </div>
            </div>

            <div className="space-y-4"><SectionHeading><span className="h-1.5 w-1.5 rounded-full bg-primary" /> Colors</SectionHeading><div className="grid gap-4 sm:grid-cols-2"><ColorField label="Banner Background" id="bannerColor" value={form.bannerColor} onChange={(v) => setField("bannerColor", v)} /><ColorField label="Heading Color" id="headingColor" value={form.headingColor} onChange={(v) => setField("headingColor", v)} /><ColorField label="Body Text Color" id="textColor" value={form.textColor} onChange={(v) => setField("textColor", v)} /></div></div>

            <div className="space-y-4"><SectionHeading><span className="h-1.5 w-1.5 rounded-full bg-primary" /> Button <span className="font-normal normal-case tracking-normal text-muted-foreground">(optional)</span></SectionHeading><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="buttonText" className="text-xs">Button Label</Label><Input id="buttonText" value={form.buttonText} onChange={(e) => setField("buttonText", e.target.value)} placeholder="Learn More" className="bg-background" /></div><div className="space-y-2"><Label htmlFor="buttonLink" className="text-xs">Button URL</Label><Input id="buttonLink" value={form.buttonLink} onChange={(e) => setField("buttonLink", e.target.value)} placeholder="https://..." className="bg-background" /></div><ColorField label="Button Background" id="buttonColor" value={form.buttonColor} onChange={(v) => setField("buttonColor", v)} /><ColorField label="Button Text Color" id="buttonTextColor" value={form.buttonTextColor} onChange={(v) => setField("buttonTextColor", v)} /></div></div>
            <div className="space-y-4"><SectionHeading><Link2 size={14} className="text-primary" /> Text link <span className="font-normal normal-case tracking-normal text-muted-foreground">(optional)</span></SectionHeading><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="linkText">Link label</Label><Input id="linkText" value={form.linkText} onChange={(e) => setField("linkText", e.target.value)} placeholder="Read the full announcement" className="bg-background" /></div><div className="space-y-2"><Label htmlFor="linkUrl">Link URL</Label><Input id="linkUrl" value={form.linkUrl} onChange={(e) => setField("linkUrl", e.target.value)} placeholder="https://..." className="bg-background" /></div></div></div>
            <div className="space-y-3 rounded-xl border border-border/60 bg-background/50 p-4">
              <SectionHeading><span className="h-1.5 w-1.5 rounded-full bg-primary" /> Poll <span className="font-normal normal-case tracking-normal text-muted-foreground">(optional, popup)</span></SectionHeading>
              <Label htmlFor="pollOptions">One choice per line (2–6 choices)</Label>
              <Textarea id="pollOptions" value={form.pollOptions.join("\n")}
                onChange={(event) => setField("pollOptions", event.target.value.split("\n").slice(0, 6))}
                placeholder={"Which movie should we feature next?\nAction\nComedy"} rows={4} className="resize-y bg-background" />
            </div>

            <div className="space-y-4"><SectionHeading><Clock size={14} className="text-primary" /> Scheduling <span className="font-normal normal-case tracking-normal text-muted-foreground">(optional)</span></SectionHeading><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="startAt" className="text-xs">Show From</Label><Input id="startAt" type="datetime-local" value={form.startAt} onChange={(e) => setField("startAt", e.target.value)} className="bg-background" /></div><div className="space-y-2"><Label htmlFor="endAt" className="text-xs">Hide After</Label><Input id="endAt" type="datetime-local" value={form.endAt} onChange={(e) => setField("endAt", e.target.value)} className="bg-background" /></div></div></div>

            <div className="flex flex-col gap-3 rounded-xl border border-border/50 bg-background px-4 py-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-medium">Active</p><p className="text-xs text-muted-foreground">Immediately show this banner to {form.recipientUserIds.length ? "the selected users" : "all users"}.</p></div><Switch checked={form.isActive} onCheckedChange={(value) => setField("isActive", value)} className="data-[state=checked]:bg-primary" data-testid="switch-announcement-active" /></div>
            <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end"><Button variant="outline" onClick={() => setIsOpen(false)} data-testid="button-cancel-announcement">Cancel</Button><Button onClick={handleSave} disabled={isSaving} className="min-w-[140px]" data-testid="button-save-announcement">{isSaving ? "Saving..." : editingId ? "Save Changes" : "Create Announcement"}</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}