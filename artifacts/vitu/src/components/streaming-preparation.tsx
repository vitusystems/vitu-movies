import { useQuery } from "@tanstack/react-query";
import type { StreamingPreparation as Preparation } from "@workspace/api-client-react";
import { useState } from "react";
import { adminJson, vjJson } from "@/lib/vj-fetch";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";

export function StreamingPreparation({ videoUrl, authMode = "admin" }: {
  videoUrl: string; authMode?: "admin" | "vj";
}) {
  let key = "";
  try {
    const url = new URL(videoUrl);
    const path = decodeURIComponent(url.pathname);
    if (url.hostname.endsWith(".wasabisys.com")) key = path.split("/").slice(2).join("/");
  } catch {}
  const request = authMode === "admin" ? adminJson : vjJson;
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");
  const query = useQuery({
    queryKey: ["streaming-preparation", authMode, key],
    enabled: Boolean(key),
    queryFn: async () => {
      try {
        return await request<Preparation>(`/api/uploads/streaming?key=${encodeURIComponent(key)}`);
      } catch (error) {
        if (error instanceof Error && error.message === "Streaming preparation not found") return null;
        throw error;
      }
    },
    refetchInterval: (query) => query.state.data?.status === "ready" || query.state.data === null ? false : 3000,
    refetchOnMount: "always",
  });
  if (!key || query.data === null) return null;
  const data = query.data;
  const label = data?.status === "ready" ? "Streaming ready — 100%"
    : data?.status === "failed" ? "Streaming preparation failed"
    : data?.status === "pending" ? (data.stage === "recovering" ? "Resuming interrupted processing" : "Queued for streaming preparation")
    : data?.stage === "downloading-source" ? "Downloading video for preparation"
    : data?.stage === "uploading-chunks" ? "Saving video chunks"
    : data?.stage === "verifying-streaming" ? "Verifying playable video"
    : data?.stage === "checking-streaming" ? "Checking uploaded video"
    : "Creating streaming chunks";
  const retry = async () => {
    setRetrying(true); setRetryError("");
    try {
      await request("/api/uploads/streaming/retry", { method: "POST", body: JSON.stringify({ key }) });
      await query.refetch();
    } catch (error) { setRetryError(error instanceof Error ? error.message : "Retry failed"); }
    finally { setRetrying(false); }
  };
  return (
    <div className="space-y-1 text-xs min-w-40" data-testid="streaming-preparation" aria-live="polite">
      <p>{data ? label : "Checking streaming progress…"}{data && data.status !== "ready" && data.status !== "failed" ? ` • ${data.progress}%` : ""}</p>
      {data && <Progress value={data.progress} className="h-1.5" />}
      {data?.status === "failed" && (
        <div role="alert">
          <p className="text-destructive">{data.error || "Preparation failed. The movie has not been published."}</p>
          <Button type="button" size="sm" variant="outline" disabled={retrying} onClick={retry}>
            {retrying ? "Retrying…" : "Retry streaming preparation"}
          </Button>
        </div>
      )}
      {(query.error || retryError) && <p className="text-destructive" role="alert">
        {retryError || "Cannot refresh progress. Retrying automatically."}
      </p>}
    </div>
  );
}
