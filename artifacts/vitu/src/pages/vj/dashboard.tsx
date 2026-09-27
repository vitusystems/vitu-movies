import { useEffect, useState } from "react";
import { VjLayout } from "@/components/vj-layout";
import { vjJson } from "@/lib/vj-fetch";
import { Eye, Film, Banknote, Wallet, Clock } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import type { VjAnalytics } from "@workspace/api-client-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

interface Earnings {
  movieCount: number;
  totalViews: number;
  watchHours: number;
  grossUgx: number;
  paidUgx: number;
  pendingUgx: number;
  availableUgx: number;
  withdrawalUnlocked: boolean;
  ratePer1000WatchHoursUgx: number;
}
interface Me {
  displayName: string;
  username: string;
  role: string;
}

export default function VjDashboard() {
  const [me, setMe] = useState<Me | null>(null);
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [analytics, setAnalytics] = useState<VjAnalytics | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const loadEarnings = () => {
      vjJson<Earnings>("/api/sub-admins/me/earnings")
        .then((data) => { if (mounted) setEarnings(data); })
        .catch(() => {});
    };
    vjJson<Me>("/api/sub-admins/me").then(setMe).catch(() => {});
    loadEarnings();
    vjJson<VjAnalytics>("/api/sub-admins/me/analytics")
      .then(setAnalytics)
      .catch((err) => setAnalyticsError(err instanceof Error ? err.message : "Could not load analytics"))
      .finally(() => setAnalyticsLoading(false));
    const interval = window.setInterval(loadEarnings, 30_000);
    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, []);

  return (
    <VjLayout>
      <div className="space-y-6">
        <div>
            <h1 className="text-3xl font-bold tracking-tight">Welcome back, {me?.displayName ?? "VJ"}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Rewards accrue at <span className="text-purple-400 font-medium">UGX {Math.floor((earnings?.ratePer1000WatchHoursUgx ?? 120000) / 1000).toLocaleString()} per qualified hour</span> from paid titles watched by active subscribers. Withdrawals unlock at 1,000 pooled qualified hours.
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          <Stat icon={<Film />} label="Movies Uploaded" value={(earnings?.movieCount ?? 0).toString()} />
          <Stat icon={<Eye />} label="Total Views" value={(earnings?.totalViews ?? 0).toLocaleString()} />
          <Stat icon={<Clock />} label="Qualified Watch Hours" value={(earnings?.watchHours ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} />
          <Stat icon={<Banknote />} label="Rewards Earned" value={`UGX ${(earnings?.grossUgx ?? 0).toLocaleString()}`} tone="text-foreground" />
          <Stat icon={<Wallet />} label="Unpaid Balance" value={`UGX ${(earnings?.availableUgx ?? 0).toLocaleString()}`} tone="text-purple-400" />
        </div>

        <div className="rounded-xl border border-border/50 bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="font-medium">Withdrawal access</p>
            <span className={`text-xs font-semibold ${earnings?.withdrawalUnlocked ? "text-primary" : "text-amber-400"}`}>
              {earnings?.withdrawalUnlocked ? "Unlocked" : "Locked"}
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${Math.min(100, ((earnings?.watchHours ?? 0) / 1000) * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {(earnings?.watchHours ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} / 1,000 qualified hours
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="border border-border/50 rounded-xl bg-card p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Pending Payouts</h3>
              <Clock size={18} className="text-amber-400" />
            </div>
            <p className="text-2xl font-bold tabular-nums">UGX {(earnings?.pendingUgx ?? 0).toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">Awaiting admin approval / payment</p>
          </div>
          <div className="border border-border/50 rounded-xl bg-card p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Paid Out Since Reset</h3>
              <Banknote size={18} className="text-primary" />
            </div>
            <p className="text-2xl font-bold tabular-nums">UGX {(earnings?.paidUgx ?? 0).toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">Payments under the current watch-hour payout balance</p>
          </div>
        </div>

        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-semibold">Performance analytics</h2>
            <p className="text-sm text-muted-foreground mt-1">Views, top movies, and upload activity from your account.</p>
          </div>
          {analyticsError ? (
            <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
              Could not load analytics: {analyticsError}
            </div>
          ) : analyticsLoading ? (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <ChartCard title="Daily views · last 30 days"><div className="h-64 animate-pulse rounded-lg bg-muted/40" /></ChartCard>
              <ChartCard title="Top titles by qualified watch hours"><div className="h-64 animate-pulse rounded-lg bg-muted/40" /></ChartCard>
            </div>
          ) : analytics ? (
            <>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <ChartCard title="Daily views · last 30 days">
                  {analytics.dailyViews.length ? (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={analytics.dailyViews} margin={{ top: 10, right: 8, bottom: 4, left: -12 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                          <XAxis
                            dataKey="date"
                            tickFormatter={formatDateTick}
                            interval={5}
                            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            width={42}
                            tickFormatter={(value) => Number(value).toLocaleString()}
                            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            labelFormatter={(label) => formatDateTick(String(label))}
                            formatter={(value) => [Number(value ?? 0).toLocaleString(), "Views"]}
                            contentStyle={{ background: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: 10 }}
                          />
                          <Line type="monotone" dataKey="views" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : <ChartEmpty text="Daily view data will appear here." />}
                  <p className="mt-2 text-xs text-muted-foreground">
                    Daily history starts with this release. Older views remain included in lifetime totals.
                  </p>
                </ChartCard>

                <ChartCard title="Top titles by qualified watch hours">
                  {analytics.topMovies.length ? (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={analytics.topMovies.slice(0, 8)} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                          <XAxis
                            type="number"
                            allowDecimals
                            tickFormatter={(value) => Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 })}
                            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            type="category"
                            dataKey="title"
                            width={118}
                            tickFormatter={shortTitle}
                            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            formatter={(value) => [Number(value ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 }), "Watch hours"]}
                            contentStyle={{ background: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: 10 }}
                          />
                          <Bar dataKey="watchHours" fill="hsl(var(--primary))" radius={[0, 5, 5, 0]} maxBarSize={20} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : <ChartEmpty text="Upload a movie to start tracking performance." />}
                </ChartCard>

                <ChartCard title="Monthly uploads · last 12 months">
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.uploadsByMonth} margin={{ top: 10, right: 8, bottom: 4, left: -14 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                        <XAxis
                          dataKey="month"
                          tickFormatter={formatMonthTick}
                          interval={2}
                          tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          width={38}
                          tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          labelFormatter={formatMonthTick}
                          formatter={(value) => [Number(value ?? 0).toLocaleString(), "Movies"]}
                          contentStyle={{ background: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: 10 }}
                        />
                        <Bar dataKey="movies" fill="hsl(var(--primary))" radius={[5, 5, 0, 0]} maxBarSize={28} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ChartCard>
              </div>
            </>
          ) : null}
        </section>

        <div className="flex flex-wrap gap-3">
          <Link href="/vj/upload"><Button className="bg-purple-600 hover:bg-purple-600/90">Upload a Movie</Button></Link>
          <Link href="/vj/withdrawals"><Button variant="outline">Request Withdrawal</Button></Link>
          <Link href="/vj/movies"><Button variant="ghost">See My Movies</Button></Link>
        </div>
      </div>
    </VjLayout>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-border/50 bg-card p-5">
      <h3 className="mb-3 font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function ChartEmpty({ text }: { text: string }) {
  return <div className="flex h-64 items-center justify-center rounded-lg bg-muted/20 px-4 text-center text-sm text-muted-foreground">{text}</div>;
}

function formatDateTick(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return new Intl.DateTimeFormat("en-UG", { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
}

function formatMonthTick(value: string) {
  const date = new Date(`${value}-01T00:00:00.000Z`);
  return new Intl.DateTimeFormat("en-UG", { month: "short", timeZone: "UTC" }).format(date);
}

function shortTitle(value: string) {
  return value.length > 18 ? `${value.slice(0, 16)}…` : value;
}

function Stat({ icon, label, value, tone = "text-foreground" }: { icon: React.ReactNode; label: string; value: string; tone?: string }) {
  return (
    <div className="border border-border/50 rounded-xl bg-card p-4 space-y-1">
      <div className={`flex items-center gap-2 text-xs ${tone === "text-purple-400" ? "text-purple-400" : "text-muted-foreground"}`}>
        <span className={tone === "text-purple-400" ? "" : "[&_svg]:size-4"}>{icon}</span> {label}
      </div>
      <div className={`text-2xl font-bold tabular-nums ${tone}`}>{value}</div>
    </div>
  );
}
