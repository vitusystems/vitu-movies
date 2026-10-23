import { pgTable, serial, text, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const episodeSchema = z.object({
  ep: z.number(),
  title: z.string(),
  url: z.string(),
});

export const seasonSchema = z.object({
  season: z.number(),
  episodes: z.array(episodeSchema),
});

export const seasonsSchema = z.array(seasonSchema);

export const moviesTable = pgTable("movies", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  imageUrl: text("image_url").notNull(),
  videoUrl: text("video_url").notNull(),
  genre: text("genre").notNull(),
  year: integer("year").notNull(),
  rating: text("rating").notNull().default("PG"),
  isFree: boolean("is_free").notNull().default(false),
  isFeatured: boolean("is_featured").notNull().default(false),
  isSeries: boolean("is_series").notNull().default(false),
  duration: text("duration").notNull().default("0:00"),
  seasons: jsonb("seasons").$type<z.infer<typeof seasonsSchema>>(),
  actors: text("actors"),
  streamingDetails: text("streaming_details"),
  vj: text("vj"),
  externalMovieId: text("external_movie_id"),
  externalMovieUrl: text("external_movie_url"),
  parentMovieId: integer("parent_movie_id"),
  isClearCopy: boolean("is_clear_copy").notNull().default(false),
  isPublished: boolean("is_published").notNull().default(true),
  viewCount: integer("view_count").notNull().default(0),
  uploadedById: integer("uploaded_by_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertMovieSchema = createInsertSchema(moviesTable).omit({ id: true, createdAt: true });
export type InsertMovie = z.infer<typeof insertMovieSchema>;
export type Movie = typeof moviesTable.$inferSelect;
