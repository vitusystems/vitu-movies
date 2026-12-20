import {
  BufferJSON,
  DisconnectReason,
  initAuthCreds,
  makeWASocket,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataSet,
  type SignalDataTypeMap,
  type SignalKeyStore,
  type WASocket,
} from "@whiskeysockets/baileys";
import QRCode from "qrcode";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db, whatsappAuthStateTable } from "@workspace/db";
import { logger } from "./logger";

export type WhatsAppConnectionStatus = {
  state: "disconnected" | "connecting" | "qr" | "connected";
  accountPhone: string | null;
  qrDataUrl: string | null;
  error: string | null;
};

let socket: WASocket | null = null;
let status: WhatsAppConnectionStatus["state"] = "disconnected";
let accountPhone: string | null = null;
let qrValue: string | null = null;
let connectionError: string | null = null;
let startPromise: Promise<void> | null = null;
let reconnectTimer: NodeJS.Timeout | null = null;
let reconnectAttempt = 0;
let shuttingDown = false;
let authStateWrites: Promise<void> = Promise.resolve();
let manualDisconnectPromise: Promise<void> | null = null;

function enqueueAuthStateWrite(operation: () => Promise<void>): Promise<void> {
  const write = authStateWrites.then(operation);
  authStateWrites = write.catch((err) => {
    logger.error({ err }, "Could not persist WhatsApp authentication state");
  });
  return write;
}

function encryptionKey(): Buffer {
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) throw new Error("SESSION_SECRET is required to protect the WhatsApp login session");
  return createHash("sha256").update("vitu-whatsapp-auth-v1\0").update(sessionSecret).digest();
}

function encrypt(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(value, BufferJSON.replacer), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

function decrypt<T>(value: string): T {
  const [encodedIv, encodedTag, encodedCiphertext] = value.split(".");
  if (!encodedIv || !encodedTag || !encodedCiphertext) throw new Error("Stored WhatsApp session data is malformed");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(encodedIv, "base64url"));
  decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
  return JSON.parse(plaintext, BufferJSON.reviver) as T;
}

async function saveEncryptedState(key: string, value: unknown): Promise<void> {
  const encryptedValue = encrypt(value);
  await enqueueAuthStateWrite(async () => {
    await db.insert(whatsappAuthStateTable).values({ key, encryptedValue }).onConflictDoUpdate({
      target: whatsappAuthStateTable.key,
      set: { encryptedValue, updatedAt: new Date() },
    });
  });
}

async function clearEncryptedState(): Promise<void> {
  await enqueueAuthStateWrite(async () => {
    await db.delete(whatsappAuthStateTable);
  });
}

async function createAuthenticationState(): Promise<AuthenticationState> {
  const [storedCreds] = await db.select({ encryptedValue: whatsappAuthStateTable.encryptedValue })
    .from(whatsappAuthStateTable)
    .where(eq(whatsappAuthStateTable.key, "creds"))
    .limit(1);
  const creds = storedCreds
    ? decrypt<AuthenticationCreds>(storedCreds.encryptedValue)
    : initAuthCreds();
  if (!storedCreds) await saveEncryptedState("creds", creds);

  const keys: SignalKeyStore = {
    async get<T extends keyof SignalDataTypeMap>(type: T, ids: string[]) {
      if (ids.length === 0) return {};
      const storageKeys = ids.map((id) => `${type}:${id}`);
      const rows = await db.select({
        key: whatsappAuthStateTable.key,
        encryptedValue: whatsappAuthStateTable.encryptedValue,
      }).from(whatsappAuthStateTable).where(inArray(whatsappAuthStateTable.key, storageKeys));
      const values: Record<string, SignalDataTypeMap[T]> = {};
      for (const row of rows) {
        const id = row.key.slice(type.length + 1);
        values[id] = decrypt<SignalDataTypeMap[T]>(row.encryptedValue);
      }
      return values;
    },
    async set(data: SignalDataSet) {
      const operations: Promise<unknown>[] = [];
      for (const [type, entries] of Object.entries(data) as [string, Record<string, unknown | null>][]) {
        for (const [id, value] of Object.entries(entries)) {
          const key = `${type}:${id}`;
          if (value === null) {
            operations.push(enqueueAuthStateWrite(async () => {
              await db.delete(whatsappAuthStateTable).where(eq(whatsappAuthStateTable.key, key));
            }));
          } else {
            operations.push(saveEncryptedState(key, value));
          }
        }
      }
      await Promise.all(operations);
    },
    async clear() {
      await clearEncryptedState();
    },
  };

  return { creds, keys };
}

function phoneFromCreds(creds: AuthenticationCreds): string | null {
  const id = creds.me?.id;
  if (!id) return null;
  const phone = id.split("@")[0]?.split(":")[0];
  return phone && /^\d{7,15}$/.test(phone) ? `+${phone}` : null;
}

function handleSocketClose(lastDisconnect: unknown): void {
  const error = lastDisconnect && typeof lastDisconnect === "object"
    ? (lastDisconnect as { error?: { output?: { statusCode?: number } } }).error
    : undefined;
  const statusCode = error?.output?.statusCode;
  socket = null;
  qrValue = null;
  if (statusCode === DisconnectReason.loggedOut) {
    status = "disconnected";
    accountPhone = null;
    reconnectAttempt = 0;
    void clearEncryptedState().catch((err) => logger.error({ err }, "Failed to clear logged-out WhatsApp session"));
    return;
  }

  if (shuttingDown) {
    status = "disconnected";
    return;
  }
  status = "connecting";
  connectionError = "WhatsApp disconnected. Vitu will retry the connection.";
  scheduleReconnect();
}

function scheduleReconnect(): void {
  if (shuttingDown || reconnectTimer) return;
  status = "connecting";
  const delay = Math.min(5_000 * (2 ** reconnectAttempt), 5 * 60_000);
  reconnectAttempt += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void startWhatsAppConnection().catch((err) => {
      logger.error({ err }, "WhatsApp reconnection failed");
      scheduleReconnect();
    });
  }, delay);
  reconnectTimer.unref();
}

export async function startWhatsAppConnection(): Promise<void> {
  if (manualDisconnectPromise) {
    throw new Error("WhatsApp disconnect is still in progress.");
  }
  if (startPromise) return startPromise;
  if (socket && (status === "connecting" || status === "qr" || status === "connected")) return;

  startPromise = (async () => {
    shuttingDown = false;
    connectionError = null;
    status = "connecting";
    encryptionKey();
    const auth: AuthenticationState = await createAuthenticationState();
    const nextSocket = makeWASocket({
      auth,
      logger: logger.child({ component: "whatsapp-session" }),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: true,
    });
    socket = nextSocket;

    nextSocket.ev.on("creds.update", (update) => {
      Object.assign(auth.creds, update);
      void saveEncryptedState("creds", auth.creds).catch((err) => {
        logger.error({ err }, "Failed to persist encrypted WhatsApp credentials");
      });
    });

    nextSocket.ev.on("connection.update", ({ connection, qr, lastDisconnect }) => {
      if (qr) {
        qrValue = qr;
        status = "qr";
      }
      if (connection === "open") {
        qrValue = null;
        status = "connected";
        accountPhone = phoneFromCreds(auth.creds);
        connectionError = null;
        reconnectAttempt = 0;
        logger.info("WhatsApp sender connected");
      } else if (connection === "close") {
        handleSocketClose(lastDisconnect);
      } else if (connection === "connecting") {
        status = qrValue ? "qr" : "connecting";
      }
    });
  })();

  try {
    await startPromise;
  } catch (err) {
    socket = null;
    status = "disconnected";
    connectionError = "WhatsApp could not start. Check server logs and try again.";
    await authStateWrites;
    throw err;
  } finally {
    startPromise = null;
  }
}

export async function getWhatsAppConnectionStatus(): Promise<WhatsAppConnectionStatus> {
  return {
    state: status,
    accountPhone,
    qrDataUrl: qrValue ? await QRCode.toDataURL(qrValue, { width: 280, margin: 2 }) : null,
    error: connectionError,
  };
}

export function getWhatsAppSocket(): WASocket | null {
  return status === "connected" ? socket : null;
}

export async function restoreWhatsAppConnection(): Promise<void> {
  const [storedCreds] = await db.select({ encryptedValue: whatsappAuthStateTable.encryptedValue })
    .from(whatsappAuthStateTable)
    .where(eq(whatsappAuthStateTable.key, "creds"))
    .limit(1);
  if (!storedCreds) return;

  try {
    const creds = decrypt<AuthenticationCreds>(storedCreds.encryptedValue);
    if (creds.registered) {
      void startWhatsAppConnection().catch((err) => {
        logger.error({ err }, "Could not restore WhatsApp sender session");
        connectionError = "Saved WhatsApp connection failed. Vitu will retry automatically.";
        scheduleReconnect();
      });
    }
  } catch (err) {
    logger.error({ err }, "Stored WhatsApp session could not be opened");
    connectionError = "Saved WhatsApp login could not be read. Pair the account again.";
  }
}

export async function stopWhatsAppConnection(): Promise<void> {
  shuttingDown = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  const currentSocket = socket;
  socket = null;
  qrValue = null;
  accountPhone = null;
  status = "disconnected";
  if (currentSocket) await currentSocket.end(undefined);
  await authStateWrites;
}

/**
 * Log the linked phone out and remove the saved session.
 * Unlike process shutdown, an admin disconnect must not restore on restart.
 */
export async function disconnectWhatsAppConnection(): Promise<void> {
  if (manualDisconnectPromise) return manualDisconnectPromise;

  manualDisconnectPromise = (async () => {
    shuttingDown = true;
    if (startPromise) {
      await startPromise.catch(() => undefined);
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    const currentSocket = socket;
    socket = null;
    qrValue = null;
    accountPhone = null;
    connectionError = null;
    status = "disconnected";
    reconnectAttempt = 0;

    if (currentSocket) {
      try {
        await currentSocket.logout();
      } catch (err) {
        logger.warn({ err }, "WhatsApp logout failed; closing the local socket");
        currentSocket.end(undefined);
      }
    }

    await authStateWrites;
    await clearEncryptedState();
    logger.info("Admin disconnected the WhatsApp sender");
  })();

  try {
    await manualDisconnectPromise;
  } finally {
    manualDisconnectPromise = null;
  }
}
