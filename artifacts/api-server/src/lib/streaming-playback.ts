import { eq } from "drizzle-orm";
import { db, mediaTranscodeJobsTable } from "@workspace/db";
import { isValidStoredVideoKey, sourceIdForKey } from "./wasabi";

// New jobs and immutable attempt directories leave historical HLS and MP4 copies untouched.
export const streamingJobId = (key: string) => `stream:${sourceIdForKey(key)}`;
let wakeWorker: () => void = () => {};
export function setStreamingWorkerWakeUp(wake: () => void): void { wakeWorker = wake; }
export function wakeStreamingWorker(): void { wakeWorker(); }

export async function queueStreamingPlayback(key: string, ownerSubAdminId?: number): Promise<void> {
  if (!isValidStoredVideoKey(key)) throw new Error("Invalid uploaded video source");
  const inserted = await db.insert(mediaTranscodeJobsTable).values({
    sourceId: streamingJobId(key), sourceKey: key, ownerSubAdminId,
    status: "pending", progress: 0, stage: "queued-streaming",
  }).onConflictDoNothing().returning({ id: mediaTranscodeJobsTable.sourceId });
  if (inserted.length) wakeWorker();
}

export async function streamingJobFor(key: string) {
  const [job] = await db.select().from(mediaTranscodeJobsTable)
    .where(eq(mediaTranscodeJobsTable.sourceId, streamingJobId(key))).limit(1);
  return job;
}

export async function streamingPlaybackUrl(key: string): Promise<string | null> {
  const job = await streamingJobFor(key);
  return job?.status === "ready" && job.progress === 100 ? job.playbackUrl : null;
}
