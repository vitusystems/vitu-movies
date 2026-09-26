import { useEffect, useState } from "react";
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

import type { VjAnalytics } from "@workspace/api-client-react";
import { adminJson } from "@/lib/vj-fetch";

interface VjAccount {
  id: number;
  username: string;
  displayName: string;
  earnings: {
    movieCount: number;
    totalViews: number;
    watchHours: number;
    grossUgx: number;
    availableUgx: number;
  };
}

interface VjPerformanceAnalyticsProps {
  vjs: VjAccount[];
  accountsLoading: boolean;
}

export function VjPerformanceAnalytics({ vjs, accountsLoading }: VjPerformanceAnalyticsProps) {
  const [selectedId, setSelectedId] = useState("");
  const [analytics, setAnalytics] = useState<VjAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (vjs.length === 0) {
      setSelectedId("");
      setAnalytics(null);
      return;
    }
    setSelectedId((current) => vjs.some((vj) => String(vj.id) === current) ? current : String(vjs[0].id));
  }, [vjs]);

  useEffect(() => {
    if (!selectedId) {
      setAnalytics(null);
      setError(null);
      setAnalyticsLoading(false);
      return;
    }

    let cancelled = false;
    setAnalytics(null);
    setError(null);
    setAnalyticsLoading(true);
    adminJson<VjAnalytics>(`/api/sub-admins/${selectedId}/analytics`)
      .then((data) => {
        if (!cancelled) setAnalytics(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load VJ analytics");
      })
      .finally(() => {
        if (!cancelled) setAnalyticsLoading(false);
      });

    return () => { cancelled = true; };
  }, [selectedId]);

  const selectedVj = vjs.find((vj) => String(vj.id) === selectedId);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold">VJ performance</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Select a VJ to review views, watch hours, top movies, and upload activity.
          </p>
        </div>
        <div className="w-full space-y-1 sm:w-72">
          <label htmlFor="vj-analytics-select" className="text-sm font-medium">VJ account</label>
          <select
            id="vj-analytics-select"
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
            disabled={accountsLoading || vjs.length === 0}
            className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
          >
            {vjs.length === 0 ? <option value="">No VJ accounts</option> : null}
            {vjs.map((vj) => (
              <option key={vj.id} value={vj.id}>
                {vj.displayName} (@{vj.username})
              </option>
            ))}
          </select>
        </div>
      </div>

      {accountsLoading ? (
        <div className="rounded-xl border border-border/50 bg-card p-6 text-sm text-muted-foreground">Loading VJ accounts…</div>
      ) : vjs.length === 0 ? (
        <div className="rounded-xl border border-border/50 bg-card p-6 text-sm text-muted-foreground">Create a VJ account to view performance analytics.</div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
          Could not load analytics: {error}
        </div>
      ) : analyticsLoading || !analytics || !selectedVj ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <ChartCard title="Daily views · last 30 days"><div className="h-64 animate-pulse rounded-lg bg-muted/40" /></ChartCard>
          <ChartCard title="Top movies by watch hours"><div className="h-64 animate-pulse rounded-lg bg-muted/40" /></ChartCard>
          <ChartCard title="Monthly uploads · last 12 months"><div className="h-56 animate-pulse rounded-lg bg-muted/40" /></ChartCard>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <SummaryCard label="Movies uploaded" value={selectedVj.earnings.movieCount.toLocaleString()} />
            <SummaryCard label="Total views" value={selectedVj.earnings.totalViews.toLocaleString()} />
            <SummaryCard label="Watch hours" value={selectedVj.earnings.watchHours.toLocaleString(undefined, { maximumFractionDigits: 2 })} />
            <SummaryCard label="Gross earnings" value={`UGX ${selectedVj.earnings.grossUgx.toLocaleString()}`} />
            <SummaryCard label="Available" value={`UGX ${selectedVj.earnings.availableUgx.toLocaleString()}`} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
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

            <ChartCard title="Top movies by watch hours">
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
              ) : <ChartEmpty text="This VJ has no uploaded movies yet." />}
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
      )}
    </section>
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

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/50 bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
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