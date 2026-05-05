import { pgTable, serial, text, integer, timestamp, unique } from "drizzle-orm/pg-core";

export const likesTable = pgTable("likes", {
  id: serial("id").primaryKey(),
  movieId: integer("movie_id").notNull(),
  clerkUserId: text("clerk_user_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [unique().on(t.movieId, t.clerkUserId)]);

export type Like = typeof likesTable.$inferSelect;
