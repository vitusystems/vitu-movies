import { useCallback, useEffect, useState } from "react";
import { AdminLayout } from "@/components/admin-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Save, FileText, Share2, Smartphone, Snowflake } from "lucide-react";
import { WhatsAppPairingCard } from "@/components/admin/whatsapp-pairing-card";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const ADMIN_TOKEN_KEY = "vitu_admin_token";

type Settings = {
  terms_content: string;
  privacy_content: string;
  refund_content: string;
  twitter_url: string;
  whatsapp_url: string;
  tiktok_url: string;
  facebook_url: string;
  instagram_url: string;
  get_app_banner_enabled: string;
  christmas_design_enabled: string;
  christmas_greeting_text: string;
  whatsapp_group_invite_url: string;
  whatsapp_movie_announcement_group_urls: string;
  whatsapp_movie_announcement_channel_urls: string;
  whatsapp_channel_invite_url: string;
  whatsapp_help_line: string;
};

const EMPTY: Settings = {
  terms_content: "",
  privacy_content: "",
  refund_content: "",
  twitter_url: "",
  whatsapp_url: "",
  tiktok_url: "",
  facebook_url: "",
  instagram_url: "",
  get_app_banner_enabled: "true",
  christmas_design_enabled: "false",
  christmas_greeting_text: "Season’s greetings from Vitu Movies",
  whatsapp_group_invite_url: "https://chat.whatsapp.com/Htym7w93Tg952UDspnoA6G",
  whatsapp_movie_announcement_group_urls: "",
  whatsapp_movie_announcement_channel_urls: "",
  whatsapp_channel_invite_url: "https://whatsapp.com/channel/0029Vb8lj1yLSmbhFPiwIV44",
  whatsapp_help_line: "",
};

export default function AdminSettings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [settings, setSettings] = useState<Settings>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const token = localStorage.getItem(ADMIN_TOKEN_KEY);
      const response = await fetch(`${basePath}/api/settings/admin`, {
        cache: "no-store",
        headers: { "x-admin-token": token || "" },
      });
      if (!response.ok) throw new Error("Settings request failed.");
      const data: unknown = await response.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Settings response was invalid.");
      }
      setSettings({ ...EMPTY, ...data });
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const update = (key: keyof Settings, value: string) =>
    setSettings((s) => ({ ...s, [key]: value }));

  const save = async () => {
    setSaving(true);
    try {
      const token = localStorage.getItem(ADMIN_TOKEN_KEY);
      const res = await fetch(`${basePath}/api/settings`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": token || "",
        },
        body: JSON.stringify(settings),
      });
      if (!res.ok) {
        const responseBody = await res.json().catch(() => null) as { error?: unknown } | null;
        throw new Error(typeof responseBody?.error === "string" ? responseBody.error : "Failed to save settings.");
      }
      const saved = await res.json();
      setSettings({ ...EMPTY, ...saved });
      queryClient.setQueryData(["site-settings"], saved);
      toast({ title: "Saved", description: "Site settings updated successfully." });
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to save settings.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AdminLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="animate-spin text-primary" size={32} />
        </div>
      </AdminLayout>
    );
  }

  if (loadError) {
    return (
      <AdminLayout>
        <div className="p-6 md:p-8 max-w-4xl">
          <Card className="border-destructive/30 p-6">
            <h1 className="text-xl font-semibold">Settings could not be loaded</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Check your connection and retry. Your saved settings have not been changed.
            </p>
            <Button onClick={() => void loadSettings()} className="mt-4" data-testid="button-retry-site-settings">
              Try again
            </Button>
          </Card>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="p-6 md:p-8 max-w-4xl space-y-8">
        <div>
          <h1 className="text-3xl font-bold mb-2">Site Settings</h1>
          <p className="text-muted-foreground text-sm">
            Edit the legal pages and social media links shown to your users. Markdown supported (use # for headings, - for bullets).
          </p>
        </div>

        <Card className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary">
              <Smartphone size={18} />
            </div>
            <div>
              <h2 className="font-semibold">Google Play app banner</h2>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Show or pause the Google Play banner for signed-in Android users. iPhone users continue to see the web app install guide.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Label htmlFor="get-app-banner-enabled" className="text-sm text-muted-foreground">
              {settings.get_app_banner_enabled === "true" ? "Enabled" : "Paused"}
            </Label>
            <Switch
              id="get-app-banner-enabled"
              checked={settings.get_app_banner_enabled === "true"}
              onCheckedChange={(enabled) => update("get_app_banner_enabled", String(enabled))}
              aria-label="Enable Google Play app banner"
              data-testid="switch-get-app-banner"
            />
          </div>
        </Card>

        <Card className="flex flex-col gap-4 border-emerald-500/25 bg-card p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg bg-emerald-500/10 p-2 text-emerald-400">
              <Snowflake size={18} />
            </div>
            <div>
              <h2 className="font-semibold">Christmas design</h2>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Apply festive colors and a seasonal greeting across user-facing pages. Admin pages stay unchanged.
                Save all changes to apply the design.
              </p>
              <div className="mt-4 max-w-xl space-y-1.5">
                <Label htmlFor="christmas-greeting-text">Christmas greeting</Label>
                <Input
                  id="christmas-greeting-text"
                  value={settings.christmas_greeting_text}
                  onChange={(event) => update("christmas_greeting_text", event.target.value)}
                  maxLength={100}
                  placeholder="Season’s greetings from Vitu Movies"
                  data-testid="input-christmas-greeting"
                />
                <p className="text-xs text-muted-foreground">
                  {settings.christmas_greeting_text.length}/100 characters
                </p>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Label htmlFor="christmas-design-enabled" className="text-sm text-muted-foreground">
              {settings.christmas_design_enabled === "true" ? "On" : "Off"}
            </Label>
            <Switch
              id="christmas-design-enabled"
              checked={settings.christmas_design_enabled === "true"}
              onCheckedChange={(enabled) => update("christmas_design_enabled", String(enabled))}
              aria-label="Enable Christmas design for users"
              data-testid="switch-christmas-design"
            />
          </div>
        </Card>

        <WhatsAppPairingCard />

        <Card className="space-y-5 p-6">
          <div>
            <h2 className="text-xl font-semibold">WhatsApp community, payment help, and movie announcements</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Set the links sent with receipts and payment-failure help messages. Add movie announcement groups or channels and a help-line number.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="whatsapp-movie-announcement-channels">Movie announcement channels</Label>
            <Textarea
              id="whatsapp-movie-announcement-channels"
              value={settings.whatsapp_movie_announcement_channel_urls}
              onChange={(event) => update("whatsapp_movie_announcement_channel_urls", event.target.value)}
              placeholder={"https://whatsapp.com/channel/channel-id"}
              rows={3}
              data-testid="input-whatsapp-movie-announcement-channels"
            />
            <p className="text-xs text-muted-foreground">
              Paste one public channel link per line, up to 20. The connected Vitu phone must be an admin or owner of each channel.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="whatsapp-movie-announcement-groups">Movie announcement groups</Label>
            <Textarea
              id="whatsapp-movie-announcement-groups"
              value={settings.whatsapp_movie_announcement_group_urls}
              onChange={(event) => update("whatsapp_movie_announcement_group_urls", event.target.value)}
              placeholder={"https://chat.whatsapp.com/group-invite-one\nhttps://chat.whatsapp.com/group-invite-two"}
              rows={4}
              data-testid="input-whatsapp-movie-announcement-groups"
            />
            <p className="text-xs text-muted-foreground">
              Paste one group invite link per line, up to 20. The connected Vitu phone must already be a member of each group. Published admin uploads will be announced there.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="whatsapp-group-invite">WhatsApp group invite link</Label>
              <Input
                id="whatsapp-group-invite"
                type="url"
                value={settings.whatsapp_group_invite_url}
                onChange={(event) => update("whatsapp_group_invite_url", event.target.value)}
                placeholder="https://chat.whatsapp.com/..."
                data-testid="input-whatsapp-group-invite"
              />
              <p className="text-xs text-muted-foreground">Used for subscriber receipts and payment-help links.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="whatsapp-channel-invite">WhatsApp channel link</Label>
              <Input
                id="whatsapp-channel-invite"
                type="url"
                value={settings.whatsapp_channel_invite_url}
                onChange={(event) => update("whatsapp_channel_invite_url", event.target.value)}
                placeholder="https://whatsapp.com/channel/..."
                data-testid="input-whatsapp-channel-invite"
              />
              <p className="text-xs text-muted-foreground">
                This public channel link is also used for movie announcements when the connected phone is an admin or owner.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="whatsapp-help-line">Help-line phone number</Label>
              <Input
                id="whatsapp-help-line"
                type="tel"
                value={settings.whatsapp_help_line}
                onChange={(event) => update("whatsapp_help_line", event.target.value)}
                maxLength={32}
                placeholder="Example: +256 700 000 000"
                data-testid="input-whatsapp-help-line"
              />
              <p className="text-xs text-muted-foreground">
                Included in WhatsApp messages when a subscription payment fails. Use the country code.
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-6 space-y-6">
          <div className="flex items-center gap-2 mb-2">
            <Share2 size={18} className="text-primary" />
            <h2 className="text-xl font-semibold">Social Media Links</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="twitter">Twitter / X URL</Label>
              <Input id="twitter" value={settings.twitter_url} onChange={(e) => update("twitter_url", e.target.value)} placeholder="https://twitter.com/yourhandle" />
            </div>
            <div>
              <Label htmlFor="whatsapp">WhatsApp URL</Label>
              <Input id="whatsapp" value={settings.whatsapp_url} onChange={(e) => update("whatsapp_url", e.target.value)} placeholder="https://wa.me/256700000000" />
            </div>
            <div>
              <Label htmlFor="tiktok">TikTok URL</Label>
              <Input id="tiktok" value={settings.tiktok_url} onChange={(e) => update("tiktok_url", e.target.value)} placeholder="https://tiktok.com/@yourhandle" />
            </div>
            <div>
              <Label htmlFor="facebook">Facebook URL (optional)</Label>
              <Input id="facebook" value={settings.facebook_url} onChange={(e) => update("facebook_url", e.target.value)} placeholder="https://facebook.com/yourpage" />
            </div>
            <div className="md:col-span-2">
              <Label htmlFor="instagram">Instagram URL (optional)</Label>
              <Input id="instagram" value={settings.instagram_url} onChange={(e) => update("instagram_url", e.target.value)} placeholder="https://instagram.com/yourhandle" />
            </div>
          </div>
        </Card>

        <Card className="p-6 space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <FileText size={18} className="text-primary" />
            <h2 className="text-xl font-semibold">Terms & Conditions</h2>
          </div>
          <Textarea
            value={settings.terms_content}
            onChange={(e) => update("terms_content", e.target.value)}
            rows={12}
            className="font-mono text-sm"
            placeholder="# Terms & Conditions&#10;&#10;Your terms here..."
          />
        </Card>

        <Card className="p-6 space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <FileText size={18} className="text-primary" />
            <h2 className="text-xl font-semibold">Privacy Policy</h2>
          </div>
          <Textarea
            value={settings.privacy_content}
            onChange={(e) => update("privacy_content", e.target.value)}
            rows={12}
            className="font-mono text-sm"
            placeholder="# Privacy Policy&#10;&#10;Your privacy policy here..."
          />
        </Card>

        <Card className="p-6 space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <FileText size={18} className="text-primary" />
            <h2 className="text-xl font-semibold">Refund Policy</h2>
          </div>
          <Textarea
            value={settings.refund_content}
            onChange={(e) => update("refund_content", e.target.value)}
            rows={12}
            className="font-mono text-sm"
            placeholder="# Refund Policy&#10;&#10;Your refund policy here..."
          />
        </Card>

        <div className="sticky bottom-4 z-10">
          <Button onClick={save} disabled={saving} size="lg" className="w-full md:w-auto shadow-lg">
            {saving ? <Loader2 className="animate-spin mr-2" size={16} /> : <Save className="mr-2" size={16} />}
            Save All Changes
          </Button>
        </div>
      </div>
    </AdminLayout>
  );
}
