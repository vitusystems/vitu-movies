import { eq } from "drizzle-orm";
import { db, mediaTranscodeJobsTable } from "@workspace/db";
import { sourceIdForKey } from "./wasabi";

// New jobs and immutable attempt directories leave historical HLS and MP4 copies untouched.
export const streamingJobId = (key: string) => `stream:${sourceIdForKey(key)}`;
export async function streamingJobFor(key: string) {
  const [job] = await db.select().from(mediaTranscodeJobsTable)
    .where(eq(mediaTranscodeJobsTable.sourceId, streamingJobId(key))).limit(1);
  return job;
}

export async function streamingPlaybackUrl(key: string): Promise<string | null> {
  const job = await streamingJobFor(key);
  return job?.status === "ready" && job.progress === 100 ? job.playbackUrl : null;
}
