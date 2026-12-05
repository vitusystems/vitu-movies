import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth, useUser } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminLayout } from "@/components/admin-layout";
import { BookOpen, Check, Clock3, Copy, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const DEFAULT_API_PRICE_UGX = 70_000;
const formatUgx = (amount: number) => `UGX ${Number(amount).toLocaleString()}`;

function formatTimeRemaining(expiresAt: string | number, now: number) {
  const remainingMs = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(remainingMs)) return "Time remaining unavailable";
  if (remainingMs <= 0) return "Expired";

  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;
  return `${days > 0 ? `${days}d ` : ""}${hours > 0 || days > 0 ? `${hours}h ` : ""}${minutes}m remaining`;
}

export default function DeveloperApiPage() {
  const { getToken } = useAuth();
  const { isSignedIn, isLoaded } = useUser();
  const [, setLocation] = useLocation();
  const autoTrialStarted = useRef(false);
  const [data, setData] = useState<any>(null);
  const [standardPriceUgx, setStandardPriceUgx] = useState(DEFAULT_API_PRICE_UGX);
  const [name, setName] = useState("");
  const [secret, setSecret] = useState("");
  const [keyCopied, setKeyCopied] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const priceUgx = Number(data?.priceUgx ?? standardPriceUgx);
  useEffect(() => {
    const interval = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);
  useEffect(() => {
    fetch(`${basePath}/api/developer/pricing`)
      .then((response) => response.ok ? response.json() : null)
      .then((result) => {
        if (Number.isSafeInteger(result?.priceUgx) && result.priceUgx > 0) setStandardPriceUgx(result.priceUgx);
      })
      .catch(() => {});
  }, []);
  const refresh = useCallback(async () => {
    const token = await getToken();
    const response = await fetch(`${basePath}/api/developer/me`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (response.ok) {
      const next = await response.json();
      setData(next);
    }
  }, [getToken]);
  useEffect(() => { if (isSignedIn) void refresh(); }, [isSignedIn, refresh]);
  const request = async (path: string, init: RequestInit = {}) => {
    const token = await getToken();
    return fetch(`${basePath}/api/developer${path}`, {
      ...init, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers },
    });
  };
  const createKey = async () => {
    setBusy(true); setError("");
    try {
      const response = await request("/keys", { method: "POST", body: JSON.stringify({ name }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setSecret(result.secret); setKeyCopied(false); setName(""); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create API key."); }
    finally { setBusy(false); }
  };
  const copyKey = async () => {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setSecret("");
      setKeyCopied(true);
      setError("");
    } catch {
      setError("Could not copy the API key. Check your browser’s clipboard permissions and try again.");
    }
  };
  const dismissPriceChangeNotice = async () => {
    try {
      const response = await request("/me/price-change-notice/dismiss", { method: "PATCH" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not dismiss this notice.");
      setData((current: any) => ({ ...current, priceChangeNotice: null }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not dismiss this notice.");
    }
  };
  const startTrial = async () => {
    if (!isLoaded || busy) return;
    setBusy(true); setError("");
    try {
      if (!isSignedIn) {
        setLocation(`/sign-in?returnTo=${encodeURIComponent("/developer/api?startTrial=1")}`);
        return;
      }
      const token = await getToken();
      if (!token) {
        setLocation(`/sign-in?returnTo=${encodeURIComponent("/developer/api?startTrial=1")}`);
        return;
      }
      const syncResponse = await fetch(`${basePath}/api/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (syncResponse.status === 401) {
        setLocation(`/sign-in?returnTo=${encodeURIComponent("/developer/api?startTrial=1")}`);
        return;
      }
      if (!syncResponse.ok) throw new Error("Could not verify your Vitu account. Please try again.");
      const response = await request("/trial", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json();
      if (response.status === 401) {
        setLocation(`/sign-in?returnTo=${encodeURIComponent("/developer/api?startTrial=1")}`);
        return;
      }
      if (!response.ok) throw new Error(result.error);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start the free trial."); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    if (!isLoaded || !isSignedIn || autoTrialStarted.current) return;
    if (new URLSearchParams(window.location.search).get("startTrial") !== "1") return;
    autoTrialStarted.current = true;
    window.history.replaceState({}, "", `${basePath}/developer/api`);
    void startTrial();
  }, [isLoaded, isSignedIn]);
  if (!isLoaded) return <main className="container mx-auto max-w-4xl p-8" aria-busy="true">Loading account…</main>;
  if (!isSignedIn) return <main className="container mx-auto max-w-4xl space-y-6 p-8">
    <header><p className="text-sm font-semibold uppercase tracking-widest text-primary">Vitu Movies</p><h1 className="mt-2 text-3xl font-bold">Developer API</h1><p className="mt-3 text-muted-foreground">Fetch all published Vitu movies for your website or app, including metadata and signed video-file URLs. Standard API access costs {formatUgx(standardPriceUgx)} per month after the free trial; your account page shows your current price.</p></header>
    <section className="rounded-xl border border-border bg-card p-6"><h2 className="text-xl font-semibold">Quick start</h2><p className="mt-2 text-muted-foreground">Create a revocable API key from your profile. Activate access before making API requests. Keep the key on your server and send it in the <code>x-api-key</code> header.</p>
      <pre className="mt-4 overflow-x-auto rounded-lg bg-muted p-4 text-sm">{`GET ${window.location.origin}${basePath}/api/developer/v1/movies\nx-api-key: vitu_live_YOUR_KEY`}</pre>
      <p className="mt-3 text-sm">The listing includes all published movies, including cast, VJ attribution, optional TMDB/IMDb source IDs, and clear-copy/linked-translation fields. Each response includes a signed <code>videoFileUrl</code> that opens the actual video file; <code>videoUrl</code> remains available for compatibility. Series episodes include the same file link on each episode. Links expire after one hour; check <code>videoUrlExpiresAt</code>. Use <code>limit</code>, <code>offset</code>, and <code>q</code> to browse or search. Movie detail: <code>GET /api/developer/v1/movies/:id</code>.</p>
      <p className="mt-2 text-sm">To receive newly published movies without repeatedly listing the catalog, keep an authenticated connection open to <code>GET /api/developer/v1/movies/stream</code>. It sends <code>movie</code> events with the same movie data and video file links. When connecting after an initial catalog fetch, pass the highest movie ID as <code>?after=ID</code>; send the last event ID as <code>Last-Event-ID</code> when reconnecting. All newly published movies are forwarded.</p>
      <Button asChild variant="outline" className="mt-5"><Link href="/docs/api"><BookOpen size={16} className="mr-2" />Read the full API documentation</Link></Button>
    </section>
    <div className="flex flex-wrap gap-3"><Button onClick={() => setLocation(`/sign-in?returnTo=${encodeURIComponent("/developer/api?startTrial=1")}`)}>Start 14-day free trial</Button><Button asChild><Link href="/sign-up?returnTo=%2Fdeveloper%2Fapi%3FstartTrial%3D1">Create account</Link></Button><Button asChild variant="outline"><Link href="/sign-in?returnTo=%2Fdeveloper%2Fapi%3FstartTrial%3D1">Sign in</Link></Button></div>
  </main>;
  return <main className="container mx-auto max-w-5xl space-y-8 p-6 md:p-10">
    <header><p className="text-sm font-semibold uppercase tracking-widest text-primary">Vitu Movies</p><h1 className="mt-2 text-3xl font-bold">Developer API</h1><p className="mt-2 text-muted-foreground">Connect your website or app to Vitu’s published movie catalog.</p></header>
    {data?.priceChangeNotice && new Date(data.priceChangeNotice.expiresAt).getTime() > clock && <aside role="status" aria-live="polite" className="flex items-start justify-between gap-4 rounded-xl border border-primary/30 bg-primary/5 p-4">
      <p className="text-sm">Your Developer API monthly price changed from <strong>{formatUgx(data.priceChangeNotice.fromUgx)}</strong> to <strong>{formatUgx(data.priceChangeNotice.toUgx)}</strong>. The new price applies to future renewals.</p>
      <Button variant="ghost" size="icon" aria-label="Dismiss price change notice" onClick={() => void dismissPriceChangeNotice()}><X size={18} /></Button>
    </aside>}
    <section className="rounded-xl border border-border bg-card p-6">
      <h2 className="text-xl font-semibold">API access</h2>
      <p className="mt-2 text-muted-foreground">{formatUgx(priceUgx)} per month. Each request is authenticated with your own revocable API key.</p>
      <p className="mt-3">{data?.access ? `${data.access.isTrial ? "14-day free trial" : "Paid access"} until ${new Date(data.access.expiresAt).toLocaleDateString()}` : "No access yet"} · {data?.requests ?? 0} requests recorded</p>
      {data?.access?.isPaused ? <span className="mt-4 inline-block rounded-full bg-amber-500/10 px-3 py-1 text-sm text-amber-600">API access paused by an administrator</span> :
       data?.access?.active ? <div className="mt-4 flex flex-wrap items-center gap-2">
         <span className="inline-flex rounded-full bg-green-500/10 px-3 py-1 text-sm text-green-600">{data.access.isTrial ? "Free trial active" : "Access active"}</span>
         <span data-testid="text-api-access-time-remaining" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground" aria-live="polite">
           <Clock3 size={14} aria-hidden="true" />
           {formatTimeRemaining(data.access.expiresAt, clock)}
         </span>
       </div> :
        !data?.access ? <div className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground">Start with 14 days of free API access. After the trial, continue for {formatUgx(priceUgx)} per month.</p>
          <Button disabled={busy} onClick={() => void startTrial()}>{busy ? "Starting free trial…" : "Start 14-day free trial"}</Button>
        </div> :
        <div className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground">Your free trial or paid access has ended. Renew for {formatUgx(priceUgx)} per month using the mobile-money number saved on your profile: <strong>{data.phone || "No phone number saved"}</strong>.</p>
          {!data.phone && <Link href="/profile" className="text-sm text-primary underline">Add a phone number to your profile</Link>}
          <Button disabled={busy || !data.phone} onClick={async () => {
            setBusy(true); setError("");
            try {
              const token = await getToken();
              const response = await fetch(`${basePath}/api/payments/nylon/developer-api-checkout`, {
                method: "POST",
                headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                body: JSON.stringify({}),
              });
              const result = await response.json();
              if (!response.ok) throw new Error(result.error);
              setError(result.message ?? "Approve the mobile-money prompt on your profile number.");
            } catch (e) { setError(e instanceof Error ? e.message : "Payment could not start."); }
            finally { setBusy(false); }
          }}>{busy ? "Starting payment…" : `Pay ${formatUgx(priceUgx)} / month`}</Button>
        </div>}
      {error && <p className="mt-3 text-sm text-amber-600">{error}</p>}
    </section>
    <section className="rounded-xl border border-border bg-card p-6">
      <h2 className="text-xl font-semibold">API keys</h2>
      <p className="mt-2 text-sm text-muted-foreground">Create keys at any time. API requests require active access.</p>
      <AnimatePresence mode="wait" initial={false}>
        {secret ? (
          <motion.div
            key="api-key-secret"
            data-testid="panel-api-key-secret"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8, height: 0, marginTop: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="my-4 overflow-hidden rounded-lg border border-amber-500/40 bg-amber-500/5 p-4"
          >
            <strong>Copy this key now. It won’t be shown again.</strong>
            <div className="mt-2 break-all font-mono text-sm">{secret}</div>
            <Button className="mt-2" variant="outline" data-testid="button-copy-api-key" onClick={() => void copyKey()}>
              <Copy size={16} className="mr-2" />Copy key
            </Button>
          </motion.div>
        ) : keyCopied ? (
          <motion.div
            key="api-key-copied"
            data-testid="status-api-key-copied"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="my-4 flex items-center gap-3 rounded-lg border border-green-500/30 bg-green-500/5 p-4 text-sm text-green-700 dark:text-green-400"
          >
            <motion.span
              initial={{ scale: 0, rotate: -35 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 16, delay: 0.08 }}
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-green-500/15"
            >
              <Check size={18} aria-hidden="true" />
            </motion.span>
            <span><strong>API key copied.</strong> It’s now hidden for security.</span>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Key name, e.g. My website" /><Button data-testid="button-create-developer-api-key" disabled={!name.trim() || busy} onClick={() => void createKey()}>Create API key</Button></div>
      <div className="mt-4 divide-y divide-border">{(data?.keys ?? []).map((key: any) => <div key={key.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><strong>{key.name}</strong><p className="font-mono text-sm text-muted-foreground">{key.prefix}… · {key.revokedAt ? "Revoked" : "Active"}</p></div>{!key.revokedAt && <div className="flex gap-2"><Button variant="outline" size="sm" onClick={async () => { const next = prompt("New key name", key.name); if (next?.trim()) { await request(`/keys/${key.id}`, { method: "PATCH", body: JSON.stringify({ name: next }) }); await refresh(); } }}>Rename</Button><Button variant="destructive" size="sm" onClick={async () => { if (confirm("Revoke this key? Apps using it will stop working.")) { await request(`/keys/${key.id}`, { method: "DELETE" }); await refresh(); } }}>Revoke</Button></div>}</div>)}</div>
    </section>
    <section className="rounded-xl border border-border bg-card p-6">
      <h2 className="text-xl font-semibold">Quick start</h2><p className="mt-2 text-muted-foreground">Only published movies are returned. Keep your API key on a trusted server; never expose it in public browser code.</p>
      <pre className="mt-4 overflow-x-auto rounded-lg bg-muted p-4 text-sm">{`curl \"${window.location.origin}${basePath}/api/developer/v1/movies\" \\\\\\n  -H \"x-api-key: vitu_live_YOUR_KEY\"`}</pre>
      <p className="mt-3 text-sm">The list contains all published movies and supports <code>limit</code>, <code>offset</code>, and title search with <code>q</code>. Responses include cast (<code>actors</code>), VJ attribution, optional TMDB/IMDb source IDs, featured/series/clear-copy flags, parent movie IDs, and signed <code>videoFileUrl</code> links (with <code>videoUrl</code> kept for compatibility). Movie and episode links expire after one hour. Use <code>GET /api/developer/v1/movies/stream</code> with your key to receive newly published movies as <code>movie</code> events. Pass the highest movie ID as <code>?after=ID</code> after an initial catalog fetch, then reconnect with the last <code>Last-Event-ID</code> to resume. Never expose your API key in public browser code. Build your own app or website links using the movie IDs returned by the API.</p>
      <Button asChild variant="outline" className="mt-5"><Link href="/docs/api"><BookOpen size={16} className="mr-2" />Read the full API documentation</Link></Button>
    </section>
  </main>;
}

export function AdminDeveloperApiPage() {
  const developerApiUrl = `${window.location.origin}${basePath}/developer/api`;
  const [rows, setRows] = useState<any[]>([]);
  const [developers, setDevelopers] = useState<any[]>([]);
  const [movieCatalog, setMovieCatalog] = useState<any[]>([]);
  const [editingLicenseId, setEditingLicenseId] = useState<number | null>(null);
  const [editLicenseIds, setEditLicenseIds] = useState<number[]>([]);
  const [email, setEmail] = useState("");
  const [days, setDays] = useState("30");
  const [standardPrice, setStandardPrice] = useState(String(DEFAULT_API_PRICE_UGX));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editExpiry, setEditExpiry] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => {
    const token = localStorage.getItem("vitu_admin_token");
    const headers: HeadersInit = token ? { "x-admin-token": token } : {};
    Promise.all([
      fetch(`${basePath}/api/developer/admin/usage`, { headers }),
      fetch(`${basePath}/api/developer/admin/developers`, { headers }),
      fetch(`${basePath}/api/developer/admin/movies`, { headers }),
      fetch(`${basePath}/api/developer/admin/pricing`, { headers }),
    ]).then(async ([activityResponse, developerResponse, movieResponse, pricingResponse]) => {
      if (!activityResponse.ok || !developerResponse.ok || !movieResponse.ok || !pricingResponse.ok) throw new Error("Admin session expired. Sign in again.");
      setRows(await activityResponse.json());
      setDevelopers(await developerResponse.json());
      setMovieCatalog(await movieResponse.json());
      const pricing = await pricingResponse.json();
      setStandardPrice(String(pricing.priceUgx));
    }).catch((e) => setError(e instanceof Error ? e.message : "Could not load developer API data."));
  }, [refreshKey]);
  const adminRequest = async (path: string, init: RequestInit = {}) => {
    const token = localStorage.getItem("vitu_admin_token");
    const response = await fetch(`${basePath}/api/developer${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "x-admin-token": token } : {}),
        ...init.headers,
      },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "The request could not be completed.");
    return result;
  };
  const refresh = () => setRefreshKey((v) => v + 1);
  const saveStandardPrice = async () => {
    const priceUgx = Number(standardPrice);
    if (!Number.isSafeInteger(priceUgx) || priceUgx < 1 || priceUgx > 1_000_000_000) {
      setError("Enter a whole-number monthly price from UGX 1 to UGX 1,000,000,000.");
      return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await adminRequest("/admin/pricing", {
        method: "PUT",
        body: JSON.stringify({ priceUgx }),
      });
      setMessage(
        result.notifiedAccounts > 0
          ? `Standard API price updated to ${formatUgx(result.priceUgx)}. ${result.notifiedAccounts} developer account(s) using the standard price will see a two-day notice.`
          : `Standard API price updated to ${formatUgx(result.priceUgx)}.`,
      );
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update the standard API price."); }
    finally { setBusy(false); }
  };
  const saveMovieLicenses = async (userId: number) => {
    setBusy(true); setError(""); setMessage("");
    try {
      await adminRequest(`/admin/developers/${userId}/movies`, {
        method: "PUT", body: JSON.stringify({ movieIds: editLicenseIds }),
      });
      setEditingLicenseId(null);
      setMessage("Movie licenses updated.");
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update movie licenses."); }
    finally { setBusy(false); }
  };
  const createDeveloper = async () => {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await adminRequest("/admin/developers", {
        method: "POST",
        body: JSON.stringify({ email, days: Number(days) }),
      });
      setEmail("");
      setMessage(`Developer API access created for ${result.email} through ${new Date(result.expiresAt).toLocaleDateString()}.`);
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create developer access."); }
    finally { setBusy(false); }
  };
  const startEdit = (developer: any) => {
    setEditingId(developer.userId);
    setEditExpiry(new Date(developer.expiresAt).toISOString().slice(0, 10));
    setEditPrice(String(developer.priceUgx ?? DEFAULT_API_PRICE_UGX));
  };
  const saveEdit = async (userId: number) => {
    setBusy(true); setError("");
    try {
      await adminRequest(`/admin/developers/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({
          expiresAt: new Date(`${editExpiry}T23:59:59`).toISOString(),
          priceUgx: Number(editPrice),
        }),
      });
      setEditingId(null);
      setMessage(`Developer account updated. Monthly API price: ${formatUgx(Number(editPrice))}. If the price changed, the user will see a two-day notice.`);
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update developer account."); }
    finally { setBusy(false); }
  };
  const togglePause = async (developer: any) => {
    setBusy(true); setError("");
    try {
      await adminRequest(`/admin/developers/${developer.userId}`, {
        method: "PATCH",
        body: JSON.stringify({ isPaused: !developer.isPaused }),
      });
      setMessage(developer.isPaused ? "API access resumed." : "API access paused.");
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not change API status."); }
    finally { setBusy(false); }
  };
  const deleteDeveloper = async (developer: any) => {
    if (!confirm(`Remove API access for ${developer.email}? Their API keys will be revoked, and their usage history will be retained.`)) return;
    setBusy(true); setError("");
    try {
      await adminRequest(`/admin/developers/${developer.userId}`, { method: "DELETE" });
      setMessage(`API access removed for ${developer.email}; API keys revoked and usage history retained.`);
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not remove developer access."); }
    finally { setBusy(false); }
  };
  return <AdminLayout><div className="mx-auto max-w-6xl space-y-6">
    <header><h1 className="text-3xl font-bold">Developer API</h1><p className="text-muted-foreground">Create and manage developer access, pause or resume API keys, and review request activity.</p></header>
    {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {message && <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">{message}</p>}
    <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="text-lg font-semibold">Standard API monthly price</h2>
      <p className="mt-1 text-sm text-muted-foreground">Set the default amount developers pay after their free trial. Accounts with an individual price override keep that price. Developers on the standard price receive a two-day change notice.</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-sm text-muted-foreground">Monthly amount (UGX)
          <Input data-testid="input-standard-developer-api-price" className="mt-1 w-48" type="number" min="1" max="1000000000" step="1" value={standardPrice} onChange={(event) => setStandardPrice(event.target.value)} />
        </label>
        <Button data-testid="button-save-standard-developer-api-price" disabled={busy || !Number.isSafeInteger(Number(standardPrice)) || Number(standardPrice) < 1 || Number(standardPrice) > 1_000_000_000} onClick={() => void saveStandardPrice()}>{busy ? "Saving…" : "Save standard price"}</Button>
      </div>
    </section>
    <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="text-lg font-semibold">Create developer API account</h2>
      <p className="mt-1 text-sm text-muted-foreground">The developer must already have a Vitu login. This grants API access only and does not create login credentials.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Input className="min-w-56 max-w-sm" type="email" placeholder="Existing Vitu user email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input className="w-32" type="number" min="1" max="365" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Access duration in days" />
        <Button disabled={busy || !email.trim() || Number(days) < 1 || Number(days) > 365} onClick={() => void createDeveloper()}>{busy ? "Working…" : "Create API access"}</Button>
      </div>
    </section>
    <section className="overflow-x-auto rounded-xl border border-border bg-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Developer accounts</h2>
          <p className="text-sm text-muted-foreground">Only assigned published movies appear in a developer’s API. API responses include one-hour signed video links. Pausing blocks all keys.</p>
          <a className="mt-1 inline-block text-sm text-primary underline underline-offset-4" href={`${basePath}/developer/api`} target="_blank" rel="noreferrer">Open developer API page</a>
          <p className="break-all font-mono text-xs text-muted-foreground">{developerApiUrl}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={busy} onClick={async () => {
            try {
              await navigator.clipboard.writeText(developerApiUrl);
              setError("");
              setMessage(`Developer API link copied: ${developerApiUrl}`);
            } catch {
              setError("Could not copy the link. Use the displayed URL to share the developer API page.");
            }
          }}>Copy share link</Button>
          <Button variant="outline" disabled={busy} onClick={refresh}>Refresh</Button>
        </div>
      </div>
      <table className="w-full min-w-[850px] text-left text-sm">
        <thead><tr className="border-b border-border text-muted-foreground"><th className="p-2">Developer</th><th className="p-2">Access</th><th className="p-2">Expires</th><th className="p-2">Monthly price</th><th className="p-2">Movies</th><th className="p-2">Keys / requests</th><th className="p-2">Actions</th></tr></thead>
        <tbody>{developers.map((developer) => <Fragment key={developer.userId}>
          <tr className="border-b border-border/50 align-top">
            <td className="p-2"><strong>{developer.name || developer.email}</strong><p className="text-xs text-muted-foreground">{developer.email}</p>{developer.isTrial && <span className="text-xs text-muted-foreground">Trial</span>}</td>
             <td className="p-2">{developer.isPaused ? "Paused" : developer.active ? "Active" : "Expired"}</td>
            <td className="p-2">{new Date(developer.expiresAt).toLocaleDateString()}</td>
            <td className="p-2">{formatUgx(developer.priceUgx ?? DEFAULT_API_PRICE_UGX)}</td>
             <td className="p-2">{developer.licensedMovieIds?.length ?? 0}</td>
            <td className="p-2">{developer.activeKeyCount}/{developer.keyCount} keys · {developer.requestCount} requests</td>
            <td className="p-2"><div className="flex flex-wrap gap-2">
               <Button size="sm" variant="outline" disabled={busy} onClick={() => {
                 setEditingLicenseId(editingLicenseId === developer.userId ? null : developer.userId);
                 setEditLicenseIds(developer.licensedMovieIds ?? []);
               }}>License movies</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void togglePause(developer)}>{developer.isPaused ? "Resume" : "Pause"}</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => startEdit(developer)}>Edit</Button>
              <Button size="sm" variant="destructive" disabled={busy} onClick={() => void deleteDeveloper(developer)}>Remove</Button>
            </div></td>
          </tr>
            {editingLicenseId === developer.userId && <tr><td colSpan={7} className="p-3">
             <fieldset className="space-y-3">
               <legend className="font-medium">Published movies licensed to {developer.name || developer.email}</legend>
               <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
                 {movieCatalog.map((movie) => <label key={movie.id} className="flex items-start gap-2 rounded border border-border p-2 text-sm">
                   <input type="checkbox" checked={editLicenseIds.includes(movie.id)} onChange={(event) => setEditLicenseIds((ids) => event.target.checked ? [...ids, movie.id] : ids.filter((id) => id !== movie.id))} />
                   <span>{movie.title}{movie.year ? ` (${movie.year})` : ""}</span>
                 </label>)}
                 {movieCatalog.length === 0 && <p className="text-sm text-muted-foreground">No published movies are available to license.</p>}
               </div>
               <div className="flex gap-2"><Button size="sm" disabled={busy} onClick={() => void saveMovieLicenses(developer.userId)}>Save licenses</Button><Button size="sm" variant="ghost" onClick={() => setEditingLicenseId(null)}>Cancel</Button></div>
             </fieldset>
           </td></tr>}
            {editingId === developer.userId && <tr><td colSpan={7} className="p-3">
             <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs text-muted-foreground">Access expiry<Input type="date" value={editExpiry} onChange={(e) => setEditExpiry(e.target.value)} /></label>
               <label className="text-xs text-muted-foreground">Monthly price (UGX)<Input type="number" min="1" max="1000000000" step="1" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} /></label>
                <Button className="self-end" size="sm" disabled={busy || !editExpiry || !Number.isSafeInteger(Number(editPrice)) || Number(editPrice) < 1 || Number(editPrice) > 1_000_000_000} onClick={() => void saveEdit(developer.userId)}>Save</Button>
              <Button className="self-end" size="sm" variant="ghost" onClick={() => setEditingId(null)}>Cancel</Button>
            </div>
          </td></tr>}
        </Fragment>)}</tbody>
      </table>
      {developers.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No developer API accounts yet.</p>}
    </section>
    <section className="overflow-x-auto rounded-xl border border-border bg-card p-5">
      <div className="mb-3 flex items-center justify-between"><div><h2 className="text-lg font-semibold">Latest API activity</h2><p className="text-sm text-muted-foreground">Latest 500 request records.</p></div><Button variant="outline" disabled={busy} onClick={refresh}>Refresh</Button></div>
      <table className="w-full min-w-[650px] text-left text-sm"><thead><tr className="border-b border-border text-muted-foreground"><th className="p-2">Developer</th><th className="p-2">Endpoint</th><th className="p-2">Status</th><th className="p-2">Origin</th><th className="p-2">Time</th></tr></thead><tbody>{rows.map((r) => <tr key={r.id} className="border-b border-border/50"><td className="p-2">{r.email ?? "Unknown"}</td><td className="p-2 font-mono">{r.endpoint}</td><td className="p-2">{r.statusCode}</td><td className="p-2">{r.origin ?? "—"}</td><td className="p-2">{new Date(r.createdAt).toLocaleString()}</td></tr>)}</tbody></table>
    </section>
  </div></AdminLayout>;
}
