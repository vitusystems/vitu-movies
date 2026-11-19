import { Router } from "express";
import { getAuth } from "@clerk/express";
import { and, eq, or, sql } from "drizzle-orm";
import { db, movieSearchesTable, moviesTable, usersTable } from "@workspace/db";
import { RecordMovieSearchBody, RecordMovieSearchResponse } from "@workspace/api-zod";

const router = Router();

function normalizeQuery(query: string): string {
  return query.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

router.post("/", async (req, res): Promise<void> => {
  const parsed = RecordMovieSearchBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid search query" });
    return;
  }

  const query = parsed.data.query.trim().slice(0, 120);
  const normalizedQuery = normalizeQuery(query);
  if (normalizedQuery.length < 2) {
    res.status(400).json({ error: "Search query is too short" });
    return;
  }

  const [match] = await db.select({ id: moviesTable.id }).from(moviesTable).where(and(
    eq(moviesTable.isPublished, true),
    or(
      sql`position(${normalizedQuery} in lower(${moviesTable.title})) > 0`,
      sql`position(${normalizedQuery} in lower(coalesce(${moviesTable.actors}, ''))) > 0`,
      sql`position(${normalizedQuery} in lower(coalesce(${moviesTable.vj}, ''))) > 0`,
      sql`position(${normalizedQuery} in lower(${moviesTable.description})) > 0`,
      sql`position(${normalizedQuery} in ${moviesTable.year}::text) > 0`,
    ),
  )).limit(1);

  const clerkUserId = getAuth(req).userId;
  let userId: number | null = null;
  if (clerkUserId) {
    const [user] = await db.select({ id: usersTable.id }).from(usersTable)
      .where(eq(usersTable.clerkUserId, clerkUserId)).limit(1);
    userId = user?.id ?? null;
  }

  const isFound = Boolean(match);
  await db.insert(movieSearchesTable).values({ query, normalizedQuery, isFound, userId });
  res.json(RecordMovieSearchResponse.parse({ recorded: true, isFound }));
});

export default router;
