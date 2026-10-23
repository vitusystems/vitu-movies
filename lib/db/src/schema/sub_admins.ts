import { pgTable, serial, text, timestamp, boolean, integer } from "drizzle-orm/pg-core";

export const subAdminsTable = pgTable("sub_admins", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  email: text("email"),
  phone: text("phone"),
  role: text("role").notNull().default("vj"),
  isActive: boolean("is_active").notNull().default(true),
  advancedUploadEnabled: boolean("advanced_upload_enabled").notNull().default(false),
  tmdbApiKeyEncrypted: text("tmdb_api_key_encrypted"),
  tmdbCredentialPinHash: text("tmdb_credential_pin_hash"),
  tmdbCredentialPinFailedAttempts: integer("tmdb_credential_pin_failed_attempts").notNull().default(0),
  tmdbCredentialPinLockedUntil: timestamp("tmdb_credential_pin_locked_until", { withTimezone: true }),
  mobileMoneyNumber: text("mobile_money_number"),
  earningsCutoverAt: timestamp("earnings_cutover_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type SubAdmin = typeof subAdminsTable.$inferSelect;
