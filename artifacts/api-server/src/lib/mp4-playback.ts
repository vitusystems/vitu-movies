import { db, mediaTranscodeJobsTable } from "@workspace/db";
import { headObject, isValidStoredVideoKey, sourceIdForKey } from "./wasabi";

// A separate namespace prevents changing or reclaiming any historical HLS job.
export const MP4_JOB_PREFIX = "mp4:";
export const mp4JobId = (key: string) => `${MP4_JOB_PREFIX}${sourceIdForKey(key)}`;
export const mp4ObjectKey = (key: string) => `playback-mp4/${sourceIdForKey(key)}/video.mp4`;
const readyCache = new Map<string, { ready: boolean; expiresAt: number }>();

export function invalidateMp4Readiness(key: string): void {
  readyCache.delete(key);
}

export async function hasMp4PlaybackCopy(key: string): Promise<boolean> {
  const cached = readyCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.ready;
  let ready = false;
  try {
    const object = await headObject(mp4ObjectKey(key));
    ready = Boolean(object.ContentLength && object.ContentType?.startsWith("video/mp4"));
  } catch (error) {
    const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (e.$metadata?.httpStatusCode !== 404 && e.name !== "NotFound" && e.name !== "NoSuchKey") throw error;
  }
  if (readyCache.size > 2000) readyCache.clear();
  readyCache.set(key, { ready, expiresAt: Date.now() + (ready ? 300_000 : 10_000) });
  return ready;
}

export async function queueMp4PlaybackCopy(key: string): Promise<void> {
  if (!isValidStoredVideoKey(key) || key.startsWith("playback-mp4/")) {
    throw new Error("Invalid original video source");
  }
  await db.insert(mediaTranscodeJobsTable).values({
    sourceId: mp4JobId(key),
    sourceKey: key,
    status: "pending",
    stage: "queued-mp4",
  }).onConflictDoNothing();
}
