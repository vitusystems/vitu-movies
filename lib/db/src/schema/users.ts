import { pgTable, serial, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const usersTable = pgTable("users", {
  id: serial("id").primaryKey(),
  clerkUserId: text("clerk_user_id").unique(),
  phone: text("phone"),
  name: text("name").notNull(),
  email: text("email"),
  avatarUrl: text("avatar_url"),
  isSubscribed: boolean("is_subscribed").notNull().default(false),
  subscriptionPlan: text("subscription_plan"),
  subscriptionExpiresAt: timestamp("subscription_expires_at"),
  lastSeenAt: timestamp("last_seen_at"),
  referralCode: text("referral_code").unique(),
  referredBy: text("referred_by"),
  referralRewardGranted: boolean("referral_reward_granted").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
