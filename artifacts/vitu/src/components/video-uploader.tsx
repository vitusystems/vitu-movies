import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { UploadCloud, X, CheckCircle2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const VIDEO_FILE_ACCEPT = "video/*,.3g2,.3gp,.asf,.avi,.f4v,.flv,.m2v,.m2ts,.m4v,.mkv,.mov,.mp4,.mpeg,.mpg,.mts,.mxf,.ogv,.rm,.rmvb,.ts,.vob,.webm,.wmv";
const MAX_IMAGE_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_CONCURRENT_VIDEO_PART_UPLOADS = 2;

interface Props {
  kind: "video" | "image";
  /** Either an admin token or VJ token will be attached automatically */
  authMode?: "admin" | "vj";
  onUploaded: (publicUrl: string, previewUrl?: string) => void;
  onUploadStateChange?: (uploading: boolean) => void;
  onProgressChange?: (progress: { filename: string; percent: number; active: boolean; status: string } | null) => void;
  accept?: string;
  label?: string;
}

export function MediaUploader({ kind, authMode = "admin", onUploaded, onUploadStateChange, onProgressChange, accept, label }: Props) {
  const [progress, setProgress] = useState<number | null>(null);
  const [filename, setFilename] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [uploadFailed, setUploadFailed] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);
  const operationRef = useRef(0);
  const xhrsRef = useRef(new Set<XMLHttpRequest>());
  const retryFileRef = useRef<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const requestHeaders = (contentType: string): Record<string, string> => {
    const h: Record<string, string> = { "Content-Type": contentType };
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

  const uploadApi = async (path: string, body: unknown) => {
    const response = await fetch(`${basePath}${path}`, {
      method: "POST",
      headers: requestHeaders("application/json"),
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result?.error || `Upload request failed (${response.status})`);
    }
    return result;
  };

  const handleFile = async (file: File) => {
    if (kind === "image" && file.size > MAX_IMAGE_UPLOAD_BYTES) {
      toast({
        title: "Image is too large",
        description: "Choose an image no larger than 20 MB.",
        variant: "destructive",
      });
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    const operation = ++operationRef.current;
    let multipartSession: { key: string; uploadId: string } | null = null;
    retryFileRef.current = file;
    if (kind === "video") onUploadStateChange?.(true);
    setFilename(file.name);
    setUploadedVideoUrl(null);
    setDone(false);
    setUploadFailed(false);
    setFinalizing(false);
    setProgress(0);
    onProgressChange?.({ filename: file.name, percent: 0, active: true, status: "Starting upload" });
    try {
      let publicUrl: string;
      let previewUrl: string | undefined;
      if (kind === "video") {
        const session = await uploadApi("/api/uploads/multipart/start", {
          filename: file.name,
          contentType: file.type || "application/octet-stream",
          size: file.size,
        });
        multipartSession = { key: session.key, uploadId: session.uploadId };
        if (operation !== operationRef.current) throw new Error("Upload cancelled");
        if (
          typeof session.key !== "string"
          || typeof session.uploadId !== "string"
          || !Number.isInteger(session.partSize)
          || session.partSize < 5 * 1024 * 1024
        ) {
          throw new Error("The server returned an invalid multipart upload session");
        }

        const partCount = Math.ceil(file.size / session.partSize);
        if (partCount < 1 || partCount > 1_200) {
          throw new Error("This video is too large to upload in parts");
        }
        const loadedByPart = new Map<number, number>();
        const updateUploadProgress = () => {
          if (operation !== operationRef.current) return;
          const loaded = [...loadedByPart.values()].reduce((sum, value) => sum + value, 0);
          const percent = Math.min(99, Math.floor((loaded / file.size) * 100));
          setProgress(percent);
          onProgressChange?.({ filename: file.name, percent, active: true, status: "Uploading" });
        };

        const uploadPart = async (partNumber: number): Promise<{ partNumber: number; etag: string }> => {
          const offset = (partNumber - 1) * session.partSize;
          const part = file.slice(offset, Math.min(file.size, offset + session.partSize));
          let lastError: unknown;

          for (let attempt = 0; attempt < 4; attempt += 1) {
            if (operation !== operationRef.current) throw new Error("Upload cancelled");
            try {
              const signed = await uploadApi("/api/uploads/multipart/part-url", {
                key: session.key,
                uploadId: session.uploadId,
                partNumber,
              });
              return await new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhrsRef.current.add(xhr);
                xhr.open("PUT", signed.uploadUrl);
                xhr.timeout = 5 * 60 * 1000;
                xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
                xhr.upload.onprogress = (event) => {
                  if (operation === operationRef.current && event.lengthComputable) {
                    loadedByPart.set(partNumber, Math.min(part.size, event.loaded));
                    updateUploadProgress();
                  }
                };
                xhr.onload = () => {
                  xhrsRef.current.delete(xhr);
                  if (xhr.status < 200 || xhr.status >= 300) {
                    reject(new Error(`Video part ${partNumber} failed (${xhr.status})`));
                    return;
                  }
                  const etag = xhr.getResponseHeader("ETag");
                  if (!etag) {
                    reject(new Error("Storage did not return the video part receipt"));
                    return;
                  }
                  loadedByPart.set(partNumber, part.size);
                  updateUploadProgress();
                  resolve({ partNumber, etag });
                };
                xhr.onerror = () => {
                  xhrsRef.current.delete(xhr);
                  reject(new Error(`Network error while uploading video part ${partNumber}`));
                };
                xhr.ontimeout = () => {
                  xhrsRef.current.delete(xhr);
                  reject(new Error(`Video part ${partNumber} timed out`));
                };
                xhr.onabort = () => {
                  xhrsRef.current.delete(xhr);
                  reject(new Error("Upload cancelled"));
                };
                xhr.send(part);
              });
            } catch (error) {
              if (operation !== operationRef.current) throw error;
              lastError = error;
              loadedByPart.set(partNumber, 0);
              updateUploadProgress();
              if (attempt < 3) {
                await new Promise((resolve) => window.setTimeout(resolve, 750 * (attempt + 1)));
              }
            }
          }
          throw lastError instanceof Error ? lastError : new Error(`Video part ${partNumber} failed`);
        };

        const uploadedParts: Array<{ partNumber: number; etag: string } | undefined> = new Array(partCount);
        let nextPartNumber = 1;
        const uploadWorker = async () => {
          while (true) {
            const partNumber = nextPartNumber++;
            if (partNumber > partCount) return;
            uploadedParts[partNumber - 1] = await uploadPart(partNumber);
          }
        };
        await Promise.all(
          Array.from({ length: Math.min(MAX_CONCURRENT_VIDEO_PART_UPLOADS, partCount) }, () => uploadWorker()),
        );
        if (operation !== operationRef.current) throw new Error("Upload cancelled");

        setFinalizing(true);
        const completed = await uploadApi("/api/uploads/multipart/complete", {
          key: session.key,
          uploadId: session.uploadId,
          expectedSize: file.size,
          parts: uploadedParts,
        });
        publicUrl = completed.publicUrl;
        multipartSession = null;
      } else {
        const imageUpload = await new Promise<{ publicUrl: string; previewUrl?: string }>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhrsRef.current.add(xhr);
          xhr.open("POST", `${basePath}/api/uploads/image`);
          xhr.timeout = 5 * 60 * 1000;
          for (const [header, value] of Object.entries(requestHeaders(file.type || "application/octet-stream"))) {
            xhr.setRequestHeader(header, value);
          }
          xhr.upload.onprogress = (event) => {
            if (operation === operationRef.current && event.lengthComputable) {
              const percent = Math.min(99, Math.floor((event.loaded / event.total) * 100));
              setProgress(percent);
              onProgressChange?.({ filename: file.name, percent, active: true, status: "Uploading" });
            }
          };
          xhr.onload = () => {
            xhrsRef.current.delete(xhr);
            let response: { publicUrl?: unknown; previewUrl?: unknown; error?: unknown } = {};
            try {
              response = JSON.parse(xhr.responseText);
            } catch {
              // The status code below still gives the user a useful failure message.
            }
            if (xhr.status >= 200 && xhr.status < 300 && typeof response.publicUrl === "string") {
              resolve({
                publicUrl: response.publicUrl,
                previewUrl: typeof response.previewUrl === "string" ? response.previewUrl : undefined,
              });
            } else {
              reject(new Error(
                typeof response.error === "string" ? response.error : `Image upload failed (${xhr.status})`,
              ));
            }
          };
          xhr.onerror = () => {
            xhrsRef.current.delete(xhr);
            reject(new Error("Network error while uploading image"));
          };
          xhr.ontimeout = () => {
            xhrsRef.current.delete(xhr);
            reject(new Error("Image upload timed out"));
          };
          xhr.onabort = () => {
            xhrsRef.current.delete(xhr);
            reject(new Error("Upload cancelled"));
          };
          xhr.send(file);
        });
        publicUrl = imageUpload.publicUrl;
        previewUrl = imageUpload.previewUrl;
      }

      if (operation !== operationRef.current) throw new Error("Upload cancelled");
      setProgress(100);
      setFinalizing(false);
      setDone(true);
      setUploadFailed(false);
      setStatusMessage(null);
      onUploaded(publicUrl, previewUrl);
      if (kind === "video") setUploadedVideoUrl(publicUrl);
      onProgressChange?.({ filename: file.name, percent: 100, active: false, status: "Upload complete" });
      if (kind === "video") onUploadStateChange?.(false);
      toast({
        title: `${kind === "video" ? "Video" : "Image"} uploaded`,
        description: kind === "video"
          ? `${file.name} uploaded.`
          : file.name,
      });
    } catch (err: any) {
      if (multipartSession) {
        await uploadApi("/api/uploads/multipart/abort", multipartSession).catch(() => {});
      }
      if (operation === operationRef.current) {
        const failureMessage = err?.message ?? "The transfer stopped. Retry to upload the file again.";
        toast({ title: "Upload failed", description: failureMessage, variant: "destructive" });
        setUploadFailed(true);
        setFinalizing(false);
        setDone(false);
        setStatusMessage(failureMessage);
        onProgressChange?.({ filename: file.name, percent: progress ?? 0, active: false, status: "Upload failed" });
        if (kind === "video") {
          onUploadStateChange?.(false);
        }
      }
    }
  };

  const reset = () => {
    if (finalizing) return;
    operationRef.current += 1;
    const activeXhrs = [...xhrsRef.current];
    xhrsRef.current.clear();
    activeXhrs.forEach((xhr) => xhr.abort());
    if (kind === "video") onUploadStateChange?.(false);
    setProgress(null);
    setFilename(null);
    setUploadedVideoUrl(null);
    setDone(false);
    setUploadFailed(false);
    setFinalizing(false);
    retryFileRef.current = null;
    setStatusMessage(null);
    onProgressChange?.(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        data-testid={`input-${kind}-upload`}
        accept={accept ?? (kind === "video" ? VIDEO_FILE_ACCEPT : "image/*")}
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
            <button type="button" data-testid="button-reset-upload" aria-label={done ? "Dismiss upload status" : uploadFailed ? "Remove failed upload" : "Cancel upload"} onClick={reset} disabled={finalizing} className="text-muted-foreground hover:text-destructive disabled:opacity-50">
              <X size={14} />
            </button>
          </div>
          <Progress value={progress} className="h-2" />
          <p data-testid="status-upload-progress" className="text-xs text-muted-foreground tabular-nums">
             {done
                ? "Uploaded"
                : uploadFailed
                  ? `Upload failed at ${progress}%`
                  : finalizing
                    ? "Finishing upload…"
                    : `${progress}%`}
          </p>
           {uploadFailed && (
             <div className="space-y-2" role="alert" data-testid="upload-failed">
               <p className="text-xs text-destructive">{statusMessage ?? "The transfer stopped. Retry to upload the file again."}</p>
               <Button
                 type="button"
                 variant="outline"
                 className="w-full"
                 data-testid="button-retry-upload"
                 onClick={() => {
                   const file = retryFileRef.current;
                   if (file) void handleFile(file);
                 }}
               >
                 Retry upload
               </Button>
             </div>
           )}
        </div>
      )}
    </div>
  );
}
