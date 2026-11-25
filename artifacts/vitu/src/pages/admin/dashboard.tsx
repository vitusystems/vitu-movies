import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useGetAdminStats,
  useGetMovieDownloads,
  useGetAnalytics,
  getGetAdminStatsQueryKey,
  getGetMovieDownloadsQueryKey,
  getGetAnalyticsQueryKey,
} from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Film, Users, Crown, Gift, Star, Eye, TrendingUp, Download, Wifi, BarChart3, RefreshCw, ExternalLink, LifeBuoy } from "lucide-react";
import { Link } from "wouter";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";

type Range = "day" | "week" | "month" | "year";
const RANGE_LABELS: Record<Range, string> = {
  day: "Today (hourly)",
  week: "Last 7 Days",
  month: "Last 30 Days",
  year: "Last 12 Months",
};
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

type AnnouncementPerformance = {
  summary: { totalAnnouncements: number; activeAnnouncements: number; polls: number; totalVotes: number };
  announcements: Array<{
    id: number;
    title: string;
    displayMode: string;
    status: string;
    createdAt: string;
    poll: null | {
      totalVotes: number;
      options: Array<{ label: string; votes: number; percentage: number }>;
    };
  }>;
};

export default function AdminDashboard() {
  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [performanceTab, setPerformanceTab] = useState("site");

  const liveQueryOpts = {
    staleTime: 30_000,
    refetchInterval: 10_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
  } as const;

  const {
    data: stats,
    isLoading,
    isError: statsError,
    error: statsErrorDetails,
    refetch: refetchStats,
    dataUpdatedAt: statsUpdatedAt,
  } = useGetAdminStats({
    query: { queryKey: getGetAdminStatsQueryKey(), ...liveQueryOpts },
  });
  const {
    data: downloads,
    isError: downloadsError,
    error: downloadsErrorDetails,
    refetch: refetchDownloads,
  } = useGetMovieDownloads({
    query: { queryKey: getGetMovieDownloadsQueryKey(), ...liveQueryOpts },
  });

  const [range, setRange] = useState<Range>("week");
  const {
    data: analytics,
    isLoading: analyticsLoading,
    isError: analyticsError,
    error: analyticsErrorDetails,
    refetch: refetchAnalytics,
  } = useGetAnalytics(
    { range },
    { query: {
      queryKey: getGetAnalyticsQueryKey({ range }),
      ...liveQueryOpts,
      enabled: performanceTab === "site",
    } },
  );
  const announcementPerformanceQuery = useQuery<AnnouncementPerformance>({
    queryKey: ["/api/announcements/performance"],
    enabled: performanceTab === "announcements",
    refetchInterval: performanceTab === "announcements" ? 30_000 : false,
    queryFn: async () => {
      const token = localStorage.getItem("vitu_admin_token");
      const response = await fetch(`${basePath}/api/announcements/performance`, {
        headers: token ? { "x-admin-token": token } : {},
      });
      if (response.status === 401) throw new Error("Admin session expired. Sign in again.");
      if (!response.ok) throw new Error("Could not load announcement performance.");
      return response.json();
    },
  });

  const refreshAll = async () => {
    setIsRefreshing(true);
    try {
      await Promise.allSettled([
        queryClient.refetchQueries({ queryKey: getGetAdminStatsQueryKey() }),
        queryClient.refetchQueries({ queryKey: getGetMovieDownloadsQueryKey() }),
        queryClient.refetchQueries({ queryKey: getGetAnalyticsQueryKey({ range }) }),
        queryClient.refetchQueries({ queryKey: ["/api/announcements/performance"] }),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const lastUpdatedLabel = statsUpdatedAt
    ? new Date(statsUpdatedAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : "—";

  if (isLoading) {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <h1 className="text-3xl font-bold tracking-tight">Dashboard Overview</h1>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-32 rounded-xl" />
            ))}
          </div>
        </div>
      </AdminLayout>
    );
  }

  const statCards = [
    {
      title: "Online Now",
      value: stats ? stats.onlineUsers.toLocaleString() : "—",
      icon: Wifi,
      color: "text-green-400",
      bgColor: "bg-green-500/10",
      live: true,
    },
    {
      title: "Total Movies",
      value: stats ? stats.totalMovies.toLocaleString() : "—",
      icon: Film,
      color: "text-blue-500",
      bgColor: "bg-blue-500/10",
    },
    {
      title: "Total Views",
      value: stats ? stats.totalViews.toLocaleString() : "—",
      icon: Eye,
      color: "text-cyan-500",
      bgColor: "bg-cyan-500/10",
    },
    {
      title: "Total Downloads",
      value: stats?.totalDownloads?.toLocaleString() ?? "—",
      icon: Download,
      color: "text-indigo-500",
      bgColor: "bg-indigo-500/10",
    },
    {
      title: "Total Users",
      value: stats ? stats.totalUsers.toLocaleString() : "—",
      icon: Users,
      color: "text-emerald-500",
      bgColor: "bg-emerald-500/10",
    },
    {
      title: "Subscribers",
      value: stats ? stats.subscribedUsers.toLocaleString() : "—",
      icon: Crown,
      color: "text-amber-500",
      bgColor: "bg-amber-500/10",
    },
    {
      title: "Free Movies",
      value: stats ? stats.freeMovies.toLocaleString() : "—",
      icon: Gift,
      color: "text-purple-500",
      bgColor: "bg-purple-500/10",
    },
  ];

  const chartData = Array.isArray(analytics?.buckets) ? analytics.buckets : [];
  const totals = {
    downloads: Number(analytics?.totals?.downloads ?? 0),
    signups: Number(analytics?.totals?.signups ?? 0),
    signins: Number(analytics?.totals?.signins ?? 0),
    newSubscribers: Number(analytics?.totals?.newSubscribers ?? 0),
  };

  const topDownloads = (downloads ?? []).filter((d) => d.downloads > 0).slice(0, 8);

  return (
    <AdminLayout>
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight mb-2">Dashboard Overview</h1>
            <p className="text-muted-foreground">Welcome to the Vitu administration panel.</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground hidden sm:inline">
              Live · updated {lastUpdatedLabel}
            </span>
            <Button variant="outline" size="sm" asChild className="gap-2">
              <a href="/" target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14} />
                View Site
              </a>
            </Button>
            <Button variant="outline" size="sm" onClick={refreshAll} disabled={isRefreshing} className="gap-2">
              <RefreshCw size={14} className={isRefreshing ? "animate-spin" : ""} />
              Refresh
            </Button>
          </div>
        </div>

        {statsError && (
          <div role="alert" data-testid="status-admin-dashboard-stats-error" className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-destructive">
              Dashboard totals could not be loaded: {statsErrorDetails instanceof Error ? statsErrorDetails.message : "Please try again."}
            </p>
            <Button variant="outline" size="sm" onClick={() => void refetchStats()} data-testid="button-retry-admin-dashboard-stats">Retry totals</Button>
          </div>
        )}

        {/* KPI cards */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <Card key={card.title} className="border-border/50 bg-card/50">
                <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                  <CardTitle className="text-xs font-medium text-muted-foreground truncate">
                    {card.title}
                  </CardTitle>
                  <div className={`w-7 h-7 rounded-full ${card.bgColor} flex items-center justify-center shrink-0`}>
                    <Icon size={14} className={card.color} />
                  </div>
                </CardHeader>
                <CardContent>
                  {card.live ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">With accounts</span>
                        <span className="flex items-center gap-2 text-xl font-bold text-foreground">
                          {stats ? stats.onlineUsers.toLocaleString() : "—"}
                          <span className="relative flex h-2 w-2" aria-label="Live">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" />
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2">
                        <span className="text-xs text-muted-foreground">Without accounts</span>
                        <span className="text-xl font-bold text-foreground">{stats ? stats.onlineAnonymousUsers.toLocaleString() : "—"}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-2xl font-bold text-foreground">{card.value}</div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Card className="border-border/50 bg-card/50">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <LifeBuoy size={20} />
              </div>
              <div>
                <h2 className="font-semibold">User help requests</h2>
                <p className="text-sm text-muted-foreground">Read messages submitted by signed-in viewers.</p>
              </div>
            </div>
            <Button asChild className="gap-2 self-start sm:self-auto">
              <Link href="/admin/help-requests">Open inbox</Link>
            </Button>
          </CardContent>
        </Card>

        {/* Analytics */}
        <Card className="border-border/50 bg-card/50">
          <Tabs value={performanceTab} onValueChange={setPerformanceTab}>
          <CardHeader className="flex flex-col gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 size={18} className="text-primary" />
                {performanceTab === "site" ? "Performance Analytics" : "Announcement Performance"}
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                {performanceTab === "site" ? RANGE_LABELS[range] : "Poll participation and current announcement status"}
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <TabsList aria-label="Dashboard performance views">
                <TabsTrigger value="site">Site performance</TabsTrigger>
                <TabsTrigger value="announcements">Announcements</TabsTrigger>
              </TabsList>
              {performanceTab === "site" && <div className="flex flex-wrap gap-2">
                {(["day", "week", "month", "year"] as Range[]).map((r) => (
                  <Button
                    key={r}
                    variant={r === range ? "default" : "outline"}
                    size="sm"
                    onClick={() => setRange(r)}
                    className="capitalize"
                  >
                    {r}
                  </Button>
                ))}
              </div>}
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            <TabsContent value="announcements" className="space-y-6">
              {announcementPerformanceQuery.isLoading ? <Skeleton className="h-72 rounded-lg" /> :
              announcementPerformanceQuery.isError ? (
                <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
                  {announcementPerformanceQuery.error instanceof Error ? announcementPerformanceQuery.error.message : "Could not load announcement performance."}
                  <Button className="ml-3" size="sm" variant="outline" onClick={() => void announcementPerformanceQuery.refetch()}>Retry</Button>
                </div>
              ) : announcementPerformanceQuery.data ? (
                <>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    <TotalChip label="Announcements" value={announcementPerformanceQuery.data.summary.totalAnnouncements} color="text-primary" />
                    <TotalChip label="Active now" value={announcementPerformanceQuery.data.summary.activeAnnouncements} color="text-emerald-400" />
                    <TotalChip label="Polls" value={announcementPerformanceQuery.data.summary.polls} color="text-cyan-400" />
                    <TotalChip label="Poll votes" value={announcementPerformanceQuery.data.summary.totalVotes} color="text-amber-400" />
                  </div>
                  <p className="text-xs text-muted-foreground">Poll totals reflect current votes. Views and link clicks are not tracked yet.</p>
                  {announcementPerformanceQuery.data.announcements.length === 0 ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">No announcements have been created yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {announcementPerformanceQuery.data.announcements.map((announcement) => (
                        <section key={announcement.id} className="rounded-lg border border-border/50 bg-background p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="font-semibold">{announcement.title}</h3>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {announcement.displayMode === "popup" ? "Popup" : "Banner"} · Created {new Date(announcement.createdAt).toLocaleDateString()}
                              </p>
                            </div>
                            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                              announcement.status === "active" ? "bg-emerald-500/10 text-emerald-400" :
                              announcement.status === "scheduled" ? "bg-amber-500/10 text-amber-400" :
                              "bg-muted text-muted-foreground"
                            }`}>{announcement.status}</span>
                          </div>
                          {announcement.poll ? (
                            <div className="mt-4 space-y-3">
                              <div className="flex justify-between text-sm">
                                <span className="font-medium">Poll results</span>
                                <span className="text-muted-foreground">{announcement.poll.totalVotes.toLocaleString()} votes</span>
                              </div>
                              {announcement.poll.options.map((option) => (
                                <div key={option.label} className="space-y-1.5">
                                  <div className="flex justify-between gap-3 text-sm">
                                    <span className="truncate">{option.label}</span>
                                    <span className="shrink-0 tabular-nums text-muted-foreground">{option.votes.toLocaleString()} · {option.percentage}%</span>
                                  </div>
                                  <div
                                    role="progressbar"
                                    aria-label={`${option.label}: ${option.percentage}%`}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-valuenow={option.percentage}
                                    className="h-2 overflow-hidden rounded-full bg-muted"
                                  ><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${option.percentage}%` }} /></div>
                                </div>
                              ))}
                            </div>
                          ) : <p className="mt-3 text-sm text-muted-foreground">No poll attached to this announcement.</p>}
                        </section>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Announcement analytics are not available yet.
                </p>
              )}
            </TabsContent>
            <TabsContent value="site" className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <TotalChip label="Downloads" value={totals.downloads} color="text-indigo-400" />
              <TotalChip label="Sign-ups" value={totals.signups} color="text-emerald-400" />
              <TotalChip label="Sign-ins" value={totals.signins} color="text-cyan-400" />
              <TotalChip label="New Subs" value={totals.newSubscribers} color="text-amber-400" />
            </div>

            {analyticsLoading ? (
              <Skeleton className="h-72 rounded-lg" />
            ) : analyticsError ? (
              <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
                {analyticsErrorDetails instanceof Error ? analyticsErrorDetails.message : "Could not load site performance."}
                <Button className="ml-3" size="sm" variant="outline" onClick={() => void refetchAnalytics()}>
                  Retry
                </Button>
              </div>
            ) : chartData.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-12">No activity yet for this period.</p>
            ) : (
              <div className="h-72 min-w-0 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="dl" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#818cf8" stopOpacity={0.6} />
                        <stop offset="95%" stopColor="#818cf8" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="su" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#34d399" stopOpacity={0.6} />
                        <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="si" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.6} />
                        <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="ns" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#fbbf24" stopOpacity={0.6} />
                        <stop offset="95%" stopColor="#fbbf24" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="bucket" stroke="#7aad82" fontSize={11} tickLine={false} />
                    <YAxis stroke="#7aad82" fontSize={11} tickLine={false} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0d1f11",
                        border: "1px solid #1e3a24",
                        borderRadius: 8,
                      }}
                      labelStyle={{ color: "#e8f5e2" }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                    <Area type="monotone" dataKey="downloads" stroke="#818cf8" fillOpacity={1} fill="url(#dl)" name="Downloads" />
                    <Area type="monotone" dataKey="signups" stroke="#34d399" fillOpacity={1} fill="url(#su)" name="Sign-ups" />
                    <Area type="monotone" dataKey="signins" stroke="#22d3ee" fillOpacity={1} fill="url(#si)" name="Sign-ins" />
                    <Area type="monotone" dataKey="newSubscribers" stroke="#fbbf24" fillOpacity={1} fill="url(#ns)" name="New Subs" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
            </TabsContent>
          </CardContent>
          </Tabs>
        </Card>

        {/* Two columns: Top Movies + Top Downloads */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="border-border/50 bg-card/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp size={18} className="text-primary" />
                Top 5 Most Viewed
              </CardTitle>
            </CardHeader>
            <CardContent>
              {stats?.topMovies && stats.topMovies.length > 0 ? (
                <ol className="space-y-2">
                  {stats.topMovies.map((m, idx) => (
                    <li key={m.id}>
                      <Link
                        href={`/movie/${m.id}`}
                        className="flex items-center justify-between p-3 rounded-lg bg-background hover:bg-background/60 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-md bg-primary/15 text-primary text-xs font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="font-medium truncate">{m.title}</span>
                        </div>
                        <div className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums shrink-0">
                          <Eye size={14} className="text-muted-foreground" />
                          {m.viewCount.toLocaleString()}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground p-3">No views recorded yet.</p>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/50 bg-card/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Download size={18} className="text-primary" />
                Top Downloaded Movies
              </CardTitle>
            </CardHeader>
            <CardContent>
              {topDownloads.length > 0 ? (
                <ol className="space-y-2">
                  {topDownloads.map((m, idx) => (
                    <li key={m.movieId}>
                      <Link
                        href={`/movie/${m.movieId}`}
                        className="flex items-center justify-between p-3 rounded-lg bg-background hover:bg-background/60 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-md bg-indigo-500/15 text-indigo-400 text-xs font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="font-medium truncate">{m.title}</span>
                        </div>
                        <div className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums shrink-0">
                          <Download size={14} className="text-muted-foreground" />
                          {m.downloads.toLocaleString()}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ol>
              ) : downloadsError ? (
                <div className="space-y-3 p-3">
                  <p role="alert" data-testid="status-admin-dashboard-downloads-error" className="text-sm text-destructive">
                    {downloadsErrorDetails instanceof Error ? downloadsErrorDetails.message : "Could not load download totals."}
                  </p>
                  <Button variant="outline" size="sm" onClick={() => void refetchDownloads()} data-testid="button-retry-admin-dashboard-downloads">Retry downloads</Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground p-3">No downloads yet.</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Highlights */}
        <Card className="border-border/50 bg-card/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Star size={18} className="text-primary" />
              Content Highlights
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex justify-between items-center p-3 rounded-lg bg-background">
                <span className="font-medium text-muted-foreground">Featured Movies</span>
                <span className="text-xl font-bold">{stats?.featuredMovies ?? 0}</span>
              </div>
              <div className="flex justify-between items-center p-3 rounded-lg bg-background">
                <span className="font-medium text-muted-foreground">Premium Movies</span>
                <span className="text-xl font-bold">{(stats?.totalMovies ?? 0) - (stats?.freeMovies ?? 0)}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}

function TotalChip({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="rounded-lg bg-background border border-border/40 px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold tabular-nums ${color}`}>{value.toLocaleString()}</div>
    </div>
  );
}
