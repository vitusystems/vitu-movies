import { index, integer, pgTable, serial, text, timestamp, boolean } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const developerApiAccessTable = pgTable("developer_api_access", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().unique().references(() => usersTable.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at").notNull(),
  isTrial: boolean("is_trial").notNull().default(false),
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
