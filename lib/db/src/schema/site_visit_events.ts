import { index, pgTable, serial, timestamp } from "drizzle-orm/pg-core";

export const siteVisitEventsTable = pgTable(
  "site_visit_events",
  {
    id: serial("id").primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("site_visit_events_created_at_idx").on(table.createdAt)],
);

export type SiteVisitEvent = typeof siteVisitEventsTable.$inferSelect;
