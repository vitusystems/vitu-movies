import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { useAuth, useUser } from "@clerk/react";
import { Copy, ExternalLink, KeyRound, Loader2, Plus, Trash2 } from "lucide-react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

interface DeveloperKey {
  id: number;
  name: string;
  prefix: string;
  revokedAt: string | null;
}

interface DeveloperAccount {
  access: { active: boolean; isPaused: boolean; expiresAt: string; isTrial: boolean } | null;
  keys: DeveloperKey[];
  priceUgx: number;
}

export function DeveloperApiProfileCard() {
  const { getToken } = useAuth();
  const { isLoaded, isSignedIn } = useUser();
  const [, setLocation] = useLocation();
  const [account, setAccount] = useState<DeveloperAccount | null>(null);
  const [keyName, setKeyName] = useState("");
  const [newSecret, setNewSecret] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const autoTrialStarted = useRef(false);

  const refresh = useCallback(async () => {
    const token = await getToken();
    const response = await fetch(`${basePath}/api/developer/me`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) throw new Error("Could not load developer API settings.");
    setAccount(await response.json());
  }, [getToken]);

  useEffect(() => {
    void refresh().catch((e) => setError(e instanceof Error ? e.message : "Could not load developer API settings."));
  }, [refresh]);

  const request = async (path: string, init: RequestInit = {}) => {
    const token = await getToken();
    const response = await fetch(`${basePath}/api/developer${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "The request could not be completed.");
    return result;
  };

  const createKey = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await request("/keys", { method: "POST", body: JSON.stringify({ name: keyName }) });
      setNewSecret(result.secret);
      setKeyName("");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create API key.");
    } finally {
      setBusy(false);
    }
  };

  const startTrial = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!isLoaded || !isSignedIn) {
        setLocation(`/sign-in?returnTo=${encodeURIComponent("/profile?startDeveloperTrial=1")}`);
        return;
      }
      const token = await getToken();
      if (!token) {
        setLocation(`/sign-in?returnTo=${encodeURIComponent("/profile?startDeveloperTrial=1")}`);
        return;
      }
      const syncResponse = await fetch(`${basePath}/api/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (syncResponse.status === 401) {
        setLocation(`/sign-in?returnTo=${encodeURIComponent("/profile?startDeveloperTrial=1")}`);
        return;
      }
      if (!syncResponse.ok) throw new Error("Could not verify your Vitu account. Please try again.");
      await request("/trial", { method: "POST" });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the free trial.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!isLoaded || !isSignedIn || autoTrialStarted.current) return;
    if (new URLSearchParams(window.location.search).get("startDeveloperTrial") !== "1") return;
    autoTrialStarted.current = true;
    window.history.replaceState({}, "", `${basePath}/profile`);
    void startTrial();
  }, [isLoaded, isSignedIn]);

  const revokeKey = async (key: DeveloperKey) => {
    if (!window.confirm(`Revoke "${key.name}"? Apps using this key will stop working.`)) return;
    setBusy(true);
    setError("");
    try {
      await request(`/keys/${key.id}`, { method: "DELETE" });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not revoke API key.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="border-border/50 bg-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><KeyRound size={18} /> Developer API</CardTitle>
        <CardDescription>Create and manage keys for your apps and websites. Keep keys on a trusted server.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {account ? (
          <>
            <p className="text-sm">
              {account.access?.active
                ? `${account.access.isTrial ? "14-day free trial" : "Access active"} · expires ${new Date(account.access.expiresAt).toLocaleDateString()}`
                : account.access?.isPaused ? "API access is paused." : `API access costs UGX ${account.priceUgx.toLocaleString()} per month.`}
            </p>
            {!account.access && <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Get 14 days of free API access. Paid access is UGX {account.priceUgx.toLocaleString()} per month after the trial.</p>
              <Button type="button" size="sm" disabled={busy} onClick={() => void startTrial()}>
                {busy ? <Loader2 size={16} className="mr-2 animate-spin" /> : <Plus size={16} className="mr-2" />}
                Start 14-day free trial
              </Button>
            </div>}
            {account.access?.isTrial && account.access.active && <p className="text-xs text-muted-foreground">After the trial ends, renew using the mobile-money number saved on your profile.</p>}
            {newSecret && (
              <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
                <p className="text-sm font-medium">Copy this key now. It won’t be shown again.</p>
                <p className="break-all font-mono text-xs">{newSecret}</p>
                <Button type="button" size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(newSecret)}>
                  <Copy size={14} className="mr-2" /> Copy API key
                </Button>
              </div>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="Key name, e.g. My website" />
              <Button type="button" data-testid="button-create-developer-api-key" disabled={busy || !keyName.trim()} onClick={() => void createKey()}>
                {busy ? <Loader2 size={16} className="mr-2 animate-spin" /> : <Plus size={16} className="mr-2" />}
                Create API key
              </Button>
            </div>
            <div className="divide-y divide-border">
              {account.keys.map((key) => (
                <div key={key.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <div>
                    <p className="text-sm font-medium">{key.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{key.prefix}… · {key.revokedAt ? "Revoked" : "Active"}</p>
                  </div>
                  {!key.revokedAt && (
                    <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => void revokeKey(key)}>
                      <Trash2 size={14} className="mr-2" /> Revoke
                    </Button>
                  )}
                </div>
              ))}
              {account.keys.length === 0 && <p className="py-2 text-sm text-muted-foreground">No API keys yet.</p>}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{error || "Loading developer API settings…"}</p>
        )}
        {error && account && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button asChild type="button" variant="outline">
          <Link href="/developer/api">Manage access, payment, and API settings <ExternalLink size={14} className="ml-2" /></Link>
        </Button>
      </CardContent>
    </Card>
  );
}
