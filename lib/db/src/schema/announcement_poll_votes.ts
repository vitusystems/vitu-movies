import { integer, pgTable, serial, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { announcementsTable } from "./announcements";
import { usersTable } from "./users";

export const announcementPollVotesTable = pgTable(
  "announcement_poll_votes",
  {
    id: serial("id").primaryKey(),
    announcementId: integer("announcement_id")
      .notNull()
      .references(() => announcementsTable.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    optionIndex: integer("option_index").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("announcement_poll_votes_announcement_user_idx").on(
      table.announcementId,
      table.userId,
    ),
  ],
);

export type AnnouncementPollVote = typeof announcementPollVotesTable.$inferSelect;
