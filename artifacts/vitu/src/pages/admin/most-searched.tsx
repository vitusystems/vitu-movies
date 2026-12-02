import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { AdminMovieSearchGroup, AdminMovieSearchGroups } from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { adminJson } from "@/lib/vj-fetch";
import { useLocation } from "wouter";
import { ArrowUpRight, Check, Film, RefreshCw, Search, Upload, Users, X } from "lucide-react";

type SearchStatus = "missing" | "found";

export default function AdminMostSearched() {
  const [data, setData] = useState<AdminMovieSearchGroups | null>(null);
  const [status, setStatus] = useState<SearchStatus>("missing");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadSearches = useCallback(async (refresh = false) => {
    setError("");
    setIsRefreshing(refresh);
    try {
      const result = await adminJson<AdminMovieSearchGroups>("/api/admin/searches");
      setData(result);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load movie searches.");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadSearches();
  }, [loadSearches]);

  const groups = [...(status === "missing" ? data?.missing ?? [] : data?.found ?? [])]
    .sort((a, b) => Date.parse(b.lastSearchedAt) - Date.parse(a.lastSearchedAt));

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Most searched</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              See which movie searches match the library and which titles may need uploading.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => void loadSearches(true)}
            disabled={isRefreshing}
            className="gap-2 self-start"
            data-testid="button-refresh-searches"
          >
            <RefreshCw size={15} className={isRefreshing ? "animate-spin" : ""} />
            Refresh
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <SummaryCard title="Missing titles" count={data?.missing.length ?? 0} icon={Search} countClassName="text-destructive" />
          <SummaryCard title="Found in library" count={data?.found.length ?? 0} icon={Film} countClassName="text-emerald-500" />
        </div>

        <div className="flex gap-2 border-b border-border">
          <StatusTab
            active={status === "missing"}
            onClick={() => setStatus("missing")}
            icon={X}
            count={data?.missing.length ?? 0}
            countClassName="text-destructive"
            data-testid="tab-missing-searches"
          >
            Missing searches
          </StatusTab>
          <StatusTab
            active={status === "found"}
            onClick={() => setStatus("found")}
            icon={Check}
            count={data?.found.length ?? 0}
            countClassName="text-emerald-500"
            data-testid="tab-available-searches"
          >
            Found searches
          </StatusTab>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((item) => <Skeleton key={item} className="h-36 rounded-xl" />)}
          </div>
        ) : error ? (
          <Card>
            <CardContent className="space-y-3 py-8 text-center">
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" onClick={() => void loadSearches(true)}>Try again</Button>
            </CardContent>
          </Card>
        ) : groups.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                {status === "missing" ? "No missing searches yet" : "No matching searches yet"}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0 text-sm text-muted-foreground">
              Searches from Browse Library will appear here after viewers pause typing.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {groups.map((group) => <SearchGroupCard key={`${group.isFound}-${group.query}`} group={group} />)}
            {data && (data.found.length + data.missing.length) >= 5000 && (
              <p className="text-center text-xs text-muted-foreground">Showing groups from the latest 5,000 searches.</p>
            )}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

function SummaryCard({ title, count, icon: Icon, countClassName }: {
  title: string;
  count: number;
  icon: typeof Search;
  countClassName: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className="rounded-lg bg-primary/10 p-2 text-primary"><Icon size={18} /></div>
        <div>
          <p className="text-sm text-muted-foreground">{title}</p>
          <p className={`text-2xl font-bold tabular-nums ${countClassName}`}>{count}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function StatusTab({ active, onClick, icon: Icon, children, count, countClassName, "data-testid": testId }: {
  active: boolean;
  onClick: () => void;
  icon: typeof Check;
  children: ReactNode;
  count: number;
  countClassName: string;
  "data-testid": string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className={`inline-flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium transition-colors ${
        active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
      }`}
      aria-pressed={active}
    >
      <Icon size={15} />
      {children} <span className={`tabular-nums ${countClassName}`}>({count})</span>
    </button>
  );
}

function SearchGroupCard({ group }: { group: AdminMovieSearchGroup }) {
  const [, setLocation] = useLocation();
  const handleAction = () => {
    if (group.isFound) {
      const params = new URLSearchParams({ search: group.matchedMovieTitle ?? group.query });
      setLocation(`/admin/movies?${params.toString()}`);
      return;
    }
    const params = new URLSearchParams({ newUpload: "1", title: group.query });
    setLocation(`/admin/movies?${params.toString()}`);
  };

  return (
    <div
      className="grid gap-3 rounded-xl border border-border/60 bg-card p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:items-center lg:grid-cols-[minmax(180px,1fr)_minmax(240px,1.5fr)_auto_auto]"
      data-testid={`card-search-group-${group.query}`}
    >
      <div className="min-w-0">
        <p className="truncate font-semibold" data-testid={`text-search-query-${group.query}`}>{group.query}</p>
        <time className="mt-1 block text-xs text-muted-foreground" dateTime={group.lastSearchedAt}>
          Last searched {new Date(group.lastSearchedAt).toLocaleString()}
        </time>
        {group.matchedMovieTitle && (
          <p className="mt-1 truncate text-xs text-muted-foreground" data-testid={`text-matched-movie-${group.query}`}>
            Match: <span className="font-medium text-foreground">{group.matchedMovieTitle}</span>
          </p>
        )}
      </div>

      <div className="flex min-w-0 items-start gap-2">
        <Users size={14} className="mt-1 shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {group.users.map((user, index) => (
            <span
              key={`${user.userId ?? "guest"}-${index}`}
              title={user.email ?? undefined}
              className="max-w-full truncate rounded-md border border-border/60 bg-muted/30 px-2 py-1 text-xs"
            >
              {user.name} <span className="text-muted-foreground">· {user.searchCount}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-1">
        <Badge
          variant={group.isFound ? "secondary" : "destructive"}
          data-testid={`status-search-group-${group.query}`}
        >
          {group.isFound ? "Available" : "Missing"}
        </Badge>
        <Badge variant="outline">
          {group.searchCount} search{group.searchCount === 1 ? "" : "es"}
        </Badge>
      </div>

      <div className="sm:col-span-2 lg:col-span-1 lg:justify-self-end">
        <Button size="sm" variant={group.isFound ? "outline" : "default"} onClick={handleAction} className="gap-2">
          {group.isFound ? <ArrowUpRight size={14} /> : <Upload size={14} />}
          {group.isFound ? "View movie" : "Upload movie"}
        </Button>
      </div>
    </div>
  );
}
