import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, X, Maximize, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocation } from "wouter";
import type { UploadProgressInfo } from "@/components/video-uploader";
import {
  deleteVideoUploadRecovery,
  getVideoUploadRecovery,
  listVideoUploadRecoveries,
  type UploadRole,
  type VideoUploadRecovery,
} from "@/lib/video-upload-recovery";

type UploadWindow = {
  id: string;
  role: UploadRole;
  series: boolean;
  recoveryId?: string;
  recoveryTarget?: string;
  left: number;
  top: number;
  maximized: boolean;
  minimized: boolean;
  progress: UploadProgressInfo | null;
};

const MAX_UPLOAD_WINDOWS = 3;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function toRecoveryWindow(record: VideoUploadRecovery, index: number): UploadWindow {
  const metadata = record.metadata && typeof record.metadata === "object"
    ? record.metadata as { isSeries?: boolean }
    : {};
  const partSize = record.multipart?.partSize ?? 0;
  const uploadedBytes = Math.min(record.size, (record.completedParts ?? []).reduce((sum, part) => {
    const partBytes = partSize > 0
      ? Math.min(partSize, record.size - (part.partNumber - 1) * partSize)
      : 0;
    return sum + Math.max(0, partBytes);
  }, 0));
  return {
    id: `recovery-${record.id}`,
    role: record.role,
    series: metadata.isSeries === true,
    recoveryId: record.id,
    recoveryTarget: record.target,
    left: Math.max(12, window.innerWidth - 700 - index * 34),
    top: 60 + index * 34,
    maximized: false,
    minimized: false,
    progress: {
      filename: record.filename,
      percent: record.size > 0 ? Math.min(99, Math.floor((uploadedBytes / record.size) * 100)) : 0,
      active: true,
      status: "Restoring saved upload",
      totalBytes: record.size,
      remainingBytes: record.size - uploadedBytes,
    },
  };
}

function formatUploadBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

export function openUploadWindow(role: UploadRole, series = false) {
  window.dispatchEvent(new CustomEvent("vitu:open-upload-window", { detail: { role, series } }));
}

export function UploadWindowManager() {
  const [location] = useLocation();
  const [windows, setWindows] = useState<UploadWindow[]>([]);
  const [notice, setNotice] = useState("");
  const drag = useRef<{ id: string; x: number; y: number } | null>(null);
  const iframeRefs = useRef(new Map<string, HTMLIFrameElement>());
  const recoveryScanStarted = useRef(false);
  const pendingRecoveries = useRef<VideoUploadRecovery[]>([]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("windowMode")) return;
    const restoreInterruptedUploads = async () => {
      if (
        recoveryScanStarted.current
        || !window.location.pathname.startsWith("/admin")
        || !localStorage.getItem("vitu_admin_token")
      ) return;
      recoveryScanStarted.current = true;
      try {
        const records = await listVideoUploadRecoveries("admin");
        const recoverable: VideoUploadRecovery[] = [];
        for (const record of records) {
          const stored = await getVideoUploadRecovery(record.id);
          if (stored) recoverable.push(stored.recovery);
          else await deleteVideoUploadRecovery(record.id);
        }
        if (!recoverable.length) return;
        pendingRecoveries.current = recoverable.slice(MAX_UPLOAD_WINDOWS);
        setNotice(pendingRecoveries.current.length > 0
          ? "Only three uploads can reopen at once. Close a window to make room for another saved upload."
          : "");
        setWindows((current) => {
          const slots = Math.max(0, MAX_UPLOAD_WINDOWS - current.length);
          const restored = recoverable.slice(0, slots).map((record, index) =>
            toRecoveryWindow(record, current.length + index),
          );
          return [...current, ...restored];
        });
      } catch (error) {
        console.error("Could not restore saved movie uploads", error);
      }
    };
    void restoreInterruptedUploads();
    const open = (event: Event) => {
      const { role, series } = (event as CustomEvent<{ role: UploadRole; series?: boolean }>).detail;
      setWindows((current) => {
        if (current.length >= MAX_UPLOAD_WINDOWS) {
          setNotice("You can have up to 3 upload windows open.");
          return current;
        }
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const offset = current.length * 34;
        return [...current, {
          id, role, series: !!series, left: Math.max(12, window.innerWidth - 700 - offset),
          top: 60 + offset, maximized: false, minimized: false, progress: null,
        }].map((item) => item);
      });
      setNotice("");
    };
    const progress = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.data?.type !== "vitu-upload-progress") return;
      const id = [...iframeRefs.current.entries()].find(([, frame]) => frame.contentWindow === event.source)?.[0];
      if (!id) return;
      setWindows((current) => current.map((item) => item.id === id ? { ...item, progress: event.data.progress } : item));
    };
    window.addEventListener("vitu:open-upload-window", open);
    window.addEventListener("message", progress);
    return () => {
      window.removeEventListener("vitu:open-upload-window", open);
      window.removeEventListener("message", progress);
    };
  }, [location]);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (!drag.current) return;
      const { id, x, y } = drag.current;
      setWindows((current) => current.map((item) => item.id === id ? {
        ...item,
          left: Math.max(0, Math.min(Math.max(0, window.innerWidth - 640), event.clientX - x)),
        top: Math.max(0, Math.min(window.innerHeight - 48, event.clientY - y)),
      } : item));
    };
    const up = () => { drag.current = null; };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, []);

  if (!windows.length) return notice ? <div className="fixed bottom-5 right-5 z-[120] rounded-xl bg-card p-3 text-sm shadow-xl">{notice}</div> : null;
  const setAllMaximized = (maximized: boolean) => setWindows((current) => current.map((item) => ({ ...item, maximized, minimized: !maximized })));
  const closeWindow = (item: UploadWindow) => {
    if (item.progress?.active && !window.confirm("This upload will pause and can resume when you reopen the admin dashboard. Close its upload window?")) return;
    iframeRefs.current.delete(item.id);
    const nextRecovery = pendingRecoveries.current.shift();
    setWindows((current) => {
      const remaining = current.filter((windowItem) => windowItem.id !== item.id);
      return nextRecovery
        ? [...remaining, toRecoveryWindow(nextRecovery, remaining.length)]
        : remaining;
    });
    if (!pendingRecoveries.current.length) setNotice("");
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-[110]">
      {notice && <div role="status" className="pointer-events-auto fixed right-4 top-4 rounded-lg border border-border bg-card px-4 py-2 text-sm shadow-xl">{notice}</div>}
      <div className="pointer-events-auto fixed bottom-4 right-4 flex gap-2">
        <Button size="sm" variant="secondary" data-testid="button-new-upload-window" onClick={() => openUploadWindow(windows[0]?.role ?? "admin")}>
          <Plus size={14} className="mr-1" /> New upload
        </Button>
        <Button size="sm" variant="secondary" data-testid="button-maximize-all-uploads" onClick={() => setAllMaximized(true)}>Maximize all</Button>
        <Button size="sm" variant="secondary" data-testid="button-minimize-all-uploads" onClick={() => setAllMaximized(false)}>Minimize all</Button>
      </div>
      {windows.map((item, index) => {
        const recoveryQuery = item.recoveryId
          ? `&resumeUploadId=${encodeURIComponent(item.recoveryId)}&resumeTarget=${encodeURIComponent(item.recoveryTarget ?? "movie")}`
          : "";
        const query = item.role === "admin"
          ? `admin/movies?newUpload=1&windowMode=1${item.series ? "&series=1" : ""}${recoveryQuery}`
          : "vj/upload?windowMode=1";
        const maximizedCount = windows.filter((windowItem) => windowItem.maximized && !windowItem.minimized).length;
        const maximizedIndex = windows.slice(0, index).filter((windowItem) => windowItem.maximized && !windowItem.minimized).length;
        const tile = maximizedCount > 1;
        return (
          <section
            key={item.id}
            data-testid={`upload-window-${item.id}`}
            className="pointer-events-auto fixed overflow-hidden rounded-xl border border-border shadow-2xl"
            style={{
              left: item.maximized ? (tile ? `${2 + (maximizedIndex % 2) * 49}vw` : "4vw") : item.left,
              top: item.maximized ? (tile ? `${5 + Math.floor(maximizedIndex / 2) * 45}vh` : "5vh") : item.top,
              width: item.maximized ? (tile ? "46vw" : "92vw") : "min(640px, calc(100vw - 24px))",
              height: item.maximized ? (tile ? (maximizedCount > 2 ? "42vh" : "90vh") : "90vh") : "min(620px, calc(100vh - 80px))",
              display: item.minimized ? "none" : undefined,
              background: "hsl(var(--card))",
            }}
          >
            <div
              className="flex h-11 cursor-move items-center justify-between border-b border-border bg-card px-3"
              onPointerDown={(event) => { drag.current = { id: item.id, x: event.clientX - item.left, y: event.clientY - item.top }; }}
            >
              <span className="truncate text-sm font-semibold">{item.role === "admin" ? "Admin upload" : "VJ upload"}{item.series ? " · Series" : ""}</span>
              <div className="flex items-center gap-1">
                <Button size="icon" variant="ghost" aria-label="Minimize upload window" data-testid={`button-minimize-upload-${item.id}`} onClick={() => setWindows((current) => current.map((w) => w.id === item.id ? { ...w, maximized: false, minimized: true } : w))}><Minimize2 size={16} /></Button>
                <Button size="icon" variant="ghost" aria-label={item.maximized ? "Restore upload window" : "Maximize upload window"} data-testid={`button-maximize-upload-${item.id}`} onClick={() => setWindows((current) => current.map((w) => w.id === item.id ? { ...w, maximized: !w.maximized, minimized: false } : w))}><Maximize2 size={16} /></Button>
                <Button size="icon" variant="ghost" aria-label="Close upload window" data-testid={`button-close-upload-${item.id}`} onClick={() => closeWindow(item)}><X size={16} /></Button>
              </div>
            </div>
            <iframe
              ref={(node) => { if (node) iframeRefs.current.set(item.id, node); else iframeRefs.current.delete(item.id); }}
              src={`${basePath}/${query}`}
              title={`${item.role} movie upload`}
              className="h-[calc(100%-2.75rem)] w-full border-0 bg-background"
            />
          </section>
        );
      })}
      <div className="pointer-events-auto fixed bottom-4 left-4 flex max-w-[65vw] flex-wrap gap-2">
        {windows.filter((item) => item.minimized).map((item) => (
          <Button key={item.id} size="sm" variant="secondary" data-testid={`button-restore-upload-${item.id}`} onClick={() => setWindows((current) => current.map((w) => w.id === item.id ? { ...w, minimized: false } : w))}>
            <Maximize size={14} className="mr-1" />{item.progress?.filename ?? (item.role === "admin" ? "Admin upload" : "VJ upload")} {item.progress?.active ? `${item.progress.percent}%${item.progress.remainingBytes !== undefined && item.progress.totalBytes !== undefined ? ` · ${formatUploadBytes(item.progress.remainingBytes)} left` : ""}` : ""}
          </Button>
        ))}
      </div>
    </div>
  );
}
