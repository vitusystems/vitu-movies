import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export type MediaTranscodeStatus = "pending" | "processing" | "ready" | "failed";

export const mediaTranscodeJobsTable = pgTable(
  "media_transcode_jobs",
  {
    sourceId: text("source_id").primaryKey(),
    sourceKey: text("source_key"),
    status: text("status").$type<MediaTranscodeStatus>().notNull(),
    progress: integer("progress").notNull().default(0),
    stage: text("stage").notNull().default("starting"),
    ownerSubAdminId: integer("owner_sub_admin_id"),
    playbackUrl: text("playback_url"),
    error: text("error"),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: timestamp("lease_expires_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    statusCreatedIndex: index("media_transcode_jobs_status_created_idx").on(table.status, table.createdAt),
    leaseExpiresIndex: index("media_transcode_jobs_lease_expires_at_idx").on(table.leaseExpiresAt),
  }),
);

export type MediaTranscodeJobRecord = typeof mediaTranscodeJobsTable.$inferSelect;