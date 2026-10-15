import { pgEnum, pgTable, serial, text, boolean, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const announcementAnimationEnum = pgEnum("announcement_animation", [
  "none",
  "fade",
  "slide",
  "glow",
]);

export const announcementsTable = pgTable("announcements", {
  id: serial("id").primaryKey(),
  heading: text("heading"),
  body: text("body").notNull().default(""),
  bannerColor: text("banner_color").notNull().default("#1e3a24"),
  textColor: text("text_color").notNull().default("#e8f5e2"),
  headingColor: text("heading_color").notNull().default("#4ade80"),
  fontSize: text("font_size").notNull().default("14"),
  headingSize: text("heading_size").notNull().default("18"),
  fontFamily: text("font_family").notNull().default("Inter"),
  fontWeight: text("font_weight").notNull().default("400"),
  headingWeight: text("heading_weight").notNull().default("700"),
  buttonText: text("button_text"),
  buttonLink: text("button_link"),
  linkText: text("link_text"),
  linkUrl: text("link_url"),
  buttonColor: text("button_color").notNull().default("#4ade80"),
  buttonTextColor: text("button_text_color").notNull().default("#0d1f11"),
  isActive: boolean("is_active").notNull().default(false),
  startAt: timestamp("start_at"),
  endAt: timestamp("end_at"),
  imageUrl: text("image_url"),
  animation: announcementAnimationEnum("animation").notNull().default("none"),
  animationDurationMs: integer("animation_duration_ms").notNull().default(650),
  contentAlignment: text("content_alignment").notNull().default("left"),
  displayMode: text("display_mode").notNull().default("banner"),
  pollOptions: jsonb("poll_options").$type<string[] | null>(),
  recipientUserIds: jsonb("recipient_user_ids").$type<number[]>().notNull().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertAnnouncementSchema = createInsertSchema(announcementsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertAnnouncement = z.infer<typeof insertAnnouncementSchema>;
export type Announcement = typeof announcementsTable.$inferSelect;
