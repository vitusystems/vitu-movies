import { and, eq, inArray } from "drizzle-orm";
import { db, moviesTable, mediaTranscodeJobsTable, seasonsSchema } from "@workspace/db";
import type { AdminListMoviesResponse } from "@workspace/api-zod";
import { mp4JobId, invalidateMp4Readiness } from "./mp4-playback";
import { isValidStoredVideoKey, keyFromPublicUrl } from "./wasabi";
import { safeMediaDiagnostic } from "./mp4-converter";

type Movie = Pick<typeof moviesTable.$inferSelect, "id" | "videoUrl" | "seasons">;
type Mp4Preparation = (typeof AdminListMoviesResponse)["_output"]["movies"][number]["mp4Preparation"];
type Mp4VideoPreparation = Mp4Preparation["videos"][number];

function movieSources(movie: Movie) {
  const seasons = seasonsSchema.safeParse(movie.seasons);
  return [
    { label: "Movie video", url: movie.videoUrl },
    ...(seasons.success ? seasons.data.flatMap((s) => s.episodes.map((e) => ({
      label: `S${s.season} E${e.ep}: ${e.title}`, url: e.url,
    }))) : []),
  ].filter((source) => source.url.trim()).map((source) => {
    const key = keyFromPublicUrl(source.url);
    return { ...source, key, managed: Boolean(key && isValidStoredVideoKey(key) && !key.startsWith("playback-mp4/")) };
  });
}

/** One job lookup per dashboard page; never reads or exposes historical HLS jobs. */
export async function getMovieMp4Preparations(movies: Movie[]): Promise<Map<number, Mp4Preparation>> {
  const sources = movies.map((movie) => ({ movie, sources: movieSources(movie) }));
  const ids = [...new Set(sources.flatMap((entry) =>
    entry.sources.filter((s) => s.managed).map((s) => mp4JobId(s.key!))))];
  const jobs = ids.length ? await db.select().from(mediaTranscodeJobsTable)
    .where(inArray(mediaTranscodeJobsTable.sourceId, ids)) : [];
  const byId = new Map(jobs.map((job) => [job.sourceId, job]));
  return new Map(sources.map(({ movie, sources }) => {
    const videos: Mp4VideoPreparation[] = sources.map((source) => {
      const job = source.managed ? byId.get(mp4JobId(source.key!)) : undefined;
      const status = source.managed ? job?.status ?? "missing" : source.key ? "missing" : "external";
      return {
        label: source.label, status,
        progress: status === "ready" ? 100 : Math.max(0, Math.min(100, job?.progress ?? 0)),
        stage: job?.stage ?? (status === "external" ? "External video (not managed)" : "Awaiting MP4 job"),
        error: job?.error ? safeMediaDiagnostic(job.error) : null,
      };
    });
    return [movie.id, {
      total: videos.filter((v) => v.status !== "external").length,
      ready: videos.filter((v) => v.status === "ready").length,
      failed: videos.filter((v) => v.status === "failed").length,
      active: videos.filter((v) => v.status === "pending" || v.status === "processing").length,
      videos,
    }];
  }));
}

/** Caller supplies a movie selected under its authorization boundary, not a client source key. */
export async function retryFailedMovieMp4(movie: Movie): Promise<number> {
  const keys = [...new Set(movieSources(movie).filter((s) => s.managed).map((s) => s.key!))];
  if (!keys.length) return 0;
  const rows = await db.update(mediaTranscodeJobsTable).set({
    status: "pending", stage: "queued-mp4", progress: 0, error: null,
    playbackUrl: null, leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date(),
  }).where(and(
    inArray(mediaTranscodeJobsTable.sourceId, keys.map(mp4JobId)),
    eq(mediaTranscodeJobsTable.status, "failed"),
  )).returning({ sourceKey: mediaTranscodeJobsTable.sourceKey });
  for (const row of rows) if (row.sourceKey) invalidateMp4Readiness(row.sourceKey);
  return rows.length;
}
