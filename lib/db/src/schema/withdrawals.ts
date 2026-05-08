import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { subAdminsTable } from "./sub_admins";

export const withdrawalsTable = pgTable("withdrawals", {
  id: serial("id").primaryKey(),
  subAdminId: integer("sub_admin_id").notNull().references(() => subAdminsTable.id, { onDelete: "cascade" }),
  amountUgx: integer("amount_ugx").notNull(),
  mobileMoneyNumber: text("mobile_money_number").notNull(),
  status: text("status").notNull().default("pending"), // pending | approved | rejected | paid
  notes: text("notes"),
  requestedAt: timestamp("requested_at").defaultNow().notNull(),
  processedAt: timestamp("processed_at"),
});

export type Withdrawal = typeof withdrawalsTable.$inferSelect;
