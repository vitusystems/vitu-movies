import { Download, Loader2, RefreshCw } from "lucide-react";

import { getGetMyDownloadHistoryQueryKey, useGetMyDownloadHistory } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function DownloadHistoryCard({ enabled }: { enabled: boolean }) {
  const history = useGetMyDownloadHistory({
    query: {
      queryKey: getGetMyDownloadHistoryQueryKey(),
      enabled,
      staleTime: 0,
      refetchOnWindowFocus: true,
    },
  });
  const items = history.data?.items ?? [];

  return (
    <Card className="border-border/50 bg-card">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Download size={18} className="text-primary" />
            Download history
          </CardTitle>
          <CardDescription className="mt-1">
            Recent movie download requests on your account.
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Refresh download history"
          disabled={history.isFetching}
          onClick={() => void history.refetch()}
        >
          {history.isFetching
            ? <Loader2 size={16} className="animate-spin" />
            : <RefreshCw size={16} />}
        </Button>
      </CardHeader>
      <CardContent>
        {history.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground" role="status">
            <Loader2 size={16} className="animate-spin" />
            Loading download history…
          </div>
        ) : history.isError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
            <p className="font-medium">Download history couldn’t be loaded.</p>
            <Button
              type="button"
              variant="link"
              className="h-auto px-0 pt-2"
              onClick={() => void history.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-6 text-center">
            <Download size={22} className="mx-auto text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">No download history yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Movies you request to download will appear here.
            </p>
          </div>
        ) : (
          <>
            <ul className="max-h-[28rem] divide-y divide-border/70 overflow-y-auto pr-2">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  {item.posterUrl ? (
                    <img
                      src={item.posterUrl}
                      alt=""
                      loading="lazy"
                      className="h-14 w-10 shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <Download size={16} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(item.downloadedAt).toLocaleString("en-UG", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </p>
                  </div>
                  {!item.movieAvailable && (
                    <span className="shrink-0 text-xs text-muted-foreground">Unavailable</span>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-muted-foreground">
              Showing the 100 most recent download requests.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}