import { index, integer, pgTable, primaryKey, serial, text, timestamp, boolean } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { moviesTable } from "./movies";

export const developerApiAccessTable = pgTable("developer_api_access", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().unique().references(() => usersTable.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at").notNull(),
  isTrial: boolean("is_trial").notNull().default(false),
  customPriceUgx: integer("custom_price_ugx"),
  priceChangeFromUgx: integer("price_change_from_ugx"),
  priceChangeToUgx: integer("price_change_to_ugx"),
  priceChangeNoticeExpiresAt: timestamp("price_change_notice_expires_at"),
  priceChangeNoticeDismissedAt: timestamp("price_change_notice_dismissed_at"),
  movieUrlTemplate: text("movie_url_template"),
  isPaused: boolean("is_paused").notNull().default(false),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const developerApiKeysTable = pgTable("developer_api_keys", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  revokedAt: timestamp("revoked_at"),
  lastUsedAt: timestamp("last_used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  userIndex: index("developer_api_keys_user_id_idx").on(table.userId),
}));

export const developerApiUsageTable = pgTable("developer_api_usage", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  apiKeyId: integer("api_key_id").references(() => developerApiKeysTable.id, { onDelete: "set null" }),
  endpoint: text("endpoint").notNull(),
  statusCode: integer("status_code").notNull(),
  origin: text("origin"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  createdIndex: index("developer_api_usage_created_at_idx").on(table.createdAt),
  userIndex: index("developer_api_usage_user_id_idx").on(table.userId),
}));

export const developerApiMovieLicensesTable = pgTable("developer_api_movie_licenses", {
  developerUserId: integer("developer_user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  movieId: integer("movie_id").notNull().references(() => moviesTable.id, { onDelete: "cascade" }),
  assignedAt: timestamp("assigned_at").defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.developerUserId, table.movieId] }),
  movieIndex: index("developer_api_movie_licenses_movie_id_idx").on(table.movieId),
}));
