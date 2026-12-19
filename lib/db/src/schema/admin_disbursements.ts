import { pgTable, serial, text, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const adminDisbursementsTable = pgTable("admin_disbursements", {
  id: serial("id").primaryKey(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  reference: text("reference").notNull().unique(),
  amountUgx: integer("amount_ugx").notNull(),
  recipientType: text("recipient_type").notNull(),
  recipientName: text("recipient_name").notNull(),
  recipientPhoneMasked: text("recipient_phone_masked").notNull(),
  phoneRegisteredName: text("phone_registered_name").notNull(),
  accountNumberMasked: text("account_number_masked"),
  bankName: text("bank_name"),
  status: text("status").notNull().default("initiating"),
  statusText: text("status_text"),
  failureReason: text("failure_reason"),
  description: text("description").notNull(),
  providerTransactionId: text("provider_transaction_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  processedAt: timestamp("processed_at"),
});

export const insertAdminDisbursementSchema = createInsertSchema(adminDisbursementsTable)
  .omit({ id: true, createdAt: true, updatedAt: true, processedAt: true });

export type InsertAdminDisbursement = z.infer<typeof insertAdminDisbursementSchema>;
export type AdminDisbursement = typeof adminDisbursementsTable.$inferSelect;
