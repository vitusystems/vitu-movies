import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, FolderOpen, Loader2, Play, RefreshCw, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  chooseDeviceDownloadsFolder,
  getDeviceDownloadsFolder,
  listDeviceVideos,
  supportsDeviceFolderAccess,
  type DeviceVideo,
} from "@/lib/device-downloads";

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DeviceDownloadsCard() {
  const [folderSupported] = useState(supportsDeviceFolderAccess);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [videos, setVideos] = useState<DeviceVideo[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedVideo = useMemo(
    () => videos.find((video) => video.id === selectedId) ?? null,
    [videos, selectedId],
  );
  const selectedVideoUrl = useMemo(
    () => selectedVideo ? URL.createObjectURL(selectedVideo.file) : null,
    [selectedVideo],
  );

  useEffect(() => {
    return () => {
      if (selectedVideoUrl) URL.revokeObjectURL(selectedVideoUrl);
    };
  }, [selectedVideoUrl]);

  const refreshFolder = useCallback(async () => {
    if (!folderSupported) return;
    setLoading(true);
    setError(null);
    try {
      const handle = await getDeviceDownloadsFolder();
      if (!handle) {
        setFolderName(null);
        setVideos([]);
        setSelectedId(null);
        return;
      }
      const files = await listDeviceVideos(handle);
      setFolderName(handle.name);
      setVideos(files);
      setSelectedId((current) => files.some((file) => file.id === current) ? current : null);
    } catch {
      setError("Vitu couldn’t read the selected folder. Choose it again to restore access.");
      setFolderName(null);
      setVideos([]);
    } finally {
      setLoading(false);
    }
  }, [folderSupported]);

  useEffect(() => {
    void refreshFolder();
    const refreshAfterDownload = () => void refreshFolder();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshFolder();
    };
    window.addEventListener("vitu-device-downloads-updated", refreshAfterDownload);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.removeEventListener("vitu-device-downloads-updated", refreshAfterDownload);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshFolder]);

  const connectFolder = async () => {
    setLoading(true);
    setError(null);
    try {
      const handle = await chooseDeviceDownloadsFolder();
      const files = await listDeviceVideos(handle);
      setFolderName(handle.name);
      setVideos(files);
      setSelectedId(null);
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setError(cause instanceof Error ? cause.message : "Could not connect to the selected folder.");
    } finally {
      setLoading(false);
    }
  };

  const importFiles = (files: FileList | null) => {
    if (!files) return;
    const imported = Array.from(files)
      .filter((file) => /\.(mp4|m4v|mov|mkv|webm|avi)$/i.test(file.name))
      .map((file) => ({
        id: `${file.name}:${file.lastModified}:${file.size}`,
        name: file.name,
        file,
      }))
      .sort((a, b) => b.file.lastModified - a.file.lastModified);
    setVideos(imported);
    setFolderName(null);
    setSelectedId(null);
    setError(imported.length ? null : "No supported video files were selected.");
  };

  return (
    <Card className="border-border/50 bg-card" data-testid="card-device-downloads">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Download size={18} className="text-primary" />
          Device downloads
        </CardTitle>
        <CardDescription>
          Play videos directly from your device folder. Vitu does not keep a second browser copy.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {folderSupported && (
            <Button
              type="button"
              variant={folderName ? "outline" : "default"}
              className="gap-2"
              disabled={loading}
              onClick={() => void (folderName ? refreshFolder() : connectFolder())}
              data-testid="button-device-download-folder"
            >
              {loading
                ? <Loader2 size={15} className="animate-spin" />
                : folderName ? <RefreshCw size={15} /> : <FolderOpen size={15} />}
              {loading ? "Reading folder…" : folderName ? "Refresh folder" : "Choose Downloads folder"}
            </Button>
          )}
          {!folderSupported && (
            <Button
              type="button"
              variant="outline"
              className="gap-2"
              onClick={() => fileInputRef.current?.click()}
              data-testid="button-import-device-video"
            >
              <Upload size={15} />
              Choose downloaded videos
            </Button>
          )}
          {folderSupported && (
            <Button
              type="button"
              variant="outline"
              className="gap-2"
              onClick={() => fileInputRef.current?.click()}
              data-testid="button-import-device-video"
            >
              <Upload size={15} />
              Import files
            </Button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,.mp4,.m4v,.mov,.mkv,.webm,.avi"
            multiple
            className="hidden"
            onChange={(event) => {
              importFiles(event.target.files);
              event.target.value = "";
            }}
            data-testid="input-device-video-files"
          />
        </div>

        <p className="text-xs text-muted-foreground" data-testid="status-device-downloads">
          {folderName
            ? `${videos.length} video${videos.length === 1 ? "" : "s"} in ${folderName}.`
            : folderSupported
              ? "Choose your Downloads folder once to list and play its videos here."
              : "This browser can’t connect to folders. Choose saved video files to play them in this session."}
        </p>

        {error && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" data-testid="status-device-download-error">
            {error}
          </p>
        )}

        {videos.length > 0 && (
          <ul className="divide-y divide-border/70 rounded-lg border border-border/60">
            {videos.map((video) => (
              <li
                key={video.id}
                className="flex items-center gap-3 px-3 py-3"
                data-testid={`row-device-video-${video.id}`}
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <Download size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{video.name}</p>
                  <p className="text-xs text-muted-foreground">{formatFileSize(video.file.size)}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={selectedId === video.id ? "default" : "outline"}
                  className="shrink-0 gap-1.5"
                  onClick={() => setSelectedId(video.id)}
                  data-testid={`button-play-device-video-${video.id}`}
                >
                  <Play size={14} />
                  Play
                </Button>
              </li>
            ))}
          </ul>
        )}

        {selectedVideo && selectedVideoUrl && (
          <div className="overflow-hidden rounded-lg bg-black" data-testid="player-device-download">
            <video
              key={selectedVideo.id}
              src={selectedVideoUrl}
              controls
              playsInline
              preload="metadata"
              className="aspect-video w-full"
              aria-label={`Offline video player for ${selectedVideo.name}`}
              data-testid="video-device-download"
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
