import { pgTable, serial, text, integer, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const paymentRequestsTable = pgTable("payment_requests", {
  id: serial("id").primaryKey(),
  clerkUserId: text("clerk_user_id").notNull(),
  userEmail: text("user_email").notNull(),
  userName: text("user_name").notNull(),
  planId: integer("plan_id").notNull(),
  planLabel: text("plan_label").notNull(),
  productType: text("product_type").notNull().default("subscription"),
  priceUgx: integer("price_ugx").notNull(),
  transactionRef: text("transaction_ref").notNull(),
  paymentMethod: text("payment_method").notNull().default("MTN MoMo"),
  status: text("status").notNull().default("pending"),
  statusReason: text("status_reason"),
  whatsappPhone: text("whatsapp_phone"),
  whatsappGroupOptIn: boolean("whatsapp_group_opt_in").notNull().default(false),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertPaymentRequestSchema = createInsertSchema(paymentRequestsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertPaymentRequest = z.infer<typeof insertPaymentRequestSchema>;
export type PaymentRequest = typeof paymentRequestsTable.$inferSelect;
