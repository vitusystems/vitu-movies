import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { UploadCloud, X, CheckCircle2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

interface Props {
  kind: "video" | "image";
  /** Either an admin token or VJ token will be attached automatically */
  authMode?: "admin" | "vj";
  onUploaded: (publicUrl: string) => void;
  onProcessingChange?: (status: "processing" | "ready" | "failed") => void;
  onUploadStateChange?: (uploading: boolean) => void;
  accept?: string;
  label?: string;
}

export function MediaUploader({ kind, authMode = "admin", onUploaded, onProcessingChange, onUploadStateChange, accept, label }: Props) {
  const [progress, setProgress] = useState<number | null>(null);
  const [filename, setFilename] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processingFailed, setProcessingFailed] = useState(false);
  const [transcodeProgress, setTranscodeProgress] = useState(0);
  const [transcodeStage, setTranscodeStage] = useState("starting");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const operationRef = useRef(0);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const presignHeaders = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    try {
      if (authMode === "admin") {
        const t = localStorage.getItem("vitu_admin_token");
        if (t) h["x-admin-token"] = t;
      } else {
        const t = localStorage.getItem("vitu_vj_token");
        if (t) h["x-vj-token"] = t;
      }
    } catch {}
    return h;
  };

  const monitorTranscode = async (key: string, operation: number) => {
    let serverReportedFailure = false;
    try {
      const transcodeRes = await fetch(`${basePath}/api/uploads/transcode`, {
        method: "POST",
        headers: presignHeaders(),
        body: JSON.stringify({ key }),
        keepalive: true,
      });
      const transcode = await transcodeRes.json().catch(() => ({}));
      if (!transcodeRes.ok || !transcode.sourceId) {
        throw new Error(transcode.error || "Failed to start video processing");
      }

      const deadline = Date.now() + 12 * 60 * 60 * 1000;
      let sourceId = transcode.sourceId as string;
      let status = transcode.status;
      const updateProgress = (job: any) => {
        if (operation !== operationRef.current) return;
        setTranscodeProgress(Math.max(0, Math.min(100, Number(job.progress) || 0)));
        setTranscodeStage(typeof job.stage === "string" ? job.stage : "starting");
      };
      updateProgress(transcode);
      setStatusMessage(null);
      let pollDelay = 2500;
      while (status !== "ready" && Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, pollDelay));
        try {
          const statusRes = await fetch(
            `${basePath}/api/uploads/transcode/${encodeURIComponent(sourceId)}`,
            { headers: presignHeaders(), cache: "no-store" },
          );
          if (statusRes.status === 304) continue;
          const statusBody = await statusRes.json().catch(() => ({}));
          if (statusRes.status === 404) {
            const retryRes = await fetch(`${basePath}/api/uploads/transcode`, {
              method: "POST",
              headers: presignHeaders(),
              body: JSON.stringify({ key }),
              keepalive: true,
            });
            const retryBody = await retryRes.json().catch(() => ({}));
            if (!retryRes.ok || !retryBody.sourceId) {
              throw new Error(retryBody.error || "Failed to resume video processing");
            }
            sourceId = retryBody.sourceId;
            status = retryBody.status;
            updateProgress(retryBody);
            setStatusMessage(null);
            continue;
          }
          if (!statusRes.ok) {
            throw new Error(statusBody.error || "Video processing status is temporarily unavailable");
          }
          status = statusBody.status;
          updateProgress(statusBody);
          setStatusMessage(null);
          pollDelay = 2500;
          if (status === "failed") {
            serverReportedFailure = true;
            throw new Error(statusBody.error || "Video processing failed");
          }
        } catch (error) {
          if (serverReportedFailure) throw error;
          if (operation === operationRef.current) {
            setStatusMessage("Connection interrupted; checking streaming status again…");
          }
          pollDelay = Math.min(30_000, pollDelay * 2);
        }
      }
      if (status !== "ready") {
        if (operation === operationRef.current) {
          setProcessing(false);
          setStatusMessage("Status check timed out. The source is saved; check the movie list for current progress.");
        }
        return;
      }
      if (operation === operationRef.current) {
        setTranscodeProgress(100);
        setTranscodeStage("ready");
        setProcessing(false);
        setProcessingFailed(false);
        setStatusMessage(null);
        onProcessingChange?.("ready");
      }
    } catch {
      if (operation === operationRef.current) {
        setProcessing(false);
        if (serverReportedFailure) {
          setProcessingFailed(true);
          setStatusMessage("Streaming preparation failed. The original video is saved.");
          onProcessingChange?.("failed");
          toast({
            title: "Video uploaded; streaming chunks need attention",
            description: "The original file is saved. Submit the movie to see its failed-processing controls.",
            variant: "destructive",
          });
        } else {
          setProcessingFailed(false);
          setStatusMessage("Could not start or verify streaming status. The source is saved; submit the movie and check its progress in the movie list.");
          toast({
            title: "Video uploaded; status could not be verified",
            description: "The source file is saved. Check the movie list for streaming progress.",
          });
        }
      }
    }
  };

  const handleFile = async (file: File) => {
    const operation = ++operationRef.current;
    if (kind === "video") onProcessingChange?.("processing");
    if (kind === "video") onUploadStateChange?.(true);
    setFilename(file.name);
    setDone(false);
    setProcessing(false);
    setProcessingFailed(false);
    setTranscodeProgress(0);
    setTranscodeStage("starting");
    setStatusMessage(null);
    setProgress(0);
    try {
      const presignRes = await fetch(`${basePath}/api/uploads/presign`, {
        method: "POST",
        headers: presignHeaders(),
        body: JSON.stringify({ filename: file.name, contentType: file.type || "application/octet-stream", kind }),
      });
      if (!presignRes.ok) {
        const err = await presignRes.json().catch(() => ({}));
        throw new Error(err.error || "Failed to get upload URL");
      }
      const { uploadUrl, publicUrl, key } = await presignRes.json();
      if (operation !== operationRef.current) return;

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhrRef.current = xhr;
        xhr.open("PUT", uploadUrl);
        xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
        xhr.upload.onprogress = (e) => {
          if (operation === operationRef.current && e.lengthComputable) {
            setProgress(Math.round((e.loaded / e.total) * 100));
          }
        };
        xhr.onload = () => {
          if (xhrRef.current === xhr) xhrRef.current = null;
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`Upload failed (${xhr.status})`));
        };
        xhr.onerror = () => {
          if (xhrRef.current === xhr) xhrRef.current = null;
          reject(new Error("Network error during upload"));
        };
        xhr.onabort = () => {
          if (xhrRef.current === xhr) xhrRef.current = null;
          reject(new Error("Upload cancelled"));
        };
        xhr.send(file);
      });

      if (operation !== operationRef.current) return;
      setProgress(100);
      setDone(true);
      onUploaded(publicUrl);
      if (kind === "video") {
        onUploadStateChange?.(false);
        setProcessing(true);
        onProcessingChange?.("processing");
        void monitorTranscode(key, operation);
      }
      toast({
        title: `${kind === "video" ? "Video" : "Image"} uploaded`,
        description: kind === "video"
          ? `${file.name} is uploaded. Streaming chunks are preparing; you can submit the movie now.`
          : file.name,
      });
    } catch (err: any) {
      if (operation === operationRef.current) {
        toast({ title: "Upload failed", description: err?.message ?? String(err), variant: "destructive" });
        setProgress(null);
        setDone(false);
        setProcessing(false);
        setProcessingFailed(false);
        setTranscodeProgress(0);
        setTranscodeStage("starting");
        setStatusMessage(null);
        if (kind === "video") {
          onUploadStateChange?.(false);
          onProcessingChange?.("ready");
        }
      }
    }
  };

  const reset = () => {
    if (kind === "video" && processing) return;
    const activeXhr = xhrRef.current;
    operationRef.current += 1;
    xhrRef.current = null;
    if (activeXhr) activeXhr.abort();
    if (kind === "video") onUploadStateChange?.(false);
    setProgress(null);
    setFilename(null);
    setDone(false);
    setProcessing(false);
    setProcessingFailed(false);
    setTranscodeProgress(0);
    setTranscodeStage("starting");
    setStatusMessage(null);
    if (kind === "video") onProcessingChange?.("ready");
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        data-testid={`input-${kind}-upload`}
        accept={accept ?? (kind === "video" ? "video/*" : "image/*")}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
      />
      {progress === null ? (
        <Button type="button" data-testid={`button-choose-${kind}-upload`} variant="outline" className="gap-2 w-full" onClick={() => inputRef.current?.click()}>
          <UploadCloud size={16} /> {label ?? `Upload ${kind === "video" ? "Video" : "Image"} to Wasabi`}
        </Button>
      ) : (
        <div className="space-y-2 border border-border/50 rounded-lg p-3 bg-muted/20">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate flex items-center gap-2">
              {done ? <CheckCircle2 size={14} className="text-primary" /> : <UploadCloud size={14} />}
              <span className="truncate">{filename}</span>
            </span>
            <button type="button" data-testid="button-reset-upload" aria-label={done ? "Dismiss upload status" : "Cancel upload"} onClick={reset} disabled={processing} className="text-muted-foreground hover:text-destructive disabled:opacity-50">
              <X size={14} />
            </button>
          </div>
          <Progress value={progress} className="h-2" />
          <p data-testid="status-upload-progress" className="text-xs text-muted-foreground tabular-nums">
             {done
               ? kind === "video"
                 ? processing
                   ? "Uploaded · streaming chunks are preparing in the background…"
                   : processingFailed
                     ? "Uploaded · original video is saved"
                     : "Uploaded · streaming-ready"
                 : "Uploaded"
               : `${progress}%`}
          </p>
           {kind === "video" && done && (
             <div className="space-y-1.5 pt-1">
               <div className="flex items-center justify-between gap-2 text-xs">
                 <span className={processingFailed ? "text-destructive" : "text-muted-foreground"}>
                   {processingFailed
                     ? "Streaming preparation failed"
                     : processing
                       ? `Streaming · ${transcodeStage.replaceAll("-", " ")}`
                        : statusMessage
                          ? "Streaming status unavailable"
                          : "Streaming ready"}
                 </span>
                 <span className="tabular-nums text-muted-foreground">{transcodeProgress}%</span>
               </div>
               <Progress value={transcodeProgress} className="h-2" />
                {statusMessage && (
                  <p className={`text-xs ${processingFailed ? "text-destructive" : "text-muted-foreground"}`}>
                    {statusMessage}
                  </p>
                )}
             </div>
           )}
        </div>
      )}
    </div>
  );
}
