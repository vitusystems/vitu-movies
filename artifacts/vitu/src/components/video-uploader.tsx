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
  accept?: string;
  label?: string;
}

export function MediaUploader({ kind, authMode = "admin", onUploaded, accept, label }: Props) {
  const [progress, setProgress] = useState<number | null>(null);
  const [filename, setFilename] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [processing, setProcessing] = useState(false);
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

  const handleFile = async (file: File) => {
    setFilename(file.name);
    setDone(false);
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

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", uploadUrl);
        xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`Upload failed (${xhr.status})`));
        };
        xhr.onerror = () => reject(new Error("Network error during upload"));
        xhr.send(file);
      });

      setProgress(100);
      if (kind === "video") {
        setProcessing(true);
        const headers = presignHeaders();
        const transcodeRes = await fetch(`${basePath}/api/uploads/transcode`, {
          method: "POST",
          headers,
          body: JSON.stringify({ key }),
        });
        const transcode = await transcodeRes.json().catch(() => ({}));
        if (!transcodeRes.ok || !transcode.sourceId) {
          throw new Error(transcode.error || "Failed to start video processing");
        }
        const deadline = Date.now() + 12 * 60 * 60 * 1000;
        let sourceId = transcode.sourceId as string;
        let status = transcode.status;
        let pollDelay = 2000;
        while (status !== "ready" && Date.now() < deadline) {
          await new Promise((resolve) => window.setTimeout(resolve, pollDelay));
          pollDelay = Math.min(10_000, pollDelay + 1000);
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
            });
            const retryBody = await retryRes.json().catch(() => ({}));
            if (!retryRes.ok || !retryBody.sourceId) {
              throw new Error(retryBody.error || "Failed to resume video processing");
            }
            sourceId = retryBody.sourceId;
            status = retryBody.status;
            continue;
          }
          if (!statusRes.ok) throw new Error(statusBody.error || "Video processing status failed");
          status = statusBody.status;
          if (status === "failed") throw new Error(statusBody.error || "Video processing failed");
        }
        if (status !== "ready") throw new Error("Video processing timed out. Please try again.");
      }
      setProcessing(false);
      setDone(true);
      onUploaded(publicUrl);
      toast({ title: `${kind === "video" ? "Video" : "Image"} uploaded`, description: file.name });
    } catch (err: any) {
      toast({ title: "Upload failed", description: err?.message ?? String(err), variant: "destructive" });
      setProgress(null);
      setDone(false);
      setProcessing(false);
    }
  };

  const reset = () => {
    setProgress(null);
    setFilename(null);
    setDone(false);
    setProcessing(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept={accept ?? (kind === "video" ? "video/*" : "image/*")}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
      />
      {progress === null ? (
        <Button type="button" variant="outline" className="gap-2 w-full" onClick={() => inputRef.current?.click()}>
          <UploadCloud size={16} /> {label ?? `Upload ${kind === "video" ? "Video" : "Image"} to Wasabi`}
        </Button>
      ) : (
        <div className="space-y-2 border border-border/50 rounded-lg p-3 bg-muted/20">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate flex items-center gap-2">
              {done ? <CheckCircle2 size={14} className="text-primary" /> : <UploadCloud size={14} />}
              <span className="truncate">{filename}</span>
            </span>
            <button type="button" onClick={reset} className="text-muted-foreground hover:text-destructive">
              <X size={14} />
            </button>
          </div>
          <Progress value={progress} className="h-2" />
          <p className="text-xs text-muted-foreground tabular-nums">
             {done ? "Uploaded" : processing ? "Processing video into streaming segments…" : `${progress}%`}
          </p>
        </div>
      )}
    </div>
  );
}
