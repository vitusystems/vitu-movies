import { index, integer, pgTable, serial, text, timestamp, boolean } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const movieSearchesTable = pgTable(
  "movie_searches",
  {
    id: serial("id").primaryKey(),
    query: text("query").notNull(),
    normalizedQuery: text("normalized_query").notNull(),
    isFound: boolean("is_found").notNull(),
    userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("movie_searches_query_status_created_idx").on(
      table.normalizedQuery,
      table.isFound,
      table.createdAt,
    ),
    index("movie_searches_user_created_idx").on(table.userId, table.createdAt),
  ],
);

export type MovieSearch = typeof movieSearchesTable.$inferSelect;
