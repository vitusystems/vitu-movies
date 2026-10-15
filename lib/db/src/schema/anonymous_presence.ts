import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const anonymousPresenceTable = pgTable(
  "anonymous_presence",
  {
    visitorId: text("visitor_id").primaryKey(),
    lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
  },
  (table) => [index("anonymous_presence_last_seen_at_idx").on(table.lastSeenAt)],
);
