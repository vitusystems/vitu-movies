import { index, integer, pgTable, serial, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { moviesTable } from "./movies";

export const movieDeviceViewsTable = pgTable("movie_device_views", {
  id: serial("id").primaryKey(),
  movieId: integer("movie_id").notNull().references(() => moviesTable.id, { onDelete: "cascade" }),
  deviceId: uuid("device_id").notNull(),
  firstViewedAt: timestamp("first_viewed_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  movieDeviceUnique: uniqueIndex("movie_device_views_movie_device_idx").on(table.movieId, table.deviceId),
  deviceIndex: index("movie_device_views_device_idx").on(table.deviceId),
}));