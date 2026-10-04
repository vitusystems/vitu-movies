import { useEffect, useState } from "react";
import { VjLayout } from "@/components/vj-layout";
import { vjJson } from "@/lib/vj-fetch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Loader2, RotateCw, Trash2 } from "lucide-react";
import { Link } from "wouter";

interface Row {
  id: number;
  title: string;
  imageUrl: string;
  isSeries: boolean;
  genre: string;
  year: number;
  viewCount: number;
  watchHours: number;
  createdAt: string;
  isPublished: boolean;
  streamingProgress: number;
  streamingStatus: "processing" | "failed" | "ready";
}

interface FailedTranscodeJob {
  sourceId: string;
  sourceKey: string | null;
  status: "failed";
  progress: number;
  stage: string;
  error: string | null;
  updatedAt: string;
}

export default function VjMovies() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [transcodeActionSource, setTranscodeActionSource] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const {
    data: failedJobs = [],
    isLoading: failedJobsLoading,
    isError: failedJobsError,
  } = useQuery({
    queryKey: ["vj-failed-transcodes"],
    queryFn: () => vjJson<FailedTranscodeJob[]>("/api/sub-admins/me/transcodes/failed"),
    refetchInterval: 4000,
  });

  useEffect(() => {
    let mounted = true;
    const loadMovies = async () => {
      try {
        const data = await vjJson<Row[]>("/api/sub-admins/me/movies");
        if (mounted) setRows(data);
      } catch {
        // Keep the last successful list visible if a background refresh fails.
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void loadMovies();
    const interval = window.setInterval(() => void loadMovies(), 3000);
    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, []);

  const handleFailedTranscodeAction = async (sourceId: string, action: "retry" | "delete") => {
    if (action === "delete" && !confirm("Remove this failed processing job? The uploaded source video will remain in storage.")) {
      return;
    }
    setTranscodeActionSource(sourceId);
    try {
      await vjJson(
        `/api/sub-admins/me/transcodes/${encodeURIComponent(sourceId)}${action === "retry" ? "/retry" : ""}`,
        { method: action === "retry" ? "POST" : "DELETE" },
      );
      toast({
        title: action === "retry" ? "Video processing restarted" : "Failed job removed",
        description: action === "delete" ? "The uploaded source video was kept." : undefined,
      });
      await queryClient.invalidateQueries({ queryKey: ["vj-failed-transcodes"] });
    } catch (error) {
      toast({
        title: action === "retry" ? "Could not retry video processing" : "Could not remove failed job",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setTranscodeActionSource(null);
    }
  };

  return (
    <VjLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">My Movies</h1>
          <p className="text-sm text-muted-foreground mt-1">Unique device views and qualified watch hours by title. Earnings use the pooled total across your paid titles.</p>
        </div>
        <section className="space-y-3 rounded-xl border border-border/50 bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Failed video processing</h2>
              <p className="text-sm text-muted-foreground">Retry or remove a failed job. Removing it keeps the uploaded source video.</p>
            </div>
            <Badge variant="outline">{failedJobs.length} failed</Badge>
          </div>
          {failedJobsError ? (
            <p className="text-sm text-destructive">Could not load failed video jobs.</p>
          ) : failedJobsLoading ? (
            <p className="text-sm text-muted-foreground">Loading failed jobs...</p>
          ) : failedJobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No failed video jobs.</p>
          ) : (
            <div className="space-y-3">
              {failedJobs.map((job) => {
                const filename = job.sourceKey?.split("/").pop()?.replace(/^\d+-[a-f0-9]+-/i, "")
                  || `Video ${job.sourceId.slice(0, 8)}`;
                return (
                  <div key={job.sourceId} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium">{filename}</span>
                        <Badge variant="destructive">Failed</Badge>
                      </div>
                      <div className="flex items-center gap-2">
                        <Progress value={job.progress} className="h-2 flex-1" />
                        <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{job.progress}%</span>
                      </div>
                      <p className="text-xs text-destructive">{job.error || "Video processing failed."}</p>
                    </div>
                    <div className="flex items-center gap-2 sm:justify-end">
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        disabled={transcodeActionSource !== null || !job.sourceKey}
                        onClick={() => void handleFailedTranscodeAction(job.sourceId, "retry")}
                      >
                        {transcodeActionSource === job.sourceId
                          ? <Loader2 size={14} className="animate-spin" />
                          : <RotateCw size={14} />}
                        Retry
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="gap-1.5 text-destructive hover:text-destructive"
                        disabled={transcodeActionSource !== null}
                        onClick={() => void handleFailedTranscodeAction(job.sourceId, "delete")}
                      >
                        <Trash2 size={14} />
                        Delete
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Movie</TableHead>
                <TableHead>Genre</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Views</TableHead>
                <TableHead className="text-right">Watch hours</TableHead>
                <TableHead>Uploaded</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Loading...</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">No movies uploaded yet</TableCell></TableRow>
              ) : rows.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>
                    {m.isPublished ? (
                      <Link href={`/movie/${m.id}`} className="flex items-center gap-3 hover:text-primary">
                        <img src={m.imageUrl} alt={m.title} className="w-10 h-14 object-cover rounded bg-muted" />
                        <div>
                          <div className="font-medium flex items-center gap-2">
                            {m.title}
                            {m.isSeries && <Badge variant="outline" className="text-purple-400 border-purple-400/30">Series</Badge>}
                          </div>
                          <div className="text-xs text-muted-foreground">{m.year}</div>
                        </div>
                      </Link>
                    ) : (
                      <div className="flex items-center gap-3">
                      <img src={m.imageUrl} alt={m.title} className="w-10 h-14 object-cover rounded bg-muted" />
                      <div>
                        <div className="font-medium flex items-center gap-2">
                          {m.title}
                          {m.isSeries && <Badge variant="outline" className="text-purple-400 border-purple-400/30">Series</Badge>}
                        </div>
                        <div className="text-xs text-muted-foreground">{m.year}</div>
                      </div>
                      </div>
                    )}
                  </TableCell>
                  <TableCell>{m.genre}</TableCell>
                  <TableCell>
                    {m.isPublished ? (
                      <Badge variant="outline">Published</Badge>
                    ) : (
                      <div className="min-w-36 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant={m.streamingStatus === "failed" ? "destructive" : "secondary"}>
                            {m.streamingStatus === "failed" ? "Streaming failed" : "Processing streaming chunks"}
                          </Badge>
                          <span className="text-xs tabular-nums text-muted-foreground">{m.streamingProgress}%</span>
                        </div>
                        <Progress value={m.streamingProgress} className="h-1.5" />
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums"><span className="inline-flex items-center gap-1.5"><Eye size={14} className="text-muted-foreground" />{m.viewCount.toLocaleString()}</span></TableCell>
                  <TableCell className="text-right tabular-nums">{m.watchHours.toLocaleString(undefined, { maximumFractionDigits: 2 })}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{new Date(m.createdAt).toLocaleDateString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </VjLayout>
  );
}
