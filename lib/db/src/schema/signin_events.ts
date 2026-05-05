import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";

export const signinEventsTable = pgTable(
  "signin_events",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id"),
    clerkUserId: text("clerk_user_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("signin_events_created_at_idx").on(t.createdAt)],
);

export type SigninEvent = typeof signinEventsTable.$inferSelect;
