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
  subscriptionSource: text("subscription_source"),
  subscriptionStartedAt: timestamp("subscription_started_at"),
  subscriptionExpiresAt: timestamp("subscription_expires_at"),
  subscriptionExpiryNotifiedFor: timestamp("subscription_expiry_notified_for"),
  lastSeenAt: timestamp("last_seen_at"),
  referralCode: text("referral_code").unique(),
  referredBy: text("referred_by"),
  referralRewardGranted: boolean("referral_reward_granted").notNull().default(false),
  moderationStatus: text("moderation_status").notNull().default("active"),
  moderationReason: text("moderation_reason"),
  moderationUpdatedAt: timestamp("moderation_updated_at"),
  requiresAndroidAppInstall: boolean("requires_android_app_install").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
