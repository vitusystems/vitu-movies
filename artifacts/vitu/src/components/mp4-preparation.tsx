import { useState } from "react";
import type { Mp4Preparation, Mp4RetryResult } from "@workspace/api-client-react";
import { adminJson, vjJson } from "@/lib/vj-fetch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

export function Mp4PreparationStatus({ movieId, preparation, role, onRetried }: {
  movieId: number;
  preparation: Mp4Preparation;
  role: "admin" | "vj";
  onRetried: () => void | Promise<unknown>;
}) {
  const [retrying, setRetrying] = useState(false);
  const { toast } = useToast();
  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      const result = role === "admin"
        ? await adminJson<Mp4RetryResult>(`/api/movies/${movieId}/mp4-retry`, { method: "POST" })
        : await vjJson<Mp4RetryResult>(`/api/sub-admins/me/movies/${movieId}/mp4-retry`, { method: "POST" });
      toast({ title: `${result.requeued} failed MP4 ${result.requeued === 1 ? "copy" : "copies"} queued for retry` });
      await onRetried();
    } catch (error) {
      toast({ title: "Could not retry MP4 preparation", description: error instanceof Error ? error.message : "Request failed", variant: "destructive" });
      void onRetried();
    } finally {
      setRetrying(false);
    }
  };
  const { ready, total, failed, active, videos } = preparation;
  return (
    <div className="mt-2 space-y-1 text-xs min-w-48 max-w-sm">
      <Badge variant={failed ? "destructive" : "outline"}>
        {total === 0 ? "External videos · no MP4 jobs" : `${ready}/${total} MP4 copies ready`}
      </Badge>
      {active > 0 && <div className="text-muted-foreground">{active} queued or preparing · updates automatically</div>}
      {failed > 0 && <div className="text-destructive">{failed} failed</div>}
      <details>
        <summary className="cursor-pointer text-muted-foreground">Movie / episode preparation</summary>
        <ul className="mt-2 space-y-2">
          {videos.map((video, index) => (
            <li key={index} className="border-l border-border pl-2">
              <div className="font-medium break-words">{video.label}</div>
              <div className="capitalize">{video.status} {video.status !== "external" && `· ${video.progress}%`}</div>
              <div className="text-muted-foreground">{video.stage.replace(/-/g, " ")}</div>
              {video.error && <p className="text-destructive break-words">{video.error}</p>}
            </li>
          ))}
        </ul>
      </details>
      {failed > 0 && <Button size="sm" variant="outline" disabled={retrying} onClick={() => void retry()}>
        {retrying ? "Retrying…" : "Retry failed MP4 copies"}
      </Button>}
    </div>
  );
}
