import { and, eq, like } from "drizzle-orm";
import { db, pool, mediaTranscodeJobsTable } from "@workspace/db";
import { discoverMoviePlaybackCopies, runOneMp4Job, stopMp4PlaybackWorker } from "./lib/mp4-worker";
import { queueMp4PlaybackCopy } from "./lib/mp4-playback";
import { isValidStoredVideoKey, keyFromPublicUrl } from "./lib/wasabi";
import { logger } from "./lib/logger";
import { Mp4RunnerLifecycle } from "./lib/mp4-runner-lifecycle";

const runner = new Mp4RunnerLifecycle(stopMp4PlaybackWorker);
let shutdownTask = Promise.resolve();
const shutdown = () => {
  if (runner.stopping) return;
  shutdownTask = runner.stop().catch((error) => {
    logger.error({ err: error }, "MP4 preparation shutdown failed");
    process.exitCode = 1;
  });
};
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);

// A maintenance runner for one-time preparation and recovery. It never edits production DB data.
async function main() {
  if (runner.stopping) return;
  const args = process.argv.slice(2);
  if (args.includes("--status")) {
    const jobs = await db.select({
      sourceId: mediaTranscodeJobsTable.sourceId,
      status: mediaTranscodeJobsTable.status,
      stage: mediaTranscodeJobsTable.stage,
      progress: mediaTranscodeJobsTable.progress,
      error: mediaTranscodeJobsTable.error,
    }).from(mediaTranscodeJobsTable).where(like(mediaTranscodeJobsTable.sourceId, "mp4:%"));
    logger.info({ jobs }, "MP4 preparation status");
    return;
  }
  const catalogIndex = args.indexOf("--catalog");
  const movieIndex = args.indexOf("--movie-id");
  if (catalogIndex >= 0) {
    const base = args[catalogIndex + 1];
    if (!base || !base.startsWith("https://")) throw new Error("--catalog requires an HTTPS app URL");
    const response = await fetch(`${base.replace(/\/$/, "")}/api/movies?limit=1000`, { signal: runner.signal });
    if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
    const data = await response.json() as {
      movies: { id: number; videoUrl: string; seasons?: { episodes: { url: string }[] }[] }[];
    };
    for (const movie of data.movies) {
      if (movieIndex >= 0 && movie.id !== Number(args[movieIndex + 1])) continue;
      for (const url of [movie.videoUrl, ...(movie.seasons ?? []).flatMap((s) => s.episodes.map((e) => e.url))]) {
        if (runner.stopping) return;
        const key = keyFromPublicUrl(url);
        if (key && isValidStoredVideoKey(key)) await queueMp4PlaybackCopy(key);
      }
    }
  } else {
    await discoverMoviePlaybackCopies();
  }
  if (runner.stopping) return;
  if (args.includes("--retry-failed")) {
    await db.update(mediaTranscodeJobsTable).set({
      status: "pending", stage: "queued-mp4", progress: 0, error: null,
      playbackUrl: null, leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date(),
    }).where(and(like(mediaTranscodeJobsTable.sourceId, "mp4:%"), eq(mediaTranscodeJobsTable.status, "failed")));
  }
  logger.info("MP4 playback sources queued");
  if (!args.includes("--enqueue-only")) {
    await runner.drain(runOneMp4Job);
  }
}

main().catch((error) => {
  if (runner.stopping) return;
  logger.error({ err: error }, "MP4 preparation runner failed");
  process.exitCode = 1;
}).finally(async () => {
  await shutdownTask;
  await pool.end();
});
