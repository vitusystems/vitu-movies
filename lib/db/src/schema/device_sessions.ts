import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const deviceSessionsTable = pgTable(
  "device_sessions",
  {
    id: serial("id").primaryKey(),
    clerkSessionId: text("clerk_session_id").notNull().unique(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    userAgent: text("user_agent"),
    state: text("state").notNull().default("active"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at").defaultNow().notNull(),
    revokedAt: timestamp("revoked_at"),
  },
  (table) => [
    index("device_sessions_user_id_idx").on(table.userId),
    index("device_sessions_state_idx").on(table.userId, table.state),
  ],
);

export type DeviceSession = typeof deviceSessionsTable.$inferSelect;