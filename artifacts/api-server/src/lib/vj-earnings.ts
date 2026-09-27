import { db, movieWatchSessionsTable, moviesTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";

export const VJ_PAYOUT_RATE_UGX = 120_000;
export const VJ_PAYOUT_INTERVAL_SECONDS = 1_000 * 60 * 60;
export const VJ_PAYOUT_INTERVAL_HOURS = 1_000;

export interface VjMovieWatchStats {
  watchSeconds: number;
  watchHours: number;
}

export interface VjWatchStats {
  watchSeconds: number;
  watchHours: number;
  earningsUgx: number;
  byMovieId: Map<number, VjMovieWatchStats>;
}

export function payoutFromVjWatchSeconds(watchSeconds: number): number {
  return Math.floor((Math.max(0, watchSeconds) / VJ_PAYOUT_INTERVAL_SECONDS) * VJ_PAYOUT_RATE_UGX);
}

export function isVjWithdrawalUnlocked(watchSeconds: number): boolean {
  return Math.max(0, watchSeconds) >= VJ_PAYOUT_INTERVAL_SECONDS;
}

export function calculateVjPayout(watchSecondsByVideo: Iterable<number>): {
  watchSeconds: number;
  earningsUgx: number;
} {
  const watchSeconds = Array.from(watchSecondsByVideo)
    .reduce((total, seconds) => total + Math.max(0, seconds), 0);
  return {
    watchSeconds,
    earningsUgx: payoutFromVjWatchSeconds(watchSeconds),
  };
}

function roundedWatchHours(watchSeconds: number): number {
  return Math.round((watchSeconds / 3600) * 100) / 100;
}

export async function getVjWatchStats(subAdminId: number): Promise<VjWatchStats> {
  const movieRows = await db
    .select({
      movieId: movieWatchSessionsTable.movieId,
      watchSeconds: sql<number>`coalesce(sum(${movieWatchSessionsTable.payoutEligibleSeconds}), 0)`,
    })
    .from(movieWatchSessionsTable)
    .innerJoin(moviesTable, eq(movieWatchSessionsTable.movieId, moviesTable.id))
    .where(eq(moviesTable.uploadedById, subAdminId))
    .groupBy(movieWatchSessionsTable.movieId);

  const secondsByMovie = new Map<number, number>();
  for (const row of movieRows) {
    secondsByMovie.set(row.movieId, Number(row.watchSeconds ?? 0));
  }

  const payout = calculateVjPayout(secondsByMovie.values());
  const byMovieId = new Map<number, VjMovieWatchStats>();
  for (const [movieId, watchSeconds] of secondsByMovie) {
    byMovieId.set(movieId, {
      watchSeconds,
      watchHours: roundedWatchHours(watchSeconds),
    });
  }

  return {
    watchSeconds: payout.watchSeconds,
    watchHours: roundedWatchHours(payout.watchSeconds),
    earningsUgx: payout.earningsUgx,
    byMovieId,
  };
}