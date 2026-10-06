import { Router } from "express";
import { getAuth } from "@clerk/express";
import { db, helpRequestsTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { CreateHelpRequestBody, ListAdminHelpRequestsResponseItem } from "@workspace/api-zod";

const router = Router();

router.post("/", async (req, res): Promise<void> => {
  const auth = getAuth(req);
  if (!auth?.userId) {
    res.status(401).json({ error: "Sign in to send a help request." });
    return;
  }

  const body = CreateHelpRequestBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const subject = body.data.subject.trim();
  const message = body.data.message.trim();
  if (subject.length < 4 || subject.length > 140 || message.length < 10 || message.length > 5000) {
    res.status(400).json({ error: "Add a subject and a message between 10 and 5,000 characters." });
    return;
  }

  const [user] = await db
    .select({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
    })
    .from(usersTable)
    .where(eq(usersTable.clerkUserId, auth.userId))
    .limit(1);

  if (!user) {
    res.status(409).json({ error: "Your account is still syncing. Refresh the page and try again." });
    return;
  }

  const [request] = await db
    .insert(helpRequestsTable)
    .values({
      userId: user.id,
      requesterName: user.name,
      requesterEmail: user.email,
      subject,
      message,
    })
    .returning();

  res.status(201).json(ListAdminHelpRequestsResponseItem.parse({
    ...request,
    userId: request.userId ?? null,
    requesterEmail: request.requesterEmail ?? null,
    createdAt: request.createdAt.toISOString(),
  }));
});

export default router;
