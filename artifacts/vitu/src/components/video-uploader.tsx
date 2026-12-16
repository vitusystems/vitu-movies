import { useEffect, useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { UploadCloud, X, CheckCircle2, Pause, Play } from "lucide-react";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { useToast } from "@/hooks/use-toast";
import {
  createVideoUploadRecovery,
  deleteVideoUploadRecovery,
  getVideoUploadRecovery,
  updateVideoUploadRecovery,
  type UploadedPartReceipt,
  type VideoUploadRecovery,
} from "@/lib/video-upload-recovery";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const VIDEO_FILE_ACCEPT = "video/*,.3g2,.3gp,.asf,.avi,.f4v,.flv,.m2v,.m2ts,.m4v,.mkv,.mov,.mp4,.mpeg,.mpg,.mts,.mxf,.ogv,.rm,.rmvb,.ts,.vob,.webm,.wmv";
const MAX_IMAGE_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_CONCURRENT_VIDEO_PART_UPLOADS = 2;

export interface UploadProgressInfo {
  filename: string;
  percent: number;
  active: boolean;
  status: string;
  totalBytes?: number;
  remainingBytes?: number;
  paused?: boolean;
}

class UploadPausedError extends Error {}
class UploadNetworkError extends Error {}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

async function hashFileSha256(file: File, isCancelled: () => boolean): Promise<string> {
  const reader = file.stream().getReader();
  const hash = sha256.create();
  let bytesSinceYield = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (isCancelled()) throw new Error("Upload cancelled");
      hash.update(value);
      bytesSinceYield += value.byteLength;
      if (bytesSinceYield >= 16 * 1024 * 1024) {
        bytesSinceYield = 0;
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
    }
    return bytesToHex(hash.digest());
  } finally {
    await reader.cancel().catch(() => {});
  }
}

interface Props {
  kind: "video" | "image";
  /** Either an admin token or VJ token will be attached automatically */
  authMode?: "admin" | "vj";
  onUploaded: (publicUrl: string, previewUrl?: string) => void;
  onUploadStateChange?: (uploading: boolean) => void;
  onProgressChange?: (progress: UploadProgressInfo | null) => void;
  accept?: string;
  label?: string;
  recoveryId?: string;
  recoveryTarget?: string;
  recoveryMetadata?: unknown;
}

export function MediaUploader({
  kind,
  authMode = "admin",
  onUploaded,
  onUploadStateChange,
  onProgressChange,
  accept,
  label,
  recoveryId,
  recoveryTarget = "movie",
  recoveryMetadata,
}: Props) {
  const [progress, setProgress] = useState<number | null>(null);
  const [filename, setFilename] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [duplicateFound, setDuplicateFound] = useState(false);
  const [uploadFailed, setUploadFailed] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(null);
  const [remainingBytes, setRemainingBytes] = useState<number | null>(null);
  const [uploadPaused, setUploadPaused] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const operationRef = useRef(0);
  const xhrsRef = useRef(new Set<XMLHttpRequest>());
  const activePartXhrsRef = useRef(new Set<XMLHttpRequest>());
  const manualPauseRef = useRef(false);
  const offlineRef = useRef(false);
  const resumeWaitersRef = useRef(new Set<() => void>());
  const transferRef = useRef<UploadProgressInfo | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const retryFileRef = useRef<File | null>(null);
  const recoveryRef = useRef<VideoUploadRecovery | null>(null);
  const multipartSessionRef = useRef<{ key: string; uploadId: string } | null>(null);
  const restoreStartedRef = useRef(false);
  const recoveryMetadataRef = useRef(recoveryMetadata);
  recoveryMetadataRef.current = recoveryMetadata;
  const { toast } = useToast();

  const publishProgress = (next: UploadProgressInfo) => {
    transferRef.current = next;
    setProgress(next.percent);
    setFileSizeBytes(next.totalBytes ?? null);
    setRemainingBytes(next.remainingBytes ?? null);
    setUploadPaused(next.paused === true);
    onProgressChange?.(next);
  };

  const wakeResumeWaiters = () => {
    for (const wake of resumeWaitersRef.current) wake();
  };

  useEffect(() => {
    if (kind !== "video") return;
    const handleOffline = () => {
      offlineRef.current = true;
      setUploadPaused(true);
      const current = transferRef.current;
      if (current?.active) {
        publishProgress({ ...current, paused: true, status: "Paused · waiting for internet" });
      }
      activePartXhrsRef.current.forEach((xhr) => xhr.abort());
    };
    const handleOnline = () => {
      offlineRef.current = false;
      if (!manualPauseRef.current) {
        setUploadPaused(false);
        const current = transferRef.current;
        if (current?.active) {
          publishProgress({ ...current, paused: false, status: "Internet restored · resuming" });
        }
        wakeResumeWaiters();
      }
    };
    if (!navigator.onLine) handleOffline();
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [kind]);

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

  const handleFile = async (file: File, existingRecovery?: VideoUploadRecovery) => {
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
    let recovery = existingRecovery ?? recoveryRef.current;
    manualPauseRef.current = false;
    offlineRef.current = kind === "video" && !navigator.onLine;
    const restoredBytes = recovery?.multipart?.partSize
      ? Math.min(file.size, recovery.completedParts.reduce((sum, part) => {
        const partBytes = Math.min(
          recovery!.multipart!.partSize,
          file.size - (part.partNumber - 1) * recovery!.multipart!.partSize,
        );
        return sum + Math.max(0, partBytes);
      }, 0))
      : 0;
    const initialPercent = kind === "video" && restoredBytes > 0
      ? Math.min(99, Math.floor((restoredBytes / file.size) * 100))
      : 0;
    if (kind === "video") onUploadStateChange?.(true);
    setFilename(file.name);
    setUploadedVideoUrl(null);
    setDone(false);
    setDuplicateFound(false);
    setUploadFailed(false);
    setFinalizing(false);
    setFileSizeBytes(kind === "video" ? file.size : null);
    setRemainingBytes(kind === "video" ? file.size : null);
    setUploadPaused(offlineRef.current);
    publishProgress({
      filename: file.name, percent: initialPercent, active: true,
      status: offlineRef.current
        ? "Paused · waiting for internet"
        : restoredBytes > 0 ? "Resuming saved upload" : "Starting upload",
      ...(kind === "video" ? {
        totalBytes: file.size,
        remainingBytes: Math.max(0, file.size - restoredBytes),
        paused: offlineRef.current,
      } : {}),
    });
    try {
      let publicUrl: string;
      let previewUrl: string | undefined;
      if (kind === "video") {
        if (authMode === "admin" && !recovery) {
          const now = Date.now();
          recovery = {
            id: crypto.randomUUID(),
            role: "admin",
            target: recoveryTarget,
            filename: file.name,
            contentType: file.type || "application/octet-stream",
            size: file.size,
            lastModified: file.lastModified,
            multipart: null,
            completedParts: [],
            metadata: recoveryMetadata ?? null,
            createdAt: now,
            updatedAt: now,
          };
          recoveryRef.current = recovery;
        }
        if (authMode === "admin" && recovery) {
          recoveryRef.current = recovery;
          if (recovery.multipart) {
            multipartSession = { key: recovery.multipart.key, uploadId: recovery.multipart.uploadId };
            multipartSessionRef.current = multipartSession;
          }
          if (!existingRecovery && recovery.multipart) {
            await updateVideoUploadRecovery(recovery.id, { metadata: recoveryMetadata ?? recovery.metadata });
          }
        }
        const waitUntilResumed = async () => {
          while (
            operation === operationRef.current
            && (manualPauseRef.current || offlineRef.current || !navigator.onLine)
          ) {
            if (!navigator.onLine) offlineRef.current = true;
            await new Promise<void>((resolve) => {
              const wake = () => {
                if (
                  operation !== operationRef.current
                  || (!manualPauseRef.current && !offlineRef.current && navigator.onLine)
                ) {
                  resumeWaitersRef.current.delete(wake);
                  resolve();
                }
              };
              resumeWaitersRef.current.add(wake);
            });
          }
          if (operation !== operationRef.current) throw new Error("Upload cancelled");
          setUploadPaused(false);
        };
        const retryNetworkRequest = async <T,>(request: () => Promise<T>): Promise<T> => {
          let delay = 1_000;
          while (operation === operationRef.current) {
            await waitUntilResumed();
            try {
              const result = await request();
              await waitUntilResumed();
              return result;
            } catch (error) {
              if (operation !== operationRef.current) throw error;
              if (error instanceof TypeError) {
                const current = transferRef.current;
                if (current) publishProgress({ ...current, status: "Connection interrupted · retrying" });
                if (!navigator.onLine) {
                  offlineRef.current = true;
                  setUploadPaused(true);
                  continue;
                }
                await new Promise((resolve) => window.setTimeout(resolve, delay));
                delay = Math.min(delay * 2, 10_000);
                continue;
              }
              throw error;
            }
          }
          throw new Error("Upload cancelled");
        };
        let fileSha256 = recovery?.sha256;
        if (!fileSha256) {
          const current = transferRef.current;
          if (current) publishProgress({ ...current, status: "Checking this video for duplicates" });
          fileSha256 = await hashFileSha256(file, () => operation !== operationRef.current);
          if (recovery) {
            recovery = { ...recovery, sha256: fileSha256 };
            recoveryRef.current = recovery;
            if (existingRecovery) {
              await updateVideoUploadRecovery(recovery.id, { sha256: fileSha256 });
            }
          }
        }
        const finishDuplicate = async (existingUrl: string) => {
          if (multipartSession) {
            await uploadApi("/api/uploads/multipart/abort", multipartSession).catch(() => {});
            multipartSession = null;
            multipartSessionRef.current = null;
          }
          if (recovery) {
            await deleteVideoUploadRecovery(recovery.id).catch(() => {});
            if (recoveryRef.current?.id === recovery.id) recoveryRef.current = null;
          }
          if (operation !== operationRef.current) return;
          setProgress(100);
          setFinalizing(false);
          setDone(true);
          setDuplicateFound(true);
          setUploadFailed(false);
          setStatusMessage(null);
          manualPauseRef.current = false;
          offlineRef.current = false;
          onUploaded(existingUrl);
          setUploadedVideoUrl(existingUrl);
          publishProgress({
            filename: file.name, percent: 100, active: false,
            status: "Identical video found · URL filled",
            totalBytes: file.size, remainingBytes: 0, paused: false,
          });
          onUploadStateChange?.(false);
          toast({
            title: "Duplicate video found",
            description: "The existing Wasabi video URL has been filled in. No upload was needed.",
          });
        };
        const duplicateCheck = await retryNetworkRequest(() => uploadApi("/api/uploads/duplicates/check", {
          filename: file.name,
          size: file.size,
          sha256: fileSha256,
        }));
        if (duplicateCheck.duplicate && typeof duplicateCheck.publicUrl === "string") {
          await finishDuplicate(duplicateCheck.publicUrl);
          return;
        }
        if (recovery && !existingRecovery && !recovery.multipart) {
          const current = transferRef.current;
          if (current) publishProgress({ ...current, status: "Saving temporary recovery copy" });
          await createVideoUploadRecovery(recovery, file);
          if (recoveryMetadataRef.current) {
            await updateVideoUploadRecovery(recovery.id, { metadata: recoveryMetadataRef.current });
          }
        }
        let session: { key: string; uploadId: string; partSize: number };
        const savedSession = recovery?.multipart;
        if (
          savedSession
          && typeof savedSession.key === "string"
          && typeof savedSession.uploadId === "string"
          && Number.isInteger(savedSession.partSize)
          && savedSession.partSize >= 5 * 1024 * 1024
        ) {
          session = { ...savedSession };
        } else {
          const started = await retryNetworkRequest(() => uploadApi("/api/uploads/multipart/start", {
            filename: file.name,
            contentType: file.type || "application/octet-stream",
            size: file.size,
            sha256: fileSha256,
          }));
          if (started.duplicate && typeof started.publicUrl === "string") {
            await finishDuplicate(started.publicUrl);
            return;
          }
          if (
            typeof started.key !== "string"
            || typeof started.uploadId !== "string"
            || !Number.isInteger(started.partSize)
          ) {
            throw new Error("The server returned an invalid multipart upload session");
          }
          session = {
            key: started.key,
            uploadId: started.uploadId,
            partSize: started.partSize,
          };
          recovery = recovery
            ? { ...recovery, multipart: { key: session.key, uploadId: session.uploadId, partSize: session.partSize } }
            : null;
          if (recovery) {
            recoveryRef.current = recovery;
            await updateVideoUploadRecovery(recovery.id, { multipart: recovery.multipart });
          }
        }
        multipartSession = { key: session.key, uploadId: session.uploadId };
        multipartSessionRef.current = multipartSession;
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
          publishProgress({
            filename: file.name,
            percent,
            active: true,
            status: manualPauseRef.current
              ? "Upload paused"
              : offlineRef.current
                ? "Paused · waiting for internet"
                : "Uploading",
            totalBytes: file.size,
            remainingBytes: Math.max(0, file.size - loaded),
            paused: manualPauseRef.current || offlineRef.current,
          });
        };

        const uploadPart = async (partNumber: number): Promise<{ partNumber: number; etag: string }> => {
          const offset = (partNumber - 1) * session.partSize;
          const part = file.slice(offset, Math.min(file.size, offset + session.partSize));
          let lastError: unknown;

          let attempt = 0;
          let retryDelay = 1_000;
          while (operation === operationRef.current) {
            await waitUntilResumed();
            if (operation !== operationRef.current) throw new Error("Upload cancelled");
            try {
              const signed = await retryNetworkRequest(() => uploadApi("/api/uploads/multipart/part-url", {
                key: session.key,
                uploadId: session.uploadId,
                partNumber,
              }));
              return await new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhrsRef.current.add(xhr);
                activePartXhrsRef.current.add(xhr);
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
                  activePartXhrsRef.current.delete(xhr);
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
                  activePartXhrsRef.current.delete(xhr);
                  reject(new UploadNetworkError(`Network error while uploading video part ${partNumber}`));
                };
                xhr.ontimeout = () => {
                  xhrsRef.current.delete(xhr);
                  activePartXhrsRef.current.delete(xhr);
                  reject(new UploadNetworkError(`Video part ${partNumber} timed out`));
                };
                xhr.onabort = () => {
                  xhrsRef.current.delete(xhr);
                  activePartXhrsRef.current.delete(xhr);
                  if (operation !== operationRef.current) reject(new Error("Upload cancelled"));
                  else if (manualPauseRef.current || offlineRef.current || !navigator.onLine) reject(new UploadPausedError("Upload paused"));
                  else reject(new Error("Upload cancelled"));
                };
                xhr.send(part);
              });
            } catch (error) {
              if (operation !== operationRef.current) throw error;
              loadedByPart.set(partNumber, 0);
              updateUploadProgress();
              if (error instanceof UploadPausedError) {
                await waitUntilResumed();
                continue;
              }
              if (error instanceof UploadNetworkError) {
                const current = transferRef.current;
                if (current) publishProgress({ ...current, status: "Connection interrupted · retrying" });
                if (!navigator.onLine) {
                  offlineRef.current = true;
                  setUploadPaused(true);
                } else {
                  await new Promise((resolve) => window.setTimeout(resolve, retryDelay));
                  retryDelay = Math.min(retryDelay * 2, 10_000);
                }
                continue;
              }
              lastError = error;
              if (attempt++ < 3) {
                await new Promise((resolve) => window.setTimeout(resolve, 750 * attempt));
                continue;
              }
              break;
            }
          }
          if (operation !== operationRef.current) throw new Error("Upload cancelled");
          throw lastError instanceof Error ? lastError : new Error(`Video part ${partNumber} failed`);
        };

        const uploadedParts: Array<UploadedPartReceipt | undefined> = new Array(partCount);
        for (const receipt of recovery?.completedParts ?? []) {
          if (
            Number.isInteger(receipt.partNumber)
            && receipt.partNumber >= 1
            && receipt.partNumber <= partCount
            && typeof receipt.etag === "string"
          ) uploadedParts[receipt.partNumber - 1] = receipt;
        }
        uploadedParts.forEach((receipt, index) => {
          if (!receipt) return;
          const offset = index * session.partSize;
          loadedByPart.set(receipt.partNumber, Math.min(session.partSize, file.size - offset));
        });
        updateUploadProgress();
        let saveReceipts = Promise.resolve();
        let nextPartNumber = 1;
        const uploadWorker = async () => {
          while (true) {
            const partNumber = nextPartNumber++;
            if (partNumber > partCount) return;
            if (uploadedParts[partNumber - 1]) continue;
            uploadedParts[partNumber - 1] = await uploadPart(partNumber);
            if (recovery) {
              const completedParts = uploadedParts.filter((part): part is UploadedPartReceipt => !!part);
              saveReceipts = saveReceipts.then(() =>
                updateVideoUploadRecovery(recovery!.id, { completedParts }),
              );
              await saveReceipts;
            }
          }
        };
        await Promise.all(
          Array.from({ length: Math.min(MAX_CONCURRENT_VIDEO_PART_UPLOADS, partCount) }, () => uploadWorker()),
        );
        if (operation !== operationRef.current) throw new Error("Upload cancelled");

        setFinalizing(true);
        const completed = await retryNetworkRequest(() => uploadApi("/api/uploads/multipart/complete", {
          key: session.key,
          uploadId: session.uploadId,
          expectedSize: file.size,
          parts: uploadedParts,
        }));
        publicUrl = completed.publicUrl;
        multipartSession = null;
        multipartSessionRef.current = null;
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
      manualPauseRef.current = false;
      offlineRef.current = false;
      if (recovery) {
        await deleteVideoUploadRecovery(recovery.id).catch(() => {});
        if (recoveryRef.current?.id === recovery.id) recoveryRef.current = null;
      }
      onUploaded(publicUrl, previewUrl);
      if (kind === "video") setUploadedVideoUrl(publicUrl);
      publishProgress({
        filename: file.name, percent: 100, active: false, status: "Upload complete",
        ...(kind === "video" ? { totalBytes: file.size, remainingBytes: 0, paused: false } : {}),
      });
      if (kind === "video") onUploadStateChange?.(false);
      toast({
        title: `${kind === "video" ? "Video" : "Image"} uploaded`,
        description: kind === "video"
          ? `${file.name} uploaded.`
          : file.name,
      });
    } catch (err: any) {
      if (operation === operationRef.current) {
        const failureMessage = err?.message ?? "The transfer stopped. Retry to upload the file again.";
        const lastProgress = transferRef.current;
        toast({ title: "Upload failed", description: failureMessage, variant: "destructive" });
        setUploadFailed(true);
        setFinalizing(false);
        setDone(false);
        setStatusMessage(failureMessage);
        publishProgress({
          filename: file.name, percent: lastProgress?.percent ?? progress ?? 0, active: false, status: "Upload failed",
          ...(kind === "video" ? {
            totalBytes: file.size,
            remainingBytes: lastProgress?.remainingBytes ?? file.size,
            paused: false,
          } : {}),
        });
        if (kind === "video") {
          onUploadStateChange?.(false);
        }
      }
    }
  };

  const reset = () => {
    if (finalizing) return;
    operationRef.current += 1;
    manualPauseRef.current = false;
    offlineRef.current = false;
    wakeResumeWaiters();
    const activeXhrs = [...xhrsRef.current];
    xhrsRef.current.clear();
    activeXhrs.forEach((xhr) => xhr.abort());
    activePartXhrsRef.current.clear();
    const sessionToAbort = multipartSessionRef.current;
    const recoveryToDelete = recoveryRef.current;
    multipartSessionRef.current = null;
    recoveryRef.current = null;
    if (sessionToAbort) {
      void uploadApi("/api/uploads/multipart/abort", sessionToAbort).catch(() => {});
    }
    if (recoveryToDelete) {
      void deleteVideoUploadRecovery(recoveryToDelete.id).catch(() => {});
    }
    if (kind === "video") onUploadStateChange?.(false);
    setProgress(null);
    setFilename(null);
    setFileSizeBytes(null);
    setRemainingBytes(null);
    setUploadPaused(false);
    setUploadedVideoUrl(null);
    setDone(false);
    setDuplicateFound(false);
    setUploadFailed(false);
    setFinalizing(false);
    retryFileRef.current = null;
    transferRef.current = null;
    setStatusMessage(null);
    onProgressChange?.(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const toggleUploadPause = () => {
    if (manualPauseRef.current) {
      manualPauseRef.current = false;
      if (!navigator.onLine) {
        offlineRef.current = true;
        setUploadPaused(true);
        return;
      }
      setUploadPaused(false);
      const current = transferRef.current;
      if (current?.active) publishProgress({ ...current, paused: false, status: "Resuming upload" });
      wakeResumeWaiters();
      return;
    }
    manualPauseRef.current = true;
    setUploadPaused(true);
    const current = transferRef.current;
    if (current?.active) publishProgress({ ...current, paused: true, status: "Upload paused" });
    activePartXhrsRef.current.forEach((xhr) => xhr.abort());
  };

  const handleDroppedFile = (file?: File) => {
    setDragOver(false);
    if (!file || progress !== null) return;

    const acceptedTypes = (accept ?? (kind === "video" ? VIDEO_FILE_ACCEPT : "image/*"))
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    const fileName = file.name.toLowerCase();
    const matchesAccept = acceptedTypes.length === 0 || acceptedTypes.some((type) => {
      if (type.startsWith(".")) return fileName.endsWith(type);
      if (type.endsWith("/*")) return file.type.toLowerCase().startsWith(type.slice(0, -1));
      return file.type.toLowerCase() === type;
    });

    if (!matchesAccept) {
      toast({
        title: kind === "video" ? "Choose a video file" : "Choose an image file",
        description: `This upload accepts: ${acceptedTypes.join(", ")}`,
        variant: "destructive",
      });
      return;
    }
    handleFile(file);
  };

  useEffect(() => {
    const current = recoveryRef.current;
    if (kind !== "video" || authMode !== "admin" || !current || !recoveryMetadata) return;
    void updateVideoUploadRecovery(current.id, { metadata: recoveryMetadata }).catch(() => {});
  }, [authMode, kind, recoveryMetadata]);

  useEffect(() => {
    if (!recoveryId || kind !== "video" || authMode !== "admin" || restoreStartedRef.current) return;
    restoreStartedRef.current = true;
    void getVideoUploadRecovery(recoveryId).then((stored) => {
      if (!stored) {
        setStatusMessage("The saved browser copy is missing. Choose the original file to start again.");
        setUploadFailed(true);
        setFilename("Upload needs the original file");
        setProgress(0);
        return;
      }
      const { recovery, file } = stored;
      const restoredFile = new File([file], recovery.filename, {
        type: recovery.contentType,
        lastModified: recovery.lastModified,
      });
      recoveryRef.current = recovery;
      retryFileRef.current = restoredFile;
      void handleFile(restoredFile, recovery);
    }).catch((error) => {
      setStatusMessage(error instanceof Error ? error.message : "Could not restore this upload.");
      setUploadFailed(true);
      setFilename("Could not restore upload");
      setProgress(0);
    });
  }, [authMode, kind, recoveryId]);

  return (
    <div
      ref={dropZoneRef}
      className="space-y-2"
      onDragEnter={(event) => {
        event.preventDefault();
        if (progress === null) setDragOver(true);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = progress === null ? "copy" : "none";
      }}
      onDragLeave={(event) => {
        if (!dropZoneRef.current?.contains(event.relatedTarget as Node | null)) {
          setDragOver(false);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        handleDroppedFile(event.dataTransfer.files[0]);
      }}
    >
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
        <div className="relative">
          <Button
            type="button"
            data-testid={`button-choose-${kind}-upload`}
            variant="outline"
            className={`gap-2 w-full ${kind === "video" ? "min-h-24 flex-col border-dashed py-5" : ""} ${dragOver ? "border-primary bg-primary/10 text-primary ring-2 ring-primary/30" : ""}`}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                inputRef.current?.click();
              }
            }}
          >
            <UploadCloud size={kind === "video" ? 22 : 16} />
            <span>{label ?? `Upload ${kind === "video" ? "Video" : "Image"} to Wasabi`}</span>
            {kind === "video" && (
              <span className="text-xs font-normal text-muted-foreground">
                {dragOver ? "Release to add this video" : "Drag and drop a video here, or click to browse"}
              </span>
            )}
          </Button>
        </div>
      ) : (
        <div className="space-y-2 border border-border/50 rounded-lg p-3 bg-muted/20">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate flex items-center gap-2">
              {done ? <CheckCircle2 size={14} className="text-primary" /> : <UploadCloud size={14} />}
              <span className="truncate">{filename}</span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {kind === "video" && !done && !uploadFailed && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2"
                  data-testid={uploadPaused ? "button-resume-upload" : "button-pause-upload"}
                  onClick={toggleUploadPause}
                  disabled={finalizing || (!manualPauseRef.current && !navigator.onLine)}
                >
                  {uploadPaused ? <Play size={13} /> : <Pause size={13} />}
                  {uploadPaused ? "Resume" : "Pause"}
                </Button>
              )}
              <button type="button" data-testid="button-reset-upload" aria-label={done ? "Dismiss upload status" : uploadFailed ? "Remove failed upload" : "Cancel upload"} onClick={reset} disabled={finalizing} className="text-muted-foreground hover:text-destructive disabled:opacity-50">
                <X size={14} />
              </button>
            </span>
          </div>
          <Progress value={progress} className="h-2" />
          {kind === "video" && fileSizeBytes !== null && (
            <p data-testid="status-upload-size" className="text-xs text-muted-foreground tabular-nums">
              File size: {formatFileSize(fileSizeBytes)} · Remaining: {formatFileSize(remainingBytes ?? fileSizeBytes)}
            </p>
          )}
          <p data-testid="status-upload-progress" className="text-xs text-muted-foreground tabular-nums">
              {done
                 ? (duplicateFound ? "Identical file found in Wasabi · URL filled" : "Uploaded")
                : uploadFailed
                  ? `Upload failed at ${progress}%`
                  : finalizing
                    ? "Finishing upload…"
                    : uploadPaused
                      ? (offlineRef.current ? "Waiting for internet connection…" : "Paused")
                      : transferRef.current?.status && transferRef.current.status !== "Uploading"
                        ? transferRef.current.status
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
