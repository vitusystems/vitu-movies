import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomBytes } from "crypto";

const REGION = process.env.WASABI_REGION || "ap-southeast-2";
const ENDPOINT = process.env.WASABI_ENDPOINT || `https://s3.${REGION}.wasabisys.com`;
const BUCKET = process.env.WASABI_BUCKET || "";
const ACCESS_KEY = process.env.WASABI_ACCESS_KEY || "";
const SECRET_KEY = process.env.WASABI_SECRET_KEY || "";

export const isWasabiConfigured = !!(BUCKET && ACCESS_KEY && SECRET_KEY);

let _client: S3Client | null = null;
function client(): S3Client {
  if (_client) return _client;
  _client = new S3Client({
    region: REGION,
    endpoint: ENDPOINT,
    credentials: { accessKeyId: ACCESS_KEY, secretAccessKey: SECRET_KEY },
    forcePathStyle: true,
  });
  return _client;
}

export function publicUrlFor(key: string): string {
  return `${ENDPOINT.replace(/\/$/, "")}/${BUCKET}/${encodeURI(key)}`;
}

export function makeKey(prefix: string, originalName: string): string {
  const safe = originalName.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80);
  const stamp = Date.now();
  const rand = randomBytes(6).toString("hex");
  return `${prefix}/${stamp}-${rand}-${safe}`;
}

export async function presignPutUrl(opts: {
  key: string;
  contentType: string;
  expiresInSeconds?: number;
}): Promise<string> {
  if (!isWasabiConfigured) throw new Error("Wasabi not configured");
  const cmd = new PutObjectCommand({
    Bucket: BUCKET,
    Key: opts.key,
    ContentType: opts.contentType,
    ACL: "public-read",
  });
  return await getSignedUrl(client(), cmd, { expiresIn: opts.expiresInSeconds ?? 60 * 60 });
}

export async function presignDownloadUrl(publicUrl: string, title: string): Promise<string> {
  if (!isWasabiConfigured) throw new Error("Wasabi not configured");

  let fileUrl: URL;
  let endpointUrl: URL;
  try {
    fileUrl = new URL(publicUrl);
    endpointUrl = new URL(ENDPOINT);
  } catch {
    throw new Error("Video URL is invalid");
  }

  const endpointPath = endpointUrl.pathname.replace(/\/$/, "");
  const objectPrefix = `${endpointPath}/${BUCKET}/`;
  if (fileUrl.origin !== endpointUrl.origin || !fileUrl.pathname.startsWith(objectPrefix)) {
    throw new Error("Video is not stored in the configured Wasabi bucket");
  }

  let key: string;
  try {
    key = decodeURIComponent(fileUrl.pathname.slice(objectPrefix.length));
  } catch {
    throw new Error("Video URL contains an invalid object path");
  }
  if (!key) throw new Error("Video URL does not identify an object");

  const extension = key.split("/").pop()?.match(/\.([a-zA-Z0-9]{1,8})$/)?.[1] ?? "mp4";
  const safeTitle = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[_\.]+|[_\.]+$/g, "")
    .slice(0, 100) || "vitu-video";
  const filename = /\.[a-zA-Z0-9]{1,8}$/.test(safeTitle) ? safeTitle : `${safeTitle}.${extension}`;
  const command = new GetObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ResponseContentDisposition:
      `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  });

  return getSignedUrl(client(), command, { expiresIn: 12 * 60 * 60 });
}

export async function deleteObject(key: string): Promise<void> {
  if (!isWasabiConfigured) return;
  await client().send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}
