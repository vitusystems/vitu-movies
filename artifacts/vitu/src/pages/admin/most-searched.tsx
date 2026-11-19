import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { AdminMovieSearchGroup, AdminMovieSearchGroups } from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { adminJson } from "@/lib/vj-fetch";
import { Check, Film, RefreshCw, Search, Users, X } from "lucide-react";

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

  const groups = status === "missing" ? data?.missing ?? [] : data?.found ?? [];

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
          <SummaryCard title="Missing titles" count={data?.missing.length ?? 0} icon={Search} />
          <SummaryCard title="Found in library" count={data?.found.length ?? 0} icon={Film} />
        </div>

        <div className="flex gap-2 border-b border-border">
          <StatusTab active={status === "missing"} onClick={() => setStatus("missing")} icon={X} data-testid="tab-missing-searches">
            Missing searches ({data?.missing.length ?? 0})
          </StatusTab>
          <StatusTab active={status === "found"} onClick={() => setStatus("found")} icon={Check} data-testid="tab-available-searches">
            Found searches ({data?.found.length ?? 0})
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

function SummaryCard({ title, count, icon: Icon }: { title: string; count: number; icon: typeof Search }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className="rounded-lg bg-primary/10 p-2 text-primary"><Icon size={18} /></div>
        <div>
          <p className="text-sm text-muted-foreground">{title}</p>
          <p className="text-2xl font-bold tabular-nums">{count}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function StatusTab({ active, onClick, icon: Icon, children, "data-testid": testId }: {
  active: boolean;
  onClick: () => void;
  icon: typeof Check;
  children: ReactNode;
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
      {children}
    </button>
  );
}

function SearchGroupCard({ group }: { group: AdminMovieSearchGroup }) {
  return (
    <Card className="border-border/60" data-testid={`card-search-group-${group.query}`}>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-3">
        <div className="min-w-0">
          <CardTitle className="break-words text-lg" data-testid={`text-search-query-${group.query}`}>{group.query}</CardTitle>
          <time className="mt-1 block text-xs text-muted-foreground" dateTime={group.lastSearchedAt}>
            Last searched {new Date(group.lastSearchedAt).toLocaleString()}
          </time>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <Badge
            variant={group.isFound ? "secondary" : "destructive"}
            data-testid={`status-search-group-${group.query}`}
          >
            {group.isFound ? "Available now" : "Still missing"}
          </Badge>
          <Badge variant="outline">
            {group.searchCount} search{group.searchCount === 1 ? "" : "es"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 pt-0">
        {group.matchedMovieTitle && (
          <p className="text-sm text-muted-foreground" data-testid={`text-matched-movie-${group.query}`}>
            Available movie: <span className="font-medium text-foreground">{group.matchedMovieTitle}</span>
          </p>
        )}
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <Users size={14} /> Searchers
        </div>
        <div className="flex flex-wrap gap-2">
          {group.users.map((user, index) => (
            <div key={`${user.userId ?? "guest"}-${index}`} className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2">
              <p className="text-sm font-medium">{user.name}</p>
              {user.email && <p className="max-w-64 truncate text-xs text-muted-foreground">{user.email}</p>}
              <p className="mt-1 text-xs text-muted-foreground">
                {user.searchCount} search{user.searchCount === 1 ? "" : "es"}
              </p>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
