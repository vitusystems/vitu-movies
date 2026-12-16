export type UploadRole = "admin" | "vj";

export interface UploadedPartReceipt {
  partNumber: number;
  etag: string;
}

export interface VideoUploadRecovery {
  id: string;
  role: UploadRole;
  target: string;
  filename: string;
  contentType: string;
  size: number;
  lastModified: number;
  multipart: { key: string; uploadId: string; partSize: number } | null;
  sha256?: string;
  completedParts: UploadedPartReceipt[];
  metadata: unknown;
  createdAt: number;
  updatedAt: number;
}

const DATABASE_NAME = "vitu-video-upload-recovery";
const DATABASE_VERSION = 1;
const UPLOADS_STORE = "uploads";
const FILES_STORE = "files";

let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("This browser cannot store uploads for recovery."));
      return;
    }
    const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(UPLOADS_STORE)) {
        database.createObjectStore(UPLOADS_STORE, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(FILES_STORE)) {
        database.createObjectStore(FILES_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local upload recovery storage."));
    request.onblocked = () => reject(new Error("Close other Vitu Movies tabs to initialize upload recovery."));
  });
  databasePromise = opening.catch((error) => {
    databasePromise = null;
    throw error;
  });
  return databasePromise;
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Upload recovery storage failed."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Upload recovery storage was interrupted."));
  });
}

export async function createVideoUploadRecovery(
  recovery: VideoUploadRecovery,
  file: File,
): Promise<void> {
  await navigator.storage?.persist?.().catch(() => false);
  const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
  if (estimate?.quota !== undefined && estimate.usage !== undefined) {
    const available = estimate.quota - estimate.usage;
    if (available < file.size * 1.05) {
      throw new Error("There is not enough browser storage to protect this upload. Free storage or use a browser with more available space.");
    }
  }

  const database = await openDatabase();
  const transaction = database.transaction([UPLOADS_STORE, FILES_STORE], "readwrite");
  transaction.objectStore(UPLOADS_STORE).put(recovery);
  transaction.objectStore(FILES_STORE).put(file, recovery.id);
  await transactionDone(transaction);
}

export async function updateVideoUploadRecovery(
  id: string,
  patch: Partial<Omit<VideoUploadRecovery, "id" | "createdAt">>,
): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(UPLOADS_STORE, "readwrite");
  const store = transaction.objectStore(UPLOADS_STORE);
  const request = store.get(id);
  request.onsuccess = () => {
    const current = request.result as VideoUploadRecovery | undefined;
    if (!current) return;
    store.put({ ...current, ...patch, id, createdAt: current.createdAt, updatedAt: Date.now() });
  };
  await transactionDone(transaction);
}

export async function getVideoUploadRecovery(
  id: string,
): Promise<{ recovery: VideoUploadRecovery; file: Blob } | null> {
  const database = await openDatabase();
  const transaction = database.transaction([UPLOADS_STORE, FILES_STORE], "readonly");
  const recoveryRequest = transaction.objectStore(UPLOADS_STORE).get(id);
  const fileRequest = transaction.objectStore(FILES_STORE).get(id);
  let recovery: VideoUploadRecovery | undefined;
  let file: Blob | undefined;
  recoveryRequest.onsuccess = () => { recovery = recoveryRequest.result as VideoUploadRecovery | undefined; };
  fileRequest.onsuccess = () => { file = fileRequest.result as Blob | undefined; };
  await transactionDone(transaction);
  if (!recovery || !file) return null;
  return { recovery, file };
}

export async function listVideoUploadRecoveries(
  role?: UploadRole,
): Promise<VideoUploadRecovery[]> {
  const database = await openDatabase();
  const transaction = database.transaction(UPLOADS_STORE, "readonly");
  const request = transaction.objectStore(UPLOADS_STORE).getAll();
  let records: VideoUploadRecovery[] = [];
  request.onsuccess = () => {
    records = (request.result as VideoUploadRecovery[])
      .filter((item) => !role || item.role === role)
      .sort((a, b) => a.createdAt - b.createdAt);
  };
  await transactionDone(transaction);
  return records;
}

export async function deleteVideoUploadRecovery(id: string): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction([UPLOADS_STORE, FILES_STORE], "readwrite");
  transaction.objectStore(UPLOADS_STORE).delete(id);
  transaction.objectStore(FILES_STORE).delete(id);
  await transactionDone(transaction);
}
