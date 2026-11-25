import { getListAdminHelpRequestsQueryKey, useListAdminHelpRequests } from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LifeBuoy, Mail, RefreshCw } from "lucide-react";

export default function AdminHelpRequests() {
  const { data: requests, isLoading, isError, error, refetch, isFetching } = useListAdminHelpRequests({
    query: {
      queryKey: getListAdminHelpRequestsQueryKey(),
      staleTime: 30_000,
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
    },
  });

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Help Requests</h1>
            <p className="mt-1 text-sm text-muted-foreground">Messages sent by signed-in viewers.</p>
          </div>
          <Button variant="outline" onClick={() => void refetch()} disabled={isFetching} className="gap-2 self-start">
            <RefreshCw size={15} className={isFetching ? "animate-spin" : ""} />
            Refresh
          </Button>
        </div>

        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <LifeBuoy size={16} />
          <span>{requests?.length ?? 0} recent request{requests?.length === 1 ? "" : "s"}</span>
          {requests && requests.length === 500 && <Badge variant="outline">Showing latest 500</Badge>}
        </div>

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((item) => <Skeleton key={item} className="h-36 rounded-xl" />)}
          </div>
        ) : isError ? (
          <Card>
            <CardContent className="space-y-3 py-8 text-center">
              <p className="text-sm text-destructive">
                {error instanceof Error ? error.message : "Could not load help requests."}
              </p>
              <Button variant="outline" onClick={() => void refetch()}>Try again</Button>
            </CardContent>
          </Card>
        ) : !requests?.length ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">No help requests yet</CardTitle>
            </CardHeader>
            <CardContent className="pt-0 text-sm text-muted-foreground">
              New messages submitted from the Help page will appear here.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {requests.map((request) => (
              <Card key={request.id} className="border-border/60">
                <CardHeader className="space-y-3 pb-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <CardTitle className="break-words text-lg">{request.subject}</CardTitle>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">{request.requesterName}</span>
                        {request.requesterEmail && (
                          <a className="inline-flex items-center gap-1.5 hover:text-primary" href={`mailto:${request.requesterEmail}`}>
                            <Mail size={13} /> {request.requesterEmail}
                          </a>
                        )}
                      </div>
                    </div>
                    <time className="shrink-0 text-xs text-muted-foreground" dateTime={request.createdAt}>
                      {new Date(request.createdAt).toLocaleString()}
                    </time>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="whitespace-pre-wrap break-words text-sm leading-6">{request.message}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
