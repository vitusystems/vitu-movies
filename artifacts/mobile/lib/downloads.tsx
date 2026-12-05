import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { copyIntoDeviceFolder } from "@/lib/device-folder-copy";

const MANIFEST_KEY = "vitu.downloads.v1";
const DEVICE_FOLDER_KEY = "vitu.device-folder.uri.v1";
const SHARED_MANIFEST_NAME = ".vitu-movies.json";
const SHARED_FOLDER_NAME = "Vitu Movies";
const DOWNLOAD_DIR = `${FileSystem.documentDirectory}vitu-downloads/`;

export interface DownloadedMovie {
  id: number;
  title: string;
  imageUrl: string;
  localUri: string;
  sizeBytes: number;
  downloadedAt: number;
  localOnly?: boolean;
  sharedFileName?: string;
}

export type DownloadStatus =
  | { state: "none" }
  | { state: "downloading"; progress: number }
  | { state: "done"; localUri: string }
  | { state: "error"; message: string };

const DOWNLOAD_ELIGIBLE_PLANS = ["4hours", "1day", "3days", "1week", "3weeks", "1month", "1year", "lifetime"];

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
  folderReady: boolean;
  syncing: boolean;
  syncError: string | null;
  connectFolder: () => Promise<void>;
  syncFolder: () => Promise<void>;
}

const DownloadsContext = createContext<Ctx | null>(null);

async function ensureDir() {
  const info = await FileSystem.getInfoAsync(DOWNLOAD_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
  }
}

type SharedRecord = Omit<DownloadedMovie, "localUri"> & { fileName: string };
type SharedManifest = { version: 1; files: Record<string, SharedRecord> };
type SharedFile = { name: string; uri: string };

function folderNameFromUri(uri: string): string {
  try {
    const decoded = decodeURIComponent(uri);
    const leaf = decoded.split(/[/?#]/).filter(Boolean).pop() ?? "";
    return leaf.split(":").pop() ?? leaf;
  } catch {
    const leaf = uri.split(/[/?#]/).filter(Boolean).pop() ?? "";
    return leaf.split(":").pop() ?? leaf;
  }
}

function extensionFromName(name: string): string {
  const match = name.match(/\.([a-zA-Z0-9]+)$/);
  return match?.[1]?.toLowerCase() ?? "mp4";
}

function filenameFromUri(uri: string): string {
  let decoded = uri;
  try {
    decoded = decodeURIComponent(uri.split("?")[0] ?? uri);
  } catch {
    // Keep the encoded URI so a malformed name does not abort folder sync.
  }
  const documentPath = decoded.split("/document/").pop() ?? decoded;
  return documentPath.split("/").filter(Boolean).pop() ?? "video.mp4";
}

function isVideoFile(name: string): boolean {
  return /\.(mp4|m4v|mov|mkv|webm|avi)$/i.test(name);
}

function safeFileStem(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "movie";
}

function localMovieId(name: string, size: number, usedIds: Set<number>): number {
  const source = `${name.toLowerCase()}:${size}`;
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash = Math.imul(hash ^ source.charCodeAt(index), 16777619);
  }
  let id = -((hash >>> 0) || 1);
  while (usedIds.has(id)) id -= 1;
  return id;
}

function mimeTypeForExtension(extension: string): string {
  switch (extension.toLowerCase()) {
    case "mov": return "video/quicktime";
    case "mkv": return "video/x-matroska";
    case "webm": return "video/webm";
    case "avi": return "video/x-msvideo";
    default: return "video/mp4";
  }
}

function infoSize(info: FileSystem.FileInfo): number {
  return info.exists && "size" in info && typeof info.size === "number" ? info.size : 0;
}

async function listSharedFiles(folderUri: string): Promise<SharedFile[]> {
  if (Platform.OS === "android") {
    const uris = await FileSystem.StorageAccessFramework.readDirectoryAsync(folderUri);
    return uris.map((uri) => ({ uri, name: filenameFromUri(uri) }));
  }
  const names = await FileSystem.readDirectoryAsync(folderUri);
  return names.map((name) => ({ name, uri: `${folderUri}${name}` }));
}

async function createSharedFile(folderUri: string, name: string): Promise<string> {
  if (Platform.OS === "android") {
    const extension = extensionFromName(name);
    const stem = name.slice(0, -(extension.length + 1));
    return FileSystem.StorageAccessFramework.createFileAsync(
      folderUri,
      stem,
      name === SHARED_MANIFEST_NAME ? "application/json" : mimeTypeForExtension(extension),
    );
  }
  return `${folderUri}${name}`;
}

async function readSharedManifest(files: SharedFile[]): Promise<SharedManifest> {
  try {
    const manifestFile = files.find((file) => file.name === SHARED_MANIFEST_NAME);
    if (!manifestFile) return { version: 1, files: {} };
    const raw = await FileSystem.readAsStringAsync(manifestFile.uri);
    const parsed = JSON.parse(raw) as Partial<SharedManifest>;
    if (parsed.version !== 1 || !parsed.files || typeof parsed.files !== "object") {
      return { version: 1, files: {} };
    }
    return { version: 1, files: parsed.files };
  } catch {
    return { version: 1, files: {} };
  }
}

async function writeSharedManifest(
  folderUri: string,
  files: SharedFile[],
  manifest: SharedManifest,
): Promise<void> {
  const existing = files.find((file) => file.name === SHARED_MANIFEST_NAME);
  const uri = existing?.uri ?? await createSharedFile(folderUri, SHARED_MANIFEST_NAME);
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(manifest));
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
  const [folderUri, setFolderUri] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const downloadsRef = useRef(downloads);
  const folderUriRef = useRef(folderUri);
  const readyRef = useRef(ready);
  const syncingRef = useRef(false);
  const syncFunctionRef = useRef<() => Promise<void>>(async () => {});

  downloadsRef.current = downloads;
  folderUriRef.current = folderUri;
  readyRef.current = ready;

  const persist = useCallback(async (next: Record<number, DownloadedMovie>) => {
    downloadsRef.current = next;
    setDownloads(next);
    await AsyncStorage.setItem(MANIFEST_KEY, JSON.stringify(next));
  }, []);

  const connectFolder = useCallback(async () => {
    setSyncError(null);
    try {
      let uri: string;
      if (Platform.OS === "ios") {
        const documents = FileSystem.documentDirectory;
        if (!documents) throw new Error("The device folder is unavailable.");
        uri = documents.endsWith("/") ? documents : `${documents}/`;
      } else if (Platform.OS === "android") {
        if (Platform.isTV) {
          throw new Error("Shared folders are available on phones and tablets, not Android TV.");
        }
        const saved = await AsyncStorage.getItem(DEVICE_FOLDER_KEY);
        if (saved) {
          try {
            await FileSystem.StorageAccessFramework.readDirectoryAsync(saved);
            uri = saved;
          } catch {
            await AsyncStorage.removeItem(DEVICE_FOLDER_KEY);
            uri = "";
          }
        } else {
          uri = "";
        }

        if (!uri) {
          const initial = FileSystem.StorageAccessFramework.getUriForDirectoryInRoot("Download");
          const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(initial);
          if (!permission.granted || !permission.directoryUri) {
            throw new Error("Folder access was not granted. Choose a folder to continue.");
          }
          const parentUri = permission.directoryUri;
          uri = folderNameFromUri(parentUri).toLowerCase() === SHARED_FOLDER_NAME.toLowerCase()
            ? parentUri
            : await FileSystem.StorageAccessFramework.makeDirectoryAsync(parentUri, SHARED_FOLDER_NAME);
          await AsyncStorage.setItem(DEVICE_FOLDER_KEY, uri);
        }
      } else {
        throw new Error("Shared folders are available in the Vitu Movies mobile app.");
      }

      folderUriRef.current = uri;
      setFolderUri(uri);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not set up the shared folder.";
      setSyncError(message);
      throw error;
    }
  }, []);

  const syncFolder = useCallback(async () => {
    if (syncingRef.current || !readyRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    setSyncError(null);
    const sourcesToRemove: string[] = [];

    try {
      if (!folderUriRef.current) await connectFolder();
      const folder = folderUriRef.current;
      if (!folder) throw new Error("The shared folder could not be opened.");
      const listedFiles = await listSharedFiles(folder);
      const filesByName = new Map(listedFiles.map((file) => [file.name, file]));
      const previousManifest = await readSharedManifest(listedFiles);
      const next = { ...downloadsRef.current };
      const manifestFiles: Record<string, SharedRecord> = {};

      for (const movie of Object.values(next)) {
        const preferredName = movie.sharedFileName ??
          `vitu-${movie.id}-${safeFileStem(movie.title)}.${extensionFromName(filenameFromUri(movie.localUri))}`;
        const existing = filesByName.get(preferredName);

        if (existing) {
          const info = await FileSystem.getInfoAsync(existing.uri);
          next[movie.id] = {
            ...movie,
            localUri: existing.uri,
            sharedFileName: existing.name,
            sizeBytes: infoSize(info) || movie.sizeBytes,
          };
          if (movie.localUri !== existing.uri && !movie.localUri.startsWith("content://") &&
              !movie.localUri.startsWith(folder)) {
            sourcesToRemove.push(movie.localUri);
          }
          const synced = next[movie.id]!;
          manifestFiles[existing.name] = {
            id: synced.id,
            title: synced.title,
            imageUrl: synced.imageUrl,
            sizeBytes: synced.sizeBytes,
            downloadedAt: synced.downloadedAt,
            localOnly: synced.localOnly,
            sharedFileName: existing.name,
            fileName: existing.name,
          };
          continue;
        }

        const sourceIsShared = movie.sharedFileName &&
          (movie.localUri.startsWith("content://") || movie.localUri.startsWith(folder));
        if (sourceIsShared) {
          // The user removed this file in the shared folder; do not keep a broken app entry.
          delete next[movie.id];
          continue;
        }

        const sourceInfo = await FileSystem.getInfoAsync(movie.localUri);
        if (!sourceInfo.exists) {
          delete next[movie.id];
          continue;
        }

        const targetUri = await createSharedFile(folder, preferredName);
        try {
          await copyIntoDeviceFolder(movie.localUri, targetUri);
        } catch (error) {
          try {
            await FileSystem.deleteAsync(targetUri, { idempotent: true });
          } catch {
            // Leave cleanup to the next folder scan if the provider rejects deletion.
          }
          throw error;
        }
        const targetName = filenameFromUri(targetUri) || preferredName;
        const targetInfo = await FileSystem.getInfoAsync(targetUri);
        const sizeBytes = infoSize(targetInfo) || movie.sizeBytes;
        next[movie.id] = {
          ...movie,
          localUri: targetUri,
          sizeBytes,
          sharedFileName: targetName,
        };
        if (!movie.localUri.startsWith("content://") && !movie.localUri.startsWith(folder)) {
          sourcesToRemove.push(movie.localUri);
        }
        const synced = next[movie.id]!;
        manifestFiles[targetName] = {
          id: synced.id,
          title: synced.title,
          imageUrl: synced.imageUrl,
          sizeBytes: synced.sizeBytes,
          downloadedAt: synced.downloadedAt,
          localOnly: synced.localOnly,
          sharedFileName: targetName,
          fileName: targetName,
        };
      }

      const usedIds = new Set(Object.keys(next).map(Number));
      for (const file of listedFiles) {
        if (!isVideoFile(file.name)) continue;
        const existingRecord = previousManifest.files[file.name] ?? manifestFiles[file.name];
        const currentItem = existingRecord ? next[existingRecord.id] : undefined;
        if (existingRecord || currentItem) {
          if (existingRecord) {
            const record = {
              ...existingRecord,
              sharedFileName: file.name,
              fileName: file.name,
            };
            next[record.id] = {
              ...record,
              localUri: file.uri,
              localOnly: record.localOnly ?? record.id < 0,
            };
            manifestFiles[file.name] = record;
          }
          continue;
        }

        const info = await FileSystem.getInfoAsync(file.uri);
        const sizeBytes = infoSize(info);
        const id = localMovieId(file.name, sizeBytes, usedIds);
        usedIds.add(id);
        const title = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || "Downloaded video";
        const record: SharedRecord = {
          id,
          title,
          imageUrl: "",
          sizeBytes,
          downloadedAt: Date.now(),
          localOnly: true,
          sharedFileName: file.name,
          fileName: file.name,
        };
        next[id] = { ...record, localUri: file.uri };
        manifestFiles[file.name] = record;
      }

      await writeSharedManifest(folder, listedFiles, { version: 1, files: manifestFiles });
      await persist(next);
      for (const sourceUri of sourcesToRemove) {
        try {
          await FileSystem.deleteAsync(sourceUri, { idempotent: true });
        } catch {
          // The shared copy and manifest are already saved; a leftover private copy is safe.
        }
      }
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Could not sync the shared folder.");
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [connectFolder, persist]);
  syncFunctionRef.current = syncFolder;

  useEffect(() => {
    (async () => {
      try {
        await ensureDir();
        const raw = await AsyncStorage.getItem(MANIFEST_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<number, DownloadedMovie>;
          const cleaned: Record<number, DownloadedMovie> = {};
          for (const [id, d] of Object.entries(parsed)) {
            if (d.sharedFileName) {
              cleaned[Number(id)] = d;
              continue;
            }
            const info = await FileSystem.getInfoAsync(d.localUri);
            if (info.exists) cleaned[Number(id)] = d;
          }
          downloadsRef.current = cleaned;
          setDownloads(cleaned);
          if (Object.keys(cleaned).length !== Object.keys(parsed).length) {
            await AsyncStorage.setItem(MANIFEST_KEY, JSON.stringify(cleaned));
          }
        }
      } catch { /* ignore */ }

      try {
        if (Platform.OS === "ios") {
          const documents = FileSystem.documentDirectory;
          if (documents) {
            const uri = documents.endsWith("/") ? documents : `${documents}/`;
            folderUriRef.current = uri;
            setFolderUri(uri);
          }
        } else if (Platform.OS === "android") {
          const saved = await AsyncStorage.getItem(DEVICE_FOLDER_KEY);
          if (saved) {
            await FileSystem.StorageAccessFramework.readDirectoryAsync(saved);
            folderUriRef.current = saved;
            setFolderUri(saved);
          }
        }
      } catch {
        await AsyncStorage.removeItem(DEVICE_FOLDER_KEY);
      }

      setReady(true);
      readyRef.current = true;
      if (folderUriRef.current) await syncFunctionRef.current();
    })();
  }, []);

  const startDownload = useCallback(async (movie: { id: number; title: string; imageUrl: string; videoUrl: string }) => {
    if (downloadsRef.current[movie.id]) return;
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
      const next: Record<number, DownloadedMovie> = {
        ...downloadsRef.current,
        [movie.id]: {
          id: movie.id,
          title: movie.title,
          imageUrl: movie.imageUrl,
          localUri: result.uri,
          sizeBytes: infoSize(info),
          downloadedAt: Date.now(),
        },
      };
      await persist(next);
      setProgress((p) => { const n = { ...p }; delete n[movie.id]; return n; });
      if (folderUriRef.current) void syncFolder();
    } catch (err) {
      setErrors((e) => ({ ...e, [movie.id]: err instanceof Error ? err.message : "Download failed" }));
      setProgress((p) => { const n = { ...p }; delete n[movie.id]; return n; });
    }
  }, [persist, syncFolder]);

  const remove = useCallback(async (movieId: number) => {
    const d = downloadsRef.current[movieId];
    if (d) {
      try { await FileSystem.deleteAsync(d.localUri, { idempotent: true }); } catch { /* ignore */ }
      const folder = folderUriRef.current;
      if (folder && d.sharedFileName) {
        try {
          const files = await listSharedFiles(folder);
          const shared = files.find((file) => file.name === d.sharedFileName);
          if (shared && shared.uri !== d.localUri) {
            await FileSystem.deleteAsync(shared.uri, { idempotent: true });
          }
        } catch { /* ignore */ }
      }
    }
    const next = { ...downloadsRef.current };
    delete next[movieId];
    await persist(next);
    if (folderUriRef.current) void syncFolder();
  }, [persist, syncFolder]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && folderUriRef.current) void syncFolder();
    });
    return () => subscription.remove();
  }, [syncFolder]);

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
    <DownloadsContext.Provider value={{
      ready,
      downloads,
      statusFor,
      startDownload,
      remove,
      totalBytes,
      folderReady: Boolean(folderUri),
      syncing,
      syncError,
      connectFolder,
      syncFolder,
    }}>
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
