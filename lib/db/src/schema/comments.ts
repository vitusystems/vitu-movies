import { pgTable, serial, text, integer, timestamp } from "drizzle-orm/pg-core";

export const commentsTable = pgTable("comments", {
  id: serial("id").primaryKey(),
  movieId: integer("movie_id").notNull(),
  clerkUserId: text("clerk_user_id").notNull(),
  userName: text("user_name").notNull(),
  userAvatar: text("user_avatar"),
  body: text("body").notNull(),
  parentId: integer("parent_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type Comment = typeof commentsTable.$inferSelect;
