import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";

export const downloadsTable = pgTable(
  "downloads",
  {
    id: serial("id").primaryKey(),
    movieId: integer("movie_id").notNull(),
    userId: integer("user_id"),
    clerkUserId: text("clerk_user_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("downloads_movie_id_idx").on(t.movieId), index("downloads_created_at_idx").on(t.createdAt)],
);

export type Download = typeof downloadsTable.$inferSelect;
