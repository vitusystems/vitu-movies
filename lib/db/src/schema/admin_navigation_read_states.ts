import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const adminNavigationReadStatesTable = pgTable("admin_navigation_read_states", {
  section: text("section").primaryKey(),
  lastReadAt: timestamp("last_read_at", { withTimezone: true }).notNull().defaultNow(),
});
