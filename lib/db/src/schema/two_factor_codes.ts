import { pgTable, serial, text, timestamp, boolean } from "drizzle-orm/pg-core";

export const twoFactorCodesTable = pgTable("two_factor_codes", {
  id: serial("id").primaryKey(),
  clerkUserId: text("clerk_user_id").notNull(),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  consumed: boolean("consumed").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type TwoFactorCode = typeof twoFactorCodesTable.$inferSelect;
