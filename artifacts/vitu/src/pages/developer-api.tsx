import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useAuth, useUser } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminLayout } from "@/components/admin-layout";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function DeveloperApiPage() {
  const { getToken } = useAuth();
  const { isSignedIn } = useUser();
  const [data, setData] = useState<any>(null);
  const [name, setName] = useState("");
  const [secret, setSecret] = useState("");
  const [movieUrlTemplate, setMovieUrlTemplate] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const token = await getToken();
    const response = await fetch(`${basePath}/api/developer/me`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (response.ok) {
      const next = await response.json();
      setData(next);
      setMovieUrlTemplate(next.access?.movieUrlTemplate ?? "");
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
      setSecret(result.secret); setName(""); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create API key."); }
    finally { setBusy(false); }
  };
  if (!isSignedIn) return <main className="container mx-auto max-w-4xl space-y-6 p-8">
    <header><p className="text-sm font-semibold uppercase tracking-widest text-primary">Vitu Movies</p><h1 className="mt-2 text-3xl font-bold">Developer API</h1><p className="mt-3 text-muted-foreground">Fetch Vitu’s published movie catalog for your website or app. API access costs UGX 70,000 per month; admins can grant time-limited trials.</p></header>
    <section className="rounded-xl border border-border bg-card p-6"><h2 className="text-xl font-semibold">Quick start</h2><p className="mt-2 text-muted-foreground">Create a Vitu account, activate access, then create a revocable API key. Keep that key on your server and send it in the <code>x-api-key</code> header.</p>
      <pre className="mt-4 overflow-x-auto rounded-lg bg-muted p-4 text-sm">{`GET ${window.location.origin}${basePath}/api/developer/v1/movies\nx-api-key: vitu_live_YOUR_KEY`}</pre>
      <p className="mt-3 text-sm">The listing includes all published movies, both recent and older titles. Use <code>limit</code>, <code>offset</code>, and <code>q</code> to browse or search. Movie detail: <code>GET /api/developer/v1/movies/:id</code>.</p>
      <p className="mt-2 text-sm">Configure a movie URL template in your developer account, such as <code>https://yourapp.com/movie/{"{id}"}</code>. Each movie response then includes a <code>shareUrl</code> that opens on your own app or website.</p>
    </section>
    <div className="flex gap-3"><Button asChild><Link href="/sign-up">Create account</Link></Button><Button asChild variant="outline"><Link href="/sign-in">Sign in</Link></Button></div>
  </main>;
  return <main className="container mx-auto max-w-5xl space-y-8 p-6 md:p-10">
    <header><p className="text-sm font-semibold uppercase tracking-widest text-primary">Vitu Movies</p><h1 className="mt-2 text-3xl font-bold">Developer API</h1><p className="mt-2 text-muted-foreground">Connect your website or app to Vitu’s published movie catalog.</p></header>
    <section className="rounded-xl border border-border bg-card p-6">
      <h2 className="text-xl font-semibold">API access</h2>
      <p className="mt-2 text-muted-foreground">UGX 70,000 per month. Each request is authenticated with your own revocable API key.</p>
      <p className="mt-3">{data?.access ? `${data.access.isTrial ? "Trial access" : "Paid access"} until ${new Date(data.access.expiresAt).toLocaleDateString()}` : "No access yet"} · {data?.requests ?? 0} requests recorded</p>
      {data?.access?.active ? <span className="mt-4 inline-block rounded-full bg-green-500/10 px-3 py-1 text-sm text-green-600">Access active</span> :
        <Button className="mt-4" disabled={busy} onClick={async () => {
          setBusy(true); setError("");
          try {
            const token = await getToken();
            const response = await fetch(`${basePath}/api/payments/marzpay/developer-api-checkout`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {} });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            setError(result.message ?? "Approve the mobile-money prompt on your phone.");
          } catch (e) { setError(e instanceof Error ? e.message : "Payment could not start."); }
          finally { setBusy(false); }
        }}>{busy ? "Starting payment…" : "Pay UGX 70,000 / month"}</Button>}
      {error && <p className="mt-3 text-sm text-amber-600">{error}</p>}
    </section>
    <section className="rounded-xl border border-border bg-card p-6">
      <h2 className="text-xl font-semibold">API keys</h2>
      {secret && <div className="my-4 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4"><strong>Copy this key now. It won’t be shown again.</strong><div className="mt-2 break-all font-mono text-sm">{secret}</div><Button className="mt-2" variant="outline" onClick={() => void navigator.clipboard.writeText(secret)}>Copy key</Button></div>}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Key name, e.g. My website" /><Button disabled={!name.trim() || busy || !data?.access?.active} onClick={() => void createKey()}>Create API key</Button></div>
      <div className="mt-4 divide-y divide-border">{(data?.keys ?? []).map((key: any) => <div key={key.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><strong>{key.name}</strong><p className="font-mono text-sm text-muted-foreground">{key.prefix}… · {key.revokedAt ? "Revoked" : "Active"}</p></div>{!key.revokedAt && <div className="flex gap-2"><Button variant="outline" size="sm" onClick={async () => { const next = prompt("New key name", key.name); if (next?.trim()) { await request(`/keys/${key.id}`, { method: "PATCH", body: JSON.stringify({ name: next }) }); await refresh(); } }}>Rename</Button><Button variant="destructive" size="sm" onClick={async () => { if (confirm("Revoke this key? Apps using it will stop working.")) { await request(`/keys/${key.id}`, { method: "DELETE" }); await refresh(); } }}>Revoke</Button></div>}</div>)}</div>
    </section>
    <section className="rounded-xl border border-border bg-card p-6">
      <h2 className="text-xl font-semibold">Your movie links</h2>
      <p className="mt-2 text-sm text-muted-foreground">Set where shared movies open in your app or website. Use <code>{"{id}"}</code> where the movie ID belongs. This link is returned as <code>shareUrl</code> for every movie.</p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Input value={movieUrlTemplate} onChange={(e) => setMovieUrlTemplate(e.target.value)} placeholder="https://yourapp.com/movie/{id}" />
        <Button disabled={busy || !data?.access || !movieUrlTemplate.includes("{id}")} onClick={async () => {
          setBusy(true); setError("");
          try {
            const response = await request("/settings", { method: "PUT", body: JSON.stringify({ movieUrlTemplate }) });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            await refresh();
          } catch (e) { setError(e instanceof Error ? e.message : "Could not save movie link settings."); }
          finally { setBusy(false); }
        }}>Save movie link</Button>
      </div>
      {data?.access?.movieUrlTemplate && <p className="mt-2 text-xs text-muted-foreground">Current: {data.access.movieUrlTemplate}</p>}
    </section>
    <section className="rounded-xl border border-border bg-card p-6">
      <h2 className="text-xl font-semibold">Quick start</h2><p className="mt-2 text-muted-foreground">Only published movies are returned. Keep your API key on a trusted server; never expose it in public browser code.</p>
      <pre className="mt-4 overflow-x-auto rounded-lg bg-muted p-4 text-sm">{`curl \"${window.location.origin}${basePath}/api/developer/v1/movies\" \\\\\\n  -H \"x-api-key: vitu_live_YOUR_KEY\"`}</pre>
      <p className="mt-3 text-sm">The list contains all published movies, new and old, and supports <code>limit</code>, <code>offset</code>, and title search with <code>q</code>. Responses include title, description, poster, genre, year, rating, duration, free/paid status, and your configured <code>shareUrl</code>. Set your URL template above (for example, <code>https://yourapp.com/movie/{"{id}"}</code>) so shared links open on your app, not Vitu.</p>
    </section>
  </main>;
}

export function AdminDeveloperApiPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [email, setEmail] = useState("");
  const [days, setDays] = useState("7");
  const [message, setMessage] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => {
    const token = localStorage.getItem("vitu_admin_token");
    fetch(`${basePath}/api/developer/admin/usage`, { headers: token ? { "x-admin-token": token } : {} })
      .then((r) => r.ok ? r.json() : []).then(setRows).catch(() => setRows([]));
  }, [refreshKey]);
  return <AdminLayout><div className="mx-auto max-w-6xl space-y-6">
    <header><h1 className="text-3xl font-bold">Developer API</h1><p className="text-muted-foreground">Review API activity and grant developer trials.</p></header>
    <section className="rounded-xl border border-border bg-card p-5"><h2 className="text-lg font-semibold">Grant free trial</h2><div className="mt-3 flex flex-wrap gap-2"><Input className="max-w-sm" placeholder="Developer account email" value={email} onChange={(e) => setEmail(e.target.value)} /><Input className="w-28" type="number" min="1" max="90" value={days} onChange={(e) => setDays(e.target.value)} /><Button onClick={async () => { const token = localStorage.getItem("vitu_admin_token"); const r = await fetch(`${basePath}/api/developer/admin/trials`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { "x-admin-token": token } : {}) }, body: JSON.stringify({ email, days: Number(days) }) }); const d = await r.json(); setMessage(r.ok ? `Trial active through ${new Date(d.expiresAt).toLocaleDateString()}` : d.error); }}>Grant trial</Button></div>{message && <p className="mt-2 text-sm">{message}</p>}</section>
    <section className="overflow-x-auto rounded-xl border border-border bg-card p-5"><div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Latest API activity</h2><Button variant="outline" onClick={() => setRefreshKey((v) => v + 1)}>Refresh</Button></div><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-muted-foreground"><th className="p-2">Developer</th><th className="p-2">Endpoint</th><th className="p-2">Status</th><th className="p-2">Origin</th><th className="p-2">Time</th></tr></thead><tbody>{rows.map((r) => <tr key={r.id} className="border-b border-border/50"><td className="p-2">{r.email ?? "Unknown"}</td><td className="p-2 font-mono">{r.endpoint}</td><td className="p-2">{r.statusCode}</td><td className="p-2">{r.origin ?? "—"}</td><td className="p-2">{new Date(r.createdAt).toLocaleString()}</td></tr>)}</tbody></table></section>
  </div></AdminLayout>;
}
