import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const whatsappAuthStateTable = pgTable("whatsapp_auth_state", {
  key: text("key").primaryKey(),
  encryptedValue: text("encrypted_value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertWhatsappAuthStateSchema = createInsertSchema(whatsappAuthStateTable).omit({ updatedAt: true });
export type InsertWhatsappAuthState = z.infer<typeof insertWhatsappAuthStateSchema>;
export type WhatsappAuthState = typeof whatsappAuthStateTable.$inferSelect;
