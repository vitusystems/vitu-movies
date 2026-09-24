import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const MANIFEST_KEY = "vitu.downloads.v1";
const DOWNLOAD_DIR = `${FileSystem.documentDirectory}vitu-downloads/`;

export interface DownloadedMovie {
  id: number;
  title: string;
  imageUrl: string;
  localUri: string;
  sizeBytes: number;
  downloadedAt: number;
}

export type DownloadStatus =
  | { state: "none" }
  | { state: "downloading"; progress: number }
  | { state: "done"; localUri: string }
  | { state: "error"; message: string };

// Plans that can download (3 days and above per product spec).
const DOWNLOAD_ELIGIBLE_PLANS = ["3days", "1week", "3weeks", "1month", "1year", "lifetime"];

export function isDownloadEligible(plan: string | null | undefined): boolean {
  if (!plan) return false;
  const normalized = plan.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  return DOWNLOAD_ELIGIBLE_PLANS.some((duration) => normalized === duration || normalized.startsWith(duration));
}

interface Ctx {
  ready: boolean;
  downloads: Record<number, DownloadedMovie>;
  statusFor: (movieId: number) => DownloadStatus;
  startDownload: (movie: { id: number; title: string; imageUrl: string; videoUrl: string }) => Promise<void>;
  remove: (movieId: number) => Promise<void>;
  totalBytes: number;
}

const DownloadsContext = createContext<Ctx | null>(null);

async function ensureDir() {
  const info = await FileSystem.getInfoAsync(DOWNLOAD_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
  }
}

function extFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\.([a-zA-Z0-9]+)$/);
    return m ? m[1]!.toLowerCase() : "mp4";
  } catch {
    return "mp4";
  }
}

export function DownloadsProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [downloads, setDownloads] = useState<Record<number, DownloadedMovie>>({});
  const [progress, setProgress] = useState<Record<number, number>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});

  useEffect(() => {
    (async () => {
      try {
        await ensureDir();
        const raw = await AsyncStorage.getItem(MANIFEST_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<number, DownloadedMovie>;
          // Verify each file still exists.
          const cleaned: Record<number, DownloadedMovie> = {};
          for (const [id, d] of Object.entries(parsed)) {
            const info = await FileSystem.getInfoAsync(d.localUri);
            if (info.exists) cleaned[Number(id)] = d;
          }
          setDownloads(cleaned);
          if (Object.keys(cleaned).length !== Object.keys(parsed).length) {
            await AsyncStorage.setItem(MANIFEST_KEY, JSON.stringify(cleaned));
          }
        }
      } catch { /* ignore */ }
      setReady(true);
    })();
  }, []);

  const persist = useCallback(async (next: Record<number, DownloadedMovie>) => {
    setDownloads(next);
    await AsyncStorage.setItem(MANIFEST_KEY, JSON.stringify(next));
  }, []);

  const startDownload = useCallback(async (movie: { id: number; title: string; imageUrl: string; videoUrl: string }) => {
    if (downloads[movie.id]) return;
    setErrors((e) => { const n = { ...e }; delete n[movie.id]; return n; });
    setProgress((p) => ({ ...p, [movie.id]: 0 }));
    try {
      await ensureDir();
      const filename = `${movie.id}-${Date.now()}.${extFromUrl(movie.videoUrl)}`;
      const localUri = `${DOWNLOAD_DIR}${filename}`;
      const dl = FileSystem.createDownloadResumable(
        movie.videoUrl,
        localUri,
        {},
        (p) => {
          const ratio = p.totalBytesExpectedToWrite > 0
             ? p.totalBytesWritten / p.totalBytesExpectedToWrite
            : 0;
          setProgress((prev) => ({ ...prev, [movie.id]: ratio }));
        },
      );
      const result = await dl.downloadAsync();
      if (!result) throw new Error("Download failed");
      const info = await FileSystem.getInfoAsync(result.uri);
      const size = info.exists && "size" in info && typeof info.size === "number" ? info.size : 0;
      const next: Record<number, DownloadedMovie> = {
        ...downloads,
        [movie.id]: {
          id: movie.id,
          title: movie.title,
          imageUrl: movie.imageUrl,
          localUri: result.uri,
          sizeBytes: size,
          downloadedAt: Date.now(),
        },
      };
      await persist(next);
      setProgress((p) => { const n = { ...p }; delete n[movie.id]; return n; });
    } catch (err) {
      setErrors((e) => ({ ...e, [movie.id]: err instanceof Error ? err.message : "Download failed" }));
      setProgress((p) => { const n = { ...p }; delete n[movie.id]; return n; });
    }
  }, [downloads, persist]);

  const remove = useCallback(async (movieId: number) => {
    const d = downloads[movieId];
    if (d) {
      try { await FileSystem.deleteAsync(d.localUri, { idempotent: true }); } catch { /* ignore */ }
    }
    const next = { ...downloads };
    delete next[movieId];
    await persist(next);
  }, [downloads, persist]);

  const statusFor = useCallback((movieId: number): DownloadStatus => {
    if (errors[movieId]) return { state: "error", message: errors[movieId]! };
    if (movieId in progress) return { state: "downloading", progress: progress[movieId]! };
    if (downloads[movieId]) return { state: "done", localUri: downloads[movieId]!.localUri };
    return { state: "none" };
  }, [downloads, progress, errors]);

  const totalBytes = useMemo(
    () => Object.values(downloads).reduce((s, d) => s + d.sizeBytes, 0),
    [downloads],
  );

  return (
    <DownloadsContext.Provider value={{ ready, downloads, statusFor, startDownload, remove, totalBytes }}>
      {children}
    </DownloadsContext.Provider>
  );
}

export function useDownloads(): Ctx {
  const ctx = useContext(DownloadsContext);
  if (!ctx) throw new Error("useDownloads must be used within DownloadsProvider");
  return ctx;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
