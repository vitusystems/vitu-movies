const DATABASE_NAME = "vitu-device-downloads";
const DATABASE_VERSION = 1;
const HANDLE_STORE = "handles";
const DOWNLOADS_HANDLE_KEY = "downloads-folder";
let activeDirectoryHandle: DeviceDirectoryHandle | null = null;

export interface DeviceVideoFileHandle {
  kind: "file";
  name: string;
  getFile: () => Promise<File>;
  createWritable?: () => Promise<DeviceWritableFile>;
}

export interface DeviceDirectoryHandle {
  kind: "directory";
  name: string;
  entries: () => AsyncIterable<[string, DeviceVideoFileHandle | DeviceDirectoryHandle]>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<DeviceVideoFileHandle>;
  queryPermission: (options: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission: (options: { mode: "readwrite" }) => Promise<PermissionState>;
}

interface DeviceWritableFile {
  write: (data: Uint8Array) => Promise<void>;
  close: () => Promise<void>;
  abort?: () => Promise<void>;
}

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: (options: {
    id?: string;
    mode?: "read" | "readwrite";
    startIn?: "downloads";
  }) => Promise<DeviceDirectoryHandle>;
}

export interface DeviceVideo {
  id: string;
  name: string;
  file: File;
}

function openHandleDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(HANDLE_STORE)) {
        request.result.createObjectStore(HANDLE_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not access browser folder settings."));
  });
}

async function saveDirectoryHandle(handle: DeviceDirectoryHandle): Promise<void> {
  const database = await openHandleDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(HANDLE_STORE, "readwrite");
    transaction.objectStore(HANDLE_STORE).put(handle, DOWNLOADS_HANDLE_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not remember the selected folder."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not remember the selected folder."));
  }).finally(() => database.close());
}

async function readDirectoryHandle(): Promise<DeviceDirectoryHandle | null> {
  const database = await openHandleDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(HANDLE_STORE, "readonly");
    const request = transaction.objectStore(HANDLE_STORE).get(DOWNLOADS_HANDLE_KEY);
    request.onsuccess = () => resolve((request.result as DeviceDirectoryHandle | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error("Could not read the saved folder."));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => database.close();
    transaction.onabort = () => database.close();
  });
}

export function supportsDeviceFolderAccess(): boolean {
  return typeof (window as WindowWithDirectoryPicker).showDirectoryPicker === "function";
}

export async function chooseDeviceDownloadsFolder(): Promise<DeviceDirectoryHandle> {
  const picker = (window as WindowWithDirectoryPicker).showDirectoryPicker;
  if (!picker) throw new Error("This browser cannot connect to a folder. Import downloaded files instead.");

  const handle = await picker.call(window, {
    id: "vitu-movies-downloads",
    mode: "readwrite",
    startIn: "downloads",
  });
  const permission = await handle.requestPermission({ mode: "readwrite" });
  if (permission !== "granted") throw new Error("Folder access was not granted.");
  activeDirectoryHandle = handle;
  try {
    await saveDirectoryHandle(handle);
  } catch {
    // Keep the chosen folder usable for this session if handle persistence is unavailable.
  }
  return handle;
}

export async function getDeviceDownloadsFolder(
  requestPermission = false,
): Promise<DeviceDirectoryHandle | null> {
  try {
    const handle = activeDirectoryHandle ?? await readDirectoryHandle();
    if (!handle) return null;
    const permission = requestPermission
      ? await handle.requestPermission({ mode: "readwrite" })
      : await handle.queryPermission({ mode: "readwrite" });
    return permission === "granted" ? handle : null;
  } catch {
    return null;
  }
}

export async function listDeviceVideos(handle: DeviceDirectoryHandle): Promise<DeviceVideo[]> {
  const videos: DeviceVideo[] = [];
  for await (const [name, entry] of handle.entries()) {
    if (entry.kind !== "file" || !/\.(mp4|m4v|mov|mkv|webm|avi)$/i.test(name)) continue;
    const file = await entry.getFile();
    videos.push({
      id: `${name}:${file.lastModified}:${file.size}`,
      name,
      file,
    });
  }
  return videos.sort((a, b) => b.file.lastModified - a.file.lastModified);
}

export function createDownloadFilename(title: string, sourceUrl: string): string {
  let extension = "mp4";
  try {
    extension = new URL(sourceUrl).pathname.match(/\.([a-zA-Z0-9]{1,8})$/)?.[1]?.toLowerCase() ?? "mp4";
  } catch {
    // Keep the default MP4 extension when a source URL cannot be parsed.
  }
  const safeTitle = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[_\.]+|[_\.]+$/g, "")
    .slice(0, 100) || "vitu-video";
  return /\.[a-zA-Z0-9]{1,8}$/.test(safeTitle) ? safeTitle : `${safeTitle}.${extension}`;
}

export async function saveVideoToDeviceFolder(
  downloadUrl: string,
  title: string,
  sourceUrl: string,
): Promise<boolean> {
  const handle = await getDeviceDownloadsFolder(true);
  if (!handle || !handle.getFileHandle) return false;

  const response = await fetch(downloadUrl);
  if (!response.ok) throw new Error(`Video download failed (${response.status}).`);
  if (!response.body) throw new Error("The browser could not stream this video into the selected folder.");

  const filename = createDownloadFilename(title, sourceUrl);
  const fileHandle = await handle.getFileHandle(filename, { create: true });
  if (!fileHandle.createWritable) return false;

  const writable = await fileHandle.createWritable();
  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      await writable.write(value);
    }
    await writable.close();
    window.dispatchEvent(new CustomEvent("vitu-device-downloads-updated"));
    return true;
  } catch (error) {
    try {
      await writable.abort?.();
    } catch {
      // The original file is left untouched if the browser can abort the write.
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}
