import { eq } from "drizzle-orm";
import { db, mediaTranscodeJobsTable } from "@workspace/db";
import { isValidStoredVideoKey, sourceIdForKey } from "./wasabi";

// New jobs and immutable attempt directories leave historical HLS and MP4 copies untouched.
export const streamingJobId = (key: string) => `stream-tv:${sourceIdForKey(key)}`;
export async function streamingJobFor(key: string) {
  const [job] = await db.select().from(mediaTranscodeJobsTable)
    .where(eq(mediaTranscodeJobsTable.sourceId, streamingJobId(key))).limit(1);
  return job;
}

export async function streamingPlaybackUrl(key: string): Promise<string | null> {
  const job = await streamingJobFor(key);
  return job?.status === "ready" && job.progress === 100 ? job.playbackUrl : null;
}

export async function queueStreamingPlayback(key: string): Promise<void> {
  if (!isValidStoredVideoKey(key) || key.startsWith("playback-mp4/")) {
    throw new Error("Invalid original video source");
  }
  await db.insert(mediaTranscodeJobsTable).values({
    sourceId: streamingJobId(key),
    sourceKey: key,
    status: "pending",
    progress: 0,
    stage: "queued-streaming",
  }).onConflictDoNothing();
}
