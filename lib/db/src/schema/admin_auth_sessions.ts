import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { subAdminsTable } from "./sub_admins";

export const adminAuthSessionsTable = pgTable(
  "admin_auth_sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    kind: text("kind").notNull(),
    subAdminId: integer("sub_admin_id").references(() => subAdminsTable.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    expiresAtIndex: index("admin_auth_sessions_expires_at_idx").on(table.expiresAt),
    subAdminIndex: index("admin_auth_sessions_sub_admin_id_idx").on(table.subAdminId),
  }),
);

export type AdminAuthSession = typeof adminAuthSessionsTable.$inferSelect;