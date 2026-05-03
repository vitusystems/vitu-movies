import { useState } from "react";
import { AdminLayout } from "@/components/admin-layout";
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
import { Plus, Edit, Trash2, ToggleLeft, ToggleRight, Eye, EyeOff, Clock, Bell, Send } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListAllAnnouncements,
  useCreateAnnouncement,
  useUpdateAnnouncement,
  useDeleteAnnouncement,
  useToggleAnnouncement,
} from "@workspace/api-client-react";

interface AnnouncementForm {
  heading: string;
  body: string;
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
  buttonColor: string;
  buttonTextColor: string;
  isActive: boolean;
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

const defaultForm = (): AnnouncementForm => ({
  heading: "",
  body: "",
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
  buttonColor: "#4ade80",
  buttonTextColor: "#0d1f11",
  isActive: false,
  startAt: "",
  endAt: "",
});

function AnnouncementPreview({ form }: { form: AnnouncementForm }) {
  return (
    <div
      style={{ backgroundColor: form.bannerColor }}
      className="w-full rounded-lg px-4 py-3 flex items-start gap-3 min-h-[56px]"
    >
      <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
        {form.heading && (
          <span
            style={{
              color: form.headingColor,
              fontSize: `${form.headingSize}px`,
              fontFamily: form.fontFamily,
              fontWeight: form.headingWeight,
            }}
            className="shrink-0"
          >
            {form.heading}
          </span>
        )}
        {form.body && (
          <span
            style={{
              color: form.textColor,
              fontSize: `${form.fontSize}px`,
              fontFamily: form.fontFamily,
              fontWeight: form.fontWeight,
            }}
          >
            {form.body}
          </span>
        )}
        {form.buttonText && (
          <span
            style={{
              backgroundColor: form.buttonColor,
              color: form.buttonTextColor,
              fontFamily: form.fontFamily,
            }}
            className="inline-flex items-center shrink-0 px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap"
          >
            {form.buttonText}
          </span>
        )}
      </div>
      <span style={{ color: form.textColor }} className="text-sm opacity-60 shrink-0">✕</span>
    </div>
  );
}

function ColorField({ label, id, value, onChange }: { label: string; id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <div className="flex gap-2 items-center">
        <input
          type="color"
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-10 h-9 rounded border border-border bg-background cursor-pointer p-0.5"
        />
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 bg-background font-mono text-sm h-9"
          placeholder="#000000"
        />
      </div>
    </div>
  );
}

export default function AdminAnnouncements() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<AnnouncementForm>(defaultForm());

  const { data: announcements = [], isLoading } = useListAllAnnouncements();
  const createMutation = useCreateAnnouncement();
  const updateMutation = useUpdateAnnouncement();
  const deleteMutation = useDeleteAnnouncement();
  const toggleMutation = useToggleAnnouncement();

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/announcements"] });

  const setField = <K extends keyof AnnouncementForm>(k: K, v: AnnouncementForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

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
      bannerColor: a.bannerColor,
      textColor: a.textColor,
      headingColor: a.headingColor,
      fontSize: a.fontSize,
      headingSize: a.headingSize,
      fontFamily: a.fontFamily,
      fontWeight: a.fontWeight,
      headingWeight: a.headingWeight,
      buttonText: a.buttonText ?? "",
      buttonLink: a.buttonLink ?? "",
      buttonColor: a.buttonColor,
      buttonTextColor: a.buttonTextColor,
      isActive: a.isActive,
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
      buttonColor: form.buttonColor,
      buttonTextColor: form.buttonTextColor,
      isActive: form.isActive,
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

  const isSaving = createMutation.isPending || updateMutation.isPending;

  const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

  const [pushTitle, setPushTitle] = useState("");
  const [pushBody, setPushBody] = useState("");
  const [pushUrl, setPushUrl] = useState("");
  const [isSendingPush, setIsSendingPush] = useState(false);

  function getAdminToken() {
    return localStorage.getItem("vitu_admin_token");
  }

  const handleSendPush = async () => {
    if (!pushTitle.trim()) {
      toast({ title: "Title is required", variant: "destructive" });
      return;
    }
    setIsSendingPush(true);
    try {
      const res = await fetch(`${basePath}/api/push/send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": getAdminToken() ?? "",
        },
        body: JSON.stringify({
          title: pushTitle.trim(),
          body: pushBody.trim(),
          url: pushUrl.trim() || "/",
        }),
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

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Announcements</h1>
            <p className="text-muted-foreground mt-1">Post banners that appear at the top of the site</p>
          </div>
          <Button onClick={openCreate} className="gap-2">
            <Plus size={16} /> New Announcement
          </Button>
        </div>

        {/* Push Notification Panel */}
        <Card className="border-border/50 bg-card/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell size={16} className="text-primary" />
              Push Notification
            </CardTitle>
            <p className="text-xs text-muted-foreground">Send an instant notification to all subscribed devices</p>
          </CardHeader>
          <Separator className="border-border/40" />
          <CardContent className="pt-4 space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Title *</Label>
                <Input
                  placeholder="e.g. New Movie Alert!"
                  value={pushTitle}
                  onChange={(e) => setPushTitle(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Link (optional)</Label>
                <Input
                  placeholder="/movie/123"
                  value={pushUrl}
                  onChange={(e) => setPushUrl(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Message (optional)</Label>
              <Textarea
                placeholder="Watch the latest Ugandan blockbuster now on Vitu!"
                value={pushBody}
                onChange={(e) => setPushBody(e.target.value)}
                className="resize-none text-sm"
                rows={2}
              />
            </div>
            <div className="flex justify-end">
              <Button
                onClick={handleSendPush}
                disabled={isSendingPush || !pushTitle.trim()}
                className="gap-2"
              >
                {isSendingPush ? (
                  "Sending..."
                ) : (
                  <>
                    <Send size={14} /> Send Notification
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2].map((i) => <div key={i} className="h-20 rounded-xl bg-muted animate-pulse" />)}
          </div>
        ) : announcements.length === 0 ? (
          <Card className="border-dashed border-border/50">
            <CardContent className="flex flex-col items-center justify-center py-16 gap-4">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                <Eye size={28} className="text-primary" />
              </div>
              <div className="text-center">
                <p className="font-semibold text-lg">No announcements yet</p>
                <p className="text-sm text-muted-foreground">Create your first banner to inform your users</p>
              </div>
              <Button onClick={openCreate} className="gap-2"><Plus size={16} /> Create First</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {(announcements as any[]).map((a) => (
              <Card key={a.id} className="border-border/50 overflow-hidden">
                <CardContent className="p-4 space-y-3">
                  {/* Preview */}
                  <div
                    style={{ backgroundColor: a.bannerColor }}
                    className="w-full rounded-lg px-4 py-3 flex items-start gap-3"
                  >
                    <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                      {a.heading && (
                        <span
                          style={{ color: a.headingColor, fontSize: `${a.headingSize}px`, fontFamily: a.fontFamily, fontWeight: a.headingWeight }}
                          className="shrink-0"
                        >
                          {a.heading}
                        </span>
                      )}
                      {a.body && (
                        <span
                          style={{ color: a.textColor, fontSize: `${a.fontSize}px`, fontFamily: a.fontFamily, fontWeight: a.fontWeight }}
                        >
                          {a.body}
                        </span>
                      )}
                      {a.buttonText && (
                        <span
                          style={{ backgroundColor: a.buttonColor, color: a.buttonTextColor, fontFamily: a.fontFamily }}
                          className="inline-flex items-center shrink-0 px-3 py-1 rounded-md text-xs font-semibold"
                        >
                          {a.buttonText}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Meta + Actions */}
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge
                        className={a.isActive
                          ? "bg-primary/20 text-primary border-primary/30"
                          : "bg-muted text-muted-foreground border-border/50"}
                      >
                        {a.isActive ? "Active" : "Inactive"}
                      </Badge>
                      {(a.startAt || a.endAt) && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Clock size={12} />
                          {a.startAt ? new Date(a.startAt).toLocaleDateString() : "—"}
                          {" → "}
                          {a.endAt ? new Date(a.endAt).toLocaleDateString() : "∞"}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleToggle(a.id)}
                        className={`gap-1.5 h-8 ${a.isActive ? "text-amber-500 border-amber-500/30 hover:bg-amber-500/10" : "text-primary border-primary/30 hover:bg-primary/10"}`}
                      >
                        {a.isActive ? <EyeOff size={13} /> : <Eye size={13} />}
                        {a.isActive ? "Deactivate" : "Activate"}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => openEdit(a)} className="h-8 gap-1.5">
                        <Edit size={13} /> Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleDelete(a.id)}
                        className="h-8 gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10"
                      >
                        <Trash2 size={13} /> Delete
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Dialog */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-card border-border/60">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              {editingId ? "Edit Announcement" : "New Announcement"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-6 py-2">
            {/* Live Preview */}
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">Live Preview</Label>
              <AnnouncementPreview form={form} />
            </div>

            {/* Content */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider">Content</h3>
              <div className="space-y-2">
                <Label htmlFor="heading">Heading <span className="text-muted-foreground text-xs">(optional)</span></Label>
                <Input
                  id="heading"
                  value={form.heading}
                  onChange={(e) => setField("heading", e.target.value)}
                  placeholder="🚨 Breaking news..."
                  className="bg-background"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="body">Body Text</Label>
                <Textarea
                  id="body"
                  value={form.body}
                  onChange={(e) => setField("body", e.target.value)}
                  placeholder="Your announcement message here..."
                  className="bg-background resize-none"
                  rows={2}
                />
              </div>
            </div>

            {/* Typography */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider">Typography</h3>
              <div className="space-y-2">
                <Label htmlFor="fontFamily" className="text-xs">Font Family</Label>
                <select
                  id="fontFamily"
                  value={form.fontFamily}
                  onChange={(e) => setField("fontFamily", e.target.value)}
                  className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm"
                >
                  {FONTS.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">Heading Size (px)</Label>
                  <Input type="number" min={10} max={64} value={form.headingSize} onChange={(e) => setField("headingSize", e.target.value)} className="bg-background" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Heading Weight</Label>
                  <select
                    value={form.headingWeight}
                    onChange={(e) => setField("headingWeight", e.target.value)}
                    className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm"
                  >
                    {WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Body Size (px)</Label>
                  <Input type="number" min={10} max={48} value={form.fontSize} onChange={(e) => setField("fontSize", e.target.value)} className="bg-background" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Body Weight</Label>
                  <select
                    value={form.fontWeight}
                    onChange={(e) => setField("fontWeight", e.target.value)}
                    className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm"
                  >
                    {WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {/* Colors */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider">Colors</h3>
              <div className="grid grid-cols-2 gap-4">
                <ColorField label="Banner Background" id="bannerColor" value={form.bannerColor} onChange={(v) => setField("bannerColor", v)} />
                <ColorField label="Heading Color" id="headingColor" value={form.headingColor} onChange={(v) => setField("headingColor", v)} />
                <ColorField label="Body Text Color" id="textColor" value={form.textColor} onChange={(v) => setField("textColor", v)} />
              </div>
            </div>

            {/* Button */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider">Button <span className="font-normal text-muted-foreground">(optional)</span></h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="buttonText" className="text-xs">Button Label</Label>
                  <Input id="buttonText" value={form.buttonText} onChange={(e) => setField("buttonText", e.target.value)} placeholder="Learn More" className="bg-background" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="buttonLink" className="text-xs">Button URL</Label>
                  <Input id="buttonLink" value={form.buttonLink} onChange={(e) => setField("buttonLink", e.target.value)} placeholder="https://..." className="bg-background" />
                </div>
                <ColorField label="Button Background" id="buttonColor" value={form.buttonColor} onChange={(v) => setField("buttonColor", v)} />
                <ColorField label="Button Text Color" id="buttonTextColor" value={form.buttonTextColor} onChange={(v) => setField("buttonTextColor", v)} />
              </div>
            </div>

            {/* Scheduling */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider">Scheduling <span className="font-normal text-muted-foreground">(optional)</span></h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="startAt" className="text-xs">Show From</Label>
                  <Input id="startAt" type="datetime-local" value={form.startAt} onChange={(e) => setField("startAt", e.target.value)} className="bg-background" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="endAt" className="text-xs">Hide After</Label>
                  <Input id="endAt" type="datetime-local" value={form.endAt} onChange={(e) => setField("endAt", e.target.value)} className="bg-background" />
                </div>
              </div>
            </div>

            {/* Active Toggle */}
            <div className="flex items-center justify-between py-3 px-4 rounded-xl bg-background border border-border/50">
              <div>
                <p className="font-medium text-sm">Active</p>
                <p className="text-xs text-muted-foreground">Immediately show this banner to all visitors</p>
              </div>
              <Switch
                checked={form.isActive}
                onCheckedChange={(v) => setField("isActive", v)}
                className="data-[state=checked]:bg-primary"
              />
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setIsOpen(false)}>Cancel</Button>
              <Button onClick={handleSave} disabled={isSaving} className="min-w-[120px]">
                {isSaving ? "Saving..." : editingId ? "Save Changes" : "Create Banner"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
