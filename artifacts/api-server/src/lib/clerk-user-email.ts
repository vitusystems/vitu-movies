import { clerkClient } from "@clerk/express";
import { and, eq, sql } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { logger } from "./logger";

export async function syncMissingClerkUserEmail(
  user: typeof usersTable.$inferSelect,
): Promise<typeof usersTable.$inferSelect> {
  if (!user.clerkUserId || user.email?.trim()) return user;

  try {
    const clerkUser = await clerkClient.users.getUser(user.clerkUserId);
    const email = (
      clerkUser.emailAddresses.find((address) => address.id === clerkUser.primaryEmailAddressId)
        ?? clerkUser.emailAddresses.find((address) => address.verification?.status === "verified")
    )?.emailAddress?.trim();
    if (!email) return user;

    const [updated] = await db.update(usersTable)
      .set({ email })
      .where(and(
        eq(usersTable.id, user.id),
        sql`NULLIF(BTRIM(${usersTable.email}), '') IS NULL`,
      ))
      .returning();
    if (updated) return updated;

    const [current] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
    return current ?? user;
  } catch (error) {
    logger.warn({ err: error, userId: user.id }, "Could not sync missing email from Clerk");
    return user;
  }
}
