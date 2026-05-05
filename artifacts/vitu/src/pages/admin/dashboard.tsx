import { useGetAdminStats } from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Film, Users, Crown, Gift, Star, Eye, TrendingUp } from "lucide-react";
import { Link } from "wouter";

export default function AdminDashboard() {
  const { data: stats, isLoading } = useGetAdminStats();

  if (isLoading) {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <h1 className="text-3xl font-bold tracking-tight">Dashboard Overview</h1>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map(i => (
              <Skeleton key={i} className="h-32 rounded-xl" />
            ))}
          </div>
        </div>
      </AdminLayout>
    );
  }

  const statCards = [
    {
      title: "Total Movies",
      value: (stats?.totalMovies || 0).toLocaleString(),
      icon: Film,
      color: "text-blue-500",
      bgColor: "bg-blue-500/10"
    },
    {
      title: "Total Views",
      value: (stats?.totalViews || 0).toLocaleString(),
      icon: Eye,
      color: "text-cyan-500",
      bgColor: "bg-cyan-500/10"
    },
    {
      title: "Total Users",
      value: (stats?.totalUsers || 0).toLocaleString(),
      icon: Users,
      color: "text-emerald-500",
      bgColor: "bg-emerald-500/10"
    },
    {
      title: "Subscribed Users",
      value: (stats?.subscribedUsers || 0).toLocaleString(),
      icon: Crown,
      color: "text-amber-500",
      bgColor: "bg-amber-500/10"
    },
    {
      title: "Free Movies",
      value: (stats?.freeMovies || 0).toLocaleString(),
      icon: Gift,
      color: "text-purple-500",
      bgColor: "bg-purple-500/10"
    }
  ];

  return (
    <AdminLayout>
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight mb-2">Dashboard Overview</h1>
          <p className="text-muted-foreground">Welcome to the Vitu administration panel.</p>
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {statCards.map((card, i) => {
            const Icon = card.icon;
            return (
              <Card key={i} className="border-border/50 bg-card/50">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {card.title}
                  </CardTitle>
                  <div className={`w-8 h-8 rounded-full ${card.bgColor} flex items-center justify-center`}>
                    <Icon size={16} className={card.color} />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold text-foreground">{card.value}</div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card className="border-border/50 bg-card/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Star size={18} className="text-primary" />
                Content Highlights
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex justify-between items-center p-3 rounded-lg bg-background">
                  <span className="font-medium text-muted-foreground">Featured Movies</span>
                  <span className="text-xl font-bold">{stats?.featuredMovies || 0}</span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-lg bg-background">
                  <span className="font-medium text-muted-foreground">Premium Movies</span>
                  <span className="text-xl font-bold">{(stats?.totalMovies || 0) - (stats?.freeMovies || 0)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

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
        </div>
      </div>
    </AdminLayout>
  );
}