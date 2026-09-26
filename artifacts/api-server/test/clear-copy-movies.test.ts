import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import test from "node:test";
import express from "express";
import { eq, inArray } from "drizzle-orm";
import { db, moviesTable, pool } from "@workspace/db";
import moviesRouter from "../src/routes/movies";

interface MovieResponse {
  id: number;
  title: string;
  vj: string | null;
  isClearCopy: boolean;
  seasons:
    | {
        season: number;
        episodes: { ep: number; title: string; url: string }[];
      }[]
    | null;
}

test("movie create and update keep clear-copy VJ metadata empty and preserve uploaded episode URLs", async (t) => {
  const token = randomUUID();
  const titles = [`Clear-copy series ${token}`, `Translated movie ${token}`];
  const app = express();
  app.use(express.json());
  app.use("/api/movies", moviesRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");

  t.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await pool.end();
  });

  const address = server.address();
  assert.ok(address && typeof address === "object");
  const endpoint = `http://127.0.0.1:${address.port}/api/movies`;
  const baseMovie = (title: string) => ({
    title,
    description: "Clear-copy regression fixture",
    imageUrl: "https://example.invalid/poster.jpg",
    videoUrl: "https://example.invalid/movie.mp4",
    genre: "Drama",
    year: 2026,
    rating: "PG",
    isFree: false,
    isFeatured: false,
    duration: "120 min",
  });
  const uploadedSeasons = [
    {
      season: 1,
      episodes: [
        {
          ep: 1,
          title: "Season one episode one",
          url: "https://uploads.invalid/s1-e1.mp4",
        },
        {
          ep: 2,
          title: "Season one episode two",
          url: "https://uploads.invalid/s1-e2.mp4",
        },
      ],
    },
    {
      season: 2,
      episodes: [
        {
          ep: 1,
          title: "Season two episode one",
          url: "https://uploads.invalid/s2-e1.mp4",
        },
      ],
    },
  ];

  try {
    const clearCopyResponse = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...baseMovie(titles[0]),
        isSeries: true,
        isClearCopy: true,
        seasons: uploadedSeasons,
        vj: "VJ Should Not Persist",
      }),
    });
    assert.equal(clearCopyResponse.status, 201);
    const clearCopy = (await clearCopyResponse.json()) as MovieResponse;
    assert.equal(
      clearCopy.vj,
      null,
      "a clear-copy create response should not expose a VJ",
    );
    assert.equal(clearCopy.isClearCopy, true);
    assert.deepEqual(clearCopy.seasons, uploadedSeasons);
    const [savedClearCopy] = await db
      .select()
      .from(moviesTable)
      .where(eq(moviesTable.id, clearCopy.id))
      .limit(1);
    assert.ok(savedClearCopy);
    assert.equal(
      savedClearCopy.vj,
      null,
      "a clear-copy create should persist without a VJ",
    );
    assert.deepEqual(savedClearCopy.seasons, uploadedSeasons);
    assert.deepEqual(
      savedClearCopy.seasons?.map((season) => ({
        season: season.season,
        episodes: season.episodes.map(({ ep, url }) => ({ ep, url })),
      })),
      [
        {
          season: 1,
          episodes: [
            { ep: 1, url: "https://uploads.invalid/s1-e1.mp4" },
            { ep: 2, url: "https://uploads.invalid/s1-e2.mp4" },
          ],
        },
        {
          season: 2,
          episodes: [{ ep: 1, url: "https://uploads.invalid/s2-e1.mp4" }],
        },
      ],
      "uploaded episode URLs should remain attached to their original season and episode",
    );

    const translatedResponse = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...baseMovie(titles[1]),
        isSeries: false,
        isClearCopy: false,
        seasons: null,
        vj: "VJ Junior",
      }),
    });
    assert.equal(translatedResponse.status, 201);
    const translatedMovie = (await translatedResponse.json()) as MovieResponse;
    assert.equal(translatedMovie.vj, "VJ Junior");
    assert.equal(translatedMovie.isClearCopy, false);
    const [savedTranslated] = await db
      .select()
      .from(moviesTable)
      .where(eq(moviesTable.id, translatedMovie.id))
      .limit(1);
    assert.ok(savedTranslated);
    assert.equal(
      savedTranslated.vj,
      "VJ Junior",
      "translated movies should retain their VJ",
    );

    const updateResponse = await fetch(`${endpoint}/${translatedMovie.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ isClearCopy: true, vj: "VJ Should Be Removed" }),
    });
    assert.equal(updateResponse.status, 200);
    const updatedMovie = (await updateResponse.json()) as MovieResponse;
    assert.equal(
      updatedMovie.vj,
      null,
      "a clear-copy update response should not expose a VJ",
    );
    assert.equal(updatedMovie.isClearCopy, true);
    const [savedUpdated] = await db
      .select()
      .from(moviesTable)
      .where(eq(moviesTable.id, translatedMovie.id))
      .limit(1);
    assert.ok(savedUpdated);
    assert.equal(
      savedUpdated.vj,
      null,
      "a clear-copy update should persist without a VJ",
    );
    assert.equal(savedUpdated.isClearCopy, true);
  } finally {
    await db.delete(moviesTable).where(inArray(moviesTable.title, titles));
  }
});
