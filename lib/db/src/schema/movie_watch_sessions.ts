import { index, integer, pgTable, serial, text, timestamp, uniqueIndex, boolean } from "drizzle-orm/pg-core";
import { moviesTable } from "./movies";

export const movieWatchSessionsTable = pgTable("movie_watch_sessions", {
  id: serial("id").primaryKey(),
  movieId: integer("movie_id").notNull().references(() => moviesTable.id, { onDelete: "cascade" }),
  mediaKey: text("media_key").notNull(),
  viewerClerkId: text("viewer_clerk_id").notNull(),
  sessionId: text("session_id").notNull(),
  watchedSeconds: integer("watched_seconds").notNull().default(0),
  payoutEligibleSeconds: integer("payout_eligible_seconds").notNull().default(0),
  payoutEligible: boolean("payout_eligible").notNull().default(false),
  isPlaying: boolean("is_playing").notNull().default(true),
  lastHeartbeatAt: timestamp("last_heartbeat_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  viewerMediaUnique: uniqueIndex("movie_watch_sessions_viewer_media_idx")
    .on(table.movieId, table.mediaKey, table.viewerClerkId),
  sessionUnique: uniqueIndex("movie_watch_sessions_session_id_idx").on(table.sessionId),
  movieMediaIndex: index("movie_watch_sessions_movie_media_idx").on(table.movieId, table.mediaKey),
}));

export type MovieWatchSession = typeof movieWatchSessionsTable.$inferSelect;