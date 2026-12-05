import { useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, BookOpen, ShieldCheck } from "lucide-react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";

const endpointClass = "rounded-md bg-muted px-2 py-1 font-mono text-xs sm:text-sm";
const codeClass = "overflow-x-auto rounded-xl border border-border/60 bg-muted/60 p-4 text-xs leading-relaxed sm:text-sm";
const DEFAULT_API_PRICE_UGX = 70_000;

export default function ApiDocumentationPage() {
  const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
  const [apiPriceUgx, setApiPriceUgx] = useState(DEFAULT_API_PRICE_UGX);

  useEffect(() => {
    fetch(`${basePath}/api/developer/pricing`)
      .then((response) => response.ok ? response.json() : null)
      .then((result) => {
        if (Number.isSafeInteger(result?.priceUgx) && result.priceUgx > 0) setApiPriceUgx(result.priceUgx);
      })
      .catch(() => {});
  }, [basePath]);

  return (
    <Layout>
      <article className="container mx-auto max-w-5xl px-4 py-10 md:px-8 md:py-16">
        <Link href="/developer/api" className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary">
          <ArrowLeft size={16} /> Developer API
        </Link>
        <header className="mb-10">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-sm text-primary">
            <BookOpen size={16} /> Developer documentation
          </div>
          <h1 className="text-3xl font-bold tracking-tight md:text-5xl">Vitu Movies API</h1>
          <p className="mt-4 max-w-3xl text-lg text-muted-foreground">
            Integrate Vitu’s published movie catalog into your website or application. This reference covers access, authentication, movie data, video links, and the live publication stream.
          </p>
          <Button asChild className="mt-6"><Link href="/developer/api">Manage API access and keys</Link></Button>
        </header>

        <nav aria-label="API documentation sections" className="mb-10 flex flex-wrap gap-2">
          {[
            ["Getting started", "#getting-started"],
            ["Authentication", "#authentication"],
            ["Movie endpoints", "#movie-endpoints"],
            ["Movie response", "#movie-response"],
            ["Live stream", "#live-stream"],
            ["Errors and security", "#errors-security"],
          ].map(([label, href]) => (
            <a key={href} href={href} className="rounded-full border border-border px-3 py-1.5 text-sm text-muted-foreground hover:border-primary/50 hover:text-primary">{label}</a>
          ))}
        </nav>

        <div className="space-y-10">
          <section id="getting-started" className="scroll-mt-24 space-y-4">
            <h2 className="text-2xl font-semibold">Getting started</h2>
            <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
              <li><Link href="/sign-up" className="text-primary underline">Create a Vitu account</Link> or sign in.</li>
              <li>Open the <Link href="/developer/api" className="text-primary underline">Developer API page</Link> and start the one-time 14-day trial.</li>
              <li>Create an API key. Copy and store its full value immediately; it is shown only once.</li>
              <li>Send requests from your server with the key in the <code className={endpointClass}>x-api-key</code> header.</li>
            </ol>
            <p className="text-sm text-muted-foreground">After the trial, the standard API price is UGX {apiPriceUgx.toLocaleString()} per month; your Developer API page shows the current price for your account. Renewal uses the phone number saved in your Vitu profile and requires approval of the mobile-money payment prompt.</p>
          </section>

          <section id="authentication" className="scroll-mt-24 space-y-4">
            <h2 className="text-2xl font-semibold">Authentication</h2>
            <p className="text-muted-foreground">Every catalog request needs an active, unrevoked Vitu API key and active developer access. Use either supported header:</p>
            <pre className={codeClass}>{`x-api-key: vitu_live_YOUR_KEY
# Or:
Authorization: Bearer vitu_live_YOUR_KEY`}</pre>
            <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
              <ShieldCheck size={20} className="shrink-0 text-amber-500" />
              <p>Keep the key on a trusted server. Do not put it in browser JavaScript, a public mobile build, a repository, or a URL. Revoke a key from the Developer API page if it is exposed.</p>
            </div>
          </section>

          <section id="movie-endpoints" className="scroll-mt-24 space-y-5">
            <h2 className="text-2xl font-semibold">Movie endpoints</h2>
            <p className="text-muted-foreground">All examples use this API base path:</p>
            <pre className={codeClass}>{`${window.location.origin}${basePath}/api/developer`}</pre>
            <div className="space-y-4">
              <div className="rounded-xl border border-border p-5">
                <h3 className="font-semibold"><span className={endpointClass}>GET</span> <code>/v1/movies</code></h3>
                <p className="mt-2 text-sm text-muted-foreground">Returns published movies with metadata and signed video-file links. The response is paginated.</p>
                <div className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
                  <p><code className={endpointClass}>limit</code> Number of items; defaults to 25, maximum 100.</p>
                  <p><code className={endpointClass}>offset</code> Number of items to skip; defaults to 0.</p>
                  <p><code className={endpointClass}>q</code> Optional title search, up to 100 characters.</p>
                </div>
                <pre className={`${codeClass} mt-4`}>{`curl "${window.location.origin}${basePath}/api/developer/v1/movies?limit=25&offset=0&q=Uganda" \\
  -H "x-api-key: vitu_live_YOUR_KEY"`}</pre>
                <p className="mt-3 text-sm text-muted-foreground">Response shape: <code>{`{ "movies": [...], "total": 42, "limit": 25, "offset": 0 }`}</code>.</p>
              </div>
              <div className="rounded-xl border border-border p-5">
                <h3 className="font-semibold"><span className={endpointClass}>GET</span> <code>/v1/movies/:id</code></h3>
                <p className="mt-2 text-sm text-muted-foreground">Returns one published movie by its numeric ID. Unpublished or unknown IDs return 404.</p>
                <pre className={`${codeClass} mt-4`}>{`curl "${window.location.origin}${basePath}/api/developer/v1/movies/123" \\
  -H "x-api-key: vitu_live_YOUR_KEY"`}</pre>
              </div>
            </div>
          </section>

          <section id="movie-response" className="scroll-mt-24 space-y-4">
            <h2 className="text-2xl font-semibold">Movie response and video files</h2>
            <p className="text-muted-foreground">Each movie object contains the fields below. Values reflect the published catalog record; optional metadata may be empty.</p>
            <pre className={codeClass}>{`{
  "id": 123,
  "title": "Example Movie",
  "description": "A movie description.",
  "poster": "https://…",
  "genre": "Drama",
  "year": 2026,
  "rating": "PG",
  "duration": "1h 40m",
  "isFree": false,
  "isFeatured": false,
  "isSeries": false,
  "isClearCopy": false,
  "actors": "Actor One, Actor Two",
  "vj": "VJ Example",
  "externalMovieId": "tmdb:12345",
  "parentMovieId": null,
  "videoUrl": "https://…signed…",
  "videoFileUrl": "https://…signed…",
  "videoUrlExpiresAt": "2026-10-22T12:00:00.000Z",
  "seasons": [
    {
      "season": 1,
      "episodes": [
        {
          "ep": 1,
          "title": "Episode 1",
          "url": "https://…signed…",
          "videoFileUrl": "https://…signed…"
        }
      ]
    }
  ]
}`}</pre>
            <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
              <li><code>actors</code>, <code>vj</code>, <code>externalMovieId</code>, and <code>parentMovieId</code> expose cast, VJ attribution, the optional TMDB/IMDb source ID, and the linked parent movie. Nullable fields are returned as <code>null</code> when unavailable.</li>
              <li><code>isFeatured</code>, <code>isSeries</code>, and <code>isClearCopy</code> describe catalog placement and movie relationships.</li>
              <li><code>videoFileUrl</code> is the signed direct video-file link. <code>videoUrl</code> is retained as a compatibility field.</li>
              <li>Movie and episode links expire after one hour. Read <code>videoUrlExpiresAt</code> and request fresh movie data when a link expires.</li>
              <li><code>seasons</code> is <code>null</code> when the movie has no valid season/episode data; otherwise, each episode has a signed link in both <code>url</code> and <code>videoFileUrl</code>.</li>
              <li>Only published movies are returned. A movie being listed does not change its access terms or grant rights to redistribute it.</li>
            </ul>
          </section>

          <section id="live-stream" className="scroll-mt-24 space-y-4">
            <h2 className="text-2xl font-semibold">Live publication stream</h2>
            <p className="text-muted-foreground">Use the server-sent events endpoint to receive movie records as they become newly published:</p>
            <pre className={codeClass}>{`curl -N "${window.location.origin}${basePath}/api/developer/v1/movies/stream?after=123" \\
  -H "x-api-key: vitu_live_YOUR_KEY" \\
  -H "Accept: text/event-stream"`}</pre>
            <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
              <li>After an initial catalog fetch, set <code>after</code> to the highest movie ID you have processed.</li>
              <li>Each movie arrives as an SSE <code>movie</code> event. Its JSON data uses the same movie response shape.</li>
              <li>Save each event ID. Reconnect with <code>Last-Event-ID</code> to continue after the last processed movie.</li>
              <li>The server sends keep-alive comments. If access expires, is paused, or the key is revoked, it sends <code>access-ended</code> and closes the connection.</li>
              <li>Use a backend SSE client or a streaming HTTP client. The browser’s native <code>EventSource</code> cannot set the required API-key header.</li>
            </ul>
          </section>

          <section id="errors-security" className="scroll-mt-24 space-y-4">
            <h2 className="text-2xl font-semibold">Errors and security</h2>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-muted/50 text-muted-foreground"><tr><th className="p-3">Status</th><th className="p-3">Meaning</th><th className="p-3">What to do</th></tr></thead>
                <tbody className="divide-y divide-border">
                  <tr><td className="p-3 font-mono">400</td><td className="p-3">Invalid movie ID</td><td className="p-3">Use a positive numeric ID.</td></tr>
                  <tr><td className="p-3 font-mono">401</td><td className="p-3">Missing, invalid, or revoked API key</td><td className="p-3">Check the key header or create a new key.</td></tr>
                  <tr><td className="p-3 font-mono">403</td><td className="p-3">Developer access expired or paused</td><td className="p-3">Review access and renewal on the Developer API page.</td></tr>
                  <tr><td className="p-3 font-mono">404</td><td className="p-3">Published movie not found</td><td className="p-3">Check the ID and publication status.</td></tr>
                </tbody>
              </table>
            </div>
            <p className="text-sm text-muted-foreground">There is no public browser-safe API key. Do not log complete keys or signed URLs, and do not store or serve expired media links as permanent URLs.</p>
          </section>
        </div>
      </article>
    </Layout>
  );
}
