import { db, movieWatchSessionsTable, moviesTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";

export const VJ_PAYOUT_RATE_UGX = 120_000;
export const VJ_PAYOUT_INTERVAL_SECONDS = 1_000 * 60 * 60;
export const VJ_PAYOUT_INTERVAL_HOURS = 1_000;

export interface VjMovieWatchStats {
  watchSeconds: number;
  watchHours: number;
  earningsUgx: number;
}

export interface VjWatchStats extends VjMovieWatchStats {
  byMovieId: Map<number, VjMovieWatchStats>;
}

export function payoutFromVideoWatchSeconds(watchSeconds: number): number {
  return Math.floor(Math.max(0, watchSeconds) / VJ_PAYOUT_INTERVAL_SECONDS) * VJ_PAYOUT_RATE_UGX;
}

function roundedWatchHours(watchSeconds: number): number {
  return Math.round((watchSeconds / 3600) * 100) / 100;
}

export async function getVjWatchStats(subAdminId: number): Promise<VjWatchStats> {
  const mediaRows = await db
    .select({
      movieId: movieWatchSessionsTable.movieId,
      mediaKey: movieWatchSessionsTable.mediaKey,
      watchSeconds: sql<number>`coalesce(sum(${movieWatchSessionsTable.watchedSeconds}), 0)`,
    })
    .from(movieWatchSessionsTable)
    .innerJoin(moviesTable, eq(movieWatchSessionsTable.movieId, moviesTable.id))
    .where(eq(moviesTable.uploadedById, subAdminId))
    .groupBy(movieWatchSessionsTable.movieId, movieWatchSessionsTable.mediaKey);

  const secondsByMovie = new Map<number, number>();
  const earningsByMovie = new Map<number, number>();
  let totalWatchSeconds = 0;
  let grossUgx = 0;

  for (const row of mediaRows) {
    const watchSeconds = Number(row.watchSeconds ?? 0);
    const earningsUgx = payoutFromVideoWatchSeconds(watchSeconds);
    totalWatchSeconds += watchSeconds;
    grossUgx += earningsUgx;
    secondsByMovie.set(row.movieId, (secondsByMovie.get(row.movieId) ?? 0) + watchSeconds);
    earningsByMovie.set(row.movieId, (earningsByMovie.get(row.movieId) ?? 0) + earningsUgx);
  }

  const byMovieId = new Map<number, VjMovieWatchStats>();
  for (const [movieId, watchSeconds] of secondsByMovie) {
    byMovieId.set(movieId, {
      watchSeconds,
      watchHours: roundedWatchHours(watchSeconds),
      earningsUgx: earningsByMovie.get(movieId) ?? 0,
    });
  }

  return {
    watchSeconds: totalWatchSeconds,
    watchHours: roundedWatchHours(totalWatchSeconds),
    earningsUgx: grossUgx,
    byMovieId,
  };
}