import { date, index, integer, pgTable, serial, uniqueIndex } from "drizzle-orm/pg-core";

export const vjDailyViewsTable = pgTable(
  "vj_daily_views",
  {
    id: serial("id").primaryKey(),
    movieId: integer("movie_id").notNull(),
    subAdminId: integer("sub_admin_id").notNull(),
    viewDate: date("view_date", { mode: "string" }).notNull(),
    viewCount: integer("view_count").notNull().default(0),
  },
  (table) => [
    uniqueIndex("vj_daily_views_movie_owner_date_unique").on(
      table.movieId,
      table.subAdminId,
      table.viewDate,
    ),
    index("vj_daily_views_owner_date_idx").on(table.subAdminId, table.viewDate),
  ],
);

export type VjDailyViews = typeof vjDailyViewsTable.$inferSelect;