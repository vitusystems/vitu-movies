import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  type CompletedPart,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomBytes } from "crypto";
import { createHash } from "node:crypto";
import type { Readable } from "node:stream";
import { open, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";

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

/** Return a bucket key only for URLs belonging to this configured Wasabi bucket. */
export function keyFromPublicUrl(publicUrl: string): string | null {
  let fileUrl: URL;
  let endpointUrl: URL;
  try {
    fileUrl = new URL(publicUrl);
    endpointUrl = new URL(ENDPOINT);
  } catch {
    return null;
  }
  const prefix = `${endpointUrl.pathname.replace(/\/$/, "")}/${BUCKET}/`;
  if (fileUrl.origin !== endpointUrl.origin || !fileUrl.pathname.startsWith(prefix)) return null;
  try {
    const key = decodeURIComponent(fileUrl.pathname.slice(prefix.length));
    return key || null;
  } catch {
    return null;
  }
}

export function isValidVideoKey(key: string): boolean {
  return key.startsWith("videos/")
    && key.length > "videos/".length
    && !key.includes("..")
    && !key.includes("\\")
    && !key.split("/").some((part) => !part);
}

const STORED_VIDEO_EXTENSION = /\.(?:3g2|3gp|asf|avi|f4v|flv|m2v|m2ts|m4v|mkv|mov|mp4|mpeg|mpg|mts|mxf|ogv|rm|rmvb|ts|vob|webm|wmv)$/i;

/** Accept current videos/ uploads and older video objects stored at the bucket root. */
export function isValidStoredVideoKey(key: string): boolean {
  if (
    !key
    || key.length > 1024
    || key.startsWith("/")
    || key.includes("..")
    || key.includes("\\")
    || key.includes("\0")
  ) {
    return false;
  }
  const parts = key.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return false;
  if (parts[0] === "images" || parts[0] === "hls") return false;
  return STORED_VIDEO_EXTENSION.test(parts.at(-1) ?? "");
}

/** MP4 uploads are browser-playable originals and do not need a derivative. */
export function isBrowserPlayableMp4Key(key: string): boolean {
  return /\.(?:mp4|m4v)$/i.test(key);
}

export function isValidImageKey(key: string): boolean {
  return key.startsWith("images/")
    && key.length > "images/".length
    && !key.includes("..")
    && !key.includes("\\")
    && !key.split("/").some((part) => !part);
}

export function sourceIdForKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export async function headObject(key: string, signal?: AbortSignal) {
  if (!isWasabiConfigured) throw new Error("Wasabi not configured");
  return client().send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }), {
    abortSignal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(30_000)]),
  });
}

function safeVideoFilename(originalName: string): string {
  return originalName.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80);
}

async function sha256ForStoredVideo(key: string): Promise<string> {
  const { body } = await getObject(key, AbortSignal.timeout(30 * 60 * 1000));
  const hash = createHash("sha256");
  for await (const chunk of body) {
    hash.update(chunk as Buffer);
  }
  return hash.digest("hex");
}

export async function findHashIndexedVideoDuplicate(
  sha256: string,
  size: number,
): Promise<{ key: string; publicUrl: string; size: number } | null> {
  let continuationToken: string | undefined;
  do {
    const page = await client().send(new ListObjectsV2Command({
      Bucket: BUCKET,
      Prefix: `videos/by-hash/${sha256}/`,
      ContinuationToken: continuationToken,
      MaxKeys: 100,
    }));
    const match = page.Contents?.find((object) => object.Key && object.Size === size);
    if (match?.Key) {
      return { key: match.Key, publicUrl: publicUrlFor(match.Key), size };
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
  return null;
}

/** Find exact duplicates from hash-indexed uploads and legacy same-name/size uploads. */
export async function findVideoDuplicate(
  sha256: string,
  size: number,
  originalName: string,
): Promise<{ key: string; publicUrl: string; size: number } | null> {
  if (!isWasabiConfigured) throw new Error("Wasabi not configured");

  const indexedDuplicate = await findHashIndexedVideoDuplicate(sha256, size);
  if (indexedDuplicate) return indexedDuplicate;

  const safeName = safeVideoFilename(originalName);
  if (!safeName) return null;
  let continuationToken: string | undefined;
  do {
    const page = await client().send(new ListObjectsV2Command({
      Bucket: BUCKET,
      Prefix: "videos/",
      ContinuationToken: continuationToken,
      MaxKeys: 1000,
    }));
    const candidates = (page.Contents ?? []).filter((object) =>
      object.Key
      && !object.Key.startsWith("videos/by-hash/")
      && object.Size === size
      && object.Key.endsWith(`-${safeName}`),
    );
    for (const candidate of candidates) {
      if (!candidate.Key) continue;
      if (await sha256ForStoredVideo(candidate.Key) === sha256) {
        return { key: candidate.Key, publicUrl: publicUrlFor(candidate.Key), size };
      }
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);

  return null;
}

export async function getObject(
  key: string,
  abortSignal?: AbortSignal,
  range?: string,
): Promise<{ body: Readable; contentType?: string; contentLength?: number; contentRange?: string }> {
  if (!isWasabiConfigured) throw new Error("Wasabi not configured");
  const result = await client().send(
    new GetObjectCommand({ Bucket: BUCKET, Key: key, Range: range }),
    abortSignal ? { abortSignal } : undefined,
  );
  if (!result.Body) throw new Error("Object has no body");
  return {
    body: result.Body as Readable,
    contentType: result.ContentType,
    contentLength: result.ContentLength,
    contentRange: result.ContentRange,
  };
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  if (!isWasabiConfigured) throw new Error("Wasabi not configured");
  await client().send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: body,
    ContentType: contentType,
  }));
}

/** Stream private HLS assets with bounded memory and a finite per-chunk timeout. */
export async function putObjectFile(
  key: string, path: string, contentType: string, signal: AbortSignal,
): Promise<void> {
  if (!/^streaming-hls\/[a-f0-9]{64}\/[a-f0-9-]{36}\/(?:index\.m3u8|segment-\d{5}\.ts)$/.test(key)) {
    throw new Error("Invalid streaming destination");
  }
  const { size } = await stat(path);
  if (!size) throw new Error("Streaming asset is empty");
  const body = createReadStream(path);
  try {
    await client().send(new PutObjectCommand({
      Bucket: BUCKET, Key: key, Body: body, ContentLength: size, ContentType: contentType,
    }), { abortSignal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]) });
  } finally { body.destroy(); }
}

export async function deleteStreamingAssets(keys: string[]): Promise<void> {
  if (keys.some((key) => !/^streaming-hls\/[a-f0-9]{64}\/[a-f0-9-]{36}\/(?:index\.m3u8|segment-\d{5}\.ts)$/.test(key))) {
    throw new Error("Invalid streaming cleanup destination");
  }
  for (let offset = 0; offset < keys.length; offset += 1000) {
    const result = await client().send(new DeleteObjectsCommand({
      Bucket: BUCKET, Delete: { Objects: keys.slice(offset, offset + 1000).map((Key) => ({ Key })), Quiet: true },
    }), { abortSignal: AbortSignal.timeout(10_000) });
    if (result.Errors?.length) throw new Error("Some incomplete streaming assets could not be cleaned up");
  }
}

/** Private, short-lived read access for the compatibility-copy worker. Never log this URL. */
export async function presignReadObject(key: string): Promise<string> {
  return getSignedUrl(client(), new GetObjectCommand({ Bucket: BUCKET, Key: key }), {
    expiresIn: 24 * 60 * 60,
  });
}

/** Upload a completed playback copy with bounded memory; originals are never overwritten. */
export async function uploadPlaybackFile(
  key: string,
  filePath: string,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
): Promise<void> {
  if (!/^playback-mp4\/[a-f0-9]{64}\/video\.mp4$/.test(key)) {
    throw new Error("Invalid playback-copy destination");
  }
  const { size } = await stat(filePath);
  if (!size) throw new Error("Playback copy is empty");
  const uploadId = await createMultipartUpload(key, "video/mp4");
  const file = await open(filePath, "r");
  const parts: CompletedPart[] = [];
  const partSize = multipartVideoPartSizeForFile(size);
  try {
    for (let position = 0; position < size; position += partSize) {
      signal.throwIfAborted();
      const buffer = Buffer.allocUnsafe(Math.min(partSize, size - position));
      let filled = 0;
      while (filled < buffer.length) {
        const { bytesRead } = await file.read(buffer, filled, buffer.length - filled, position + filled);
        if (!bytesRead) throw new Error("Unexpected end of playback copy");
        filled += bytesRead;
      }
      const partNumber = parts.length + 1;
      const result = await client().send(new UploadPartCommand({
        Bucket: BUCKET, Key: key, UploadId: uploadId, PartNumber: partNumber, Body: buffer,
      }), { abortSignal: signal });
      if (!result.ETag) throw new Error("Playback upload part has no ETag");
      parts.push({ PartNumber: partNumber, ETag: result.ETag });
      onProgress(Math.round(((position + buffer.length) / size) * 100));
    }
    signal.throwIfAborted();
    await completeMultipartUpload(key, uploadId, parts);
  } catch (error) {
    await abortMultipartUpload(key, uploadId).catch(() => {});
    throw error;
  } finally {
    await file.close();
  }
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

export const MULTIPART_VIDEO_PART_SIZE = 8 * 1024 * 1024;
export const LEGACY_MULTIPART_VIDEO_PART_SIZE = 32 * 1024 * 1024;
const MULTIPART_VIDEO_MAX_PARTS = 1200;

export function multipartVideoPartSizeForFile(
  fileSize: number,
  minimumPartSize = MULTIPART_VIDEO_PART_SIZE,
): number {
  return Math.max(minimumPartSize, Math.ceil(fileSize / MULTIPART_VIDEO_MAX_PARTS));
}

export async function createMultipartUpload(key: string, contentType: string): Promise<string> {
  if (!isWasabiConfigured) throw new Error("Wasabi not configured");
  const result = await client().send(new CreateMultipartUploadCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: contentType,
    ACL: "public-read",
  }));
  if (!result.UploadId) throw new Error("Wasabi did not return a multipart upload ID");
  return result.UploadId;
}

export async function presignUploadPartUrl(
  key: string,
  uploadId: string,
  partNumber: number,
): Promise<string> {
  if (!isWasabiConfigured) throw new Error("Wasabi not configured");
  return getSignedUrl(
    client(),
    new UploadPartCommand({ Bucket: BUCKET, Key: key, UploadId: uploadId, PartNumber: partNumber }),
    { expiresIn: 60 * 60 },
  );
}

export async function completeMultipartUpload(
  key: string,
  uploadId: string,
  parts: CompletedPart[],
): Promise<void> {
  if (!isWasabiConfigured) throw new Error("Wasabi not configured");
  await client().send(new CompleteMultipartUploadCommand({
    Bucket: BUCKET,
    Key: key,
    UploadId: uploadId,
    MultipartUpload: { Parts: parts },
  }));
}

export async function abortMultipartUpload(key: string, uploadId: string): Promise<void> {
  if (!isWasabiConfigured) throw new Error("Wasabi not configured");
  await client().send(new AbortMultipartUploadCommand({
    Bucket: BUCKET,
    Key: key,
    UploadId: uploadId,
  }));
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

/** Fresh inline source URL for a movie response; never store this expiring link in movie metadata. */
export async function presignPlaybackUrl(publicUrl: string, expiresInSeconds = 24 * 60 * 60): Promise<string> {
  if (!isWasabiConfigured) throw new Error("Wasabi not configured");
  const key = keyFromPublicUrl(publicUrl);
  if (!key || !isValidStoredVideoKey(key)) throw new Error("Video is not stored in the configured Wasabi bucket");
  return getSignedUrl(client(), new GetObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ResponseContentDisposition: "inline",
  }), { expiresIn: Math.max(60, Math.min(7 * 24 * 60 * 60, expiresInSeconds)) });
}

export async function deleteObject(key: string): Promise<void> {
  if (!isWasabiConfigured) return;
  await client().send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}
