import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import test from "node:test";
import express from "express";
import { inArray } from "drizzle-orm";
import { db, likesTable, moviesTable, pool } from "@workspace/db";
import likesRouter from "../src/routes/likes";
import moviesRouter from "../src/routes/movies";

interface RelatedMovieResponse {
  id: number;
  title: string;
  likeCount: number;
}

test("related movies rank matches, break ties by title, cap at eight, and include like totals", async (t) => {
  const token = randomUUID().replaceAll("-", "");
  const genre = `related-genre-${token}`;
  const actorOne = `related-actor-one-${token}`;
  const actorTwo = `related-actor-two-${token}`;
  const vj = `related-vj-${token}`;

  const fixtures = [
    {
      key: "selected",
      title: `Selected ${token}`,
      genre,
      actors: `${actorOne}, ${actorTwo}`,
      vj,
      viewCount: 0,
      likeCount: 0,
    },
    {
      key: "all",
      title: `Related ${token} all`,
      genre,
      actors: `${actorOne}, ${actorTwo}`,
      vj,
      viewCount: 25,
      likeCount: 3,
    },
    {
      key: "genre-vj",
      title: `Related ${token} genre-vj`,
      genre,
      actors: `unrelated-actor-${token}`,
      vj,
      viewCount: 100,
      likeCount: 0,
    },
    {
      key: "genre-cast",
      title: `Related ${token} genre-cast`,
      genre,
      actors: actorOne,
      vj: `unrelated-vj-${token}`,
      viewCount: 80,
      likeCount: 2,
    },
    {
      key: "cast-vj",
      title: `Related ${token} cast-vj`,
      genre: `unrelated-genre-${token}`,
      actors: actorOne,
      vj,
      viewCount: 70,
      likeCount: 1,
    },
    {
      key: "genre-high-views",
      title: `Related ${token} genre-high-views`,
      genre,
      actors: `unrelated-actor-${token}`,
      vj: `unrelated-vj-${token}`,
      viewCount: 400,
      likeCount: 4,
    },
    {
      key: "genre-low-views",
      title: `Related ${token} genre-low-views`,
      genre,
      actors: `unrelated-actor-${token}`,
      vj: `unrelated-vj-${token}`,
      viewCount: 50,
      likeCount: 5,
    },
    {
      key: "genre-tie-alpha",
      title: `Related ${token} tie alpha`,
      genre,
      actors: `unrelated-actor-${token}`,
      vj: `unrelated-vj-${token}`,
      viewCount: 200,
      likeCount: 0,
    },
    {
      key: "genre-tie-bravo",
      title: `Related ${token} tie bravo`,
      genre,
      actors: `unrelated-actor-${token}`,
      vj: `unrelated-vj-${token}`,
      viewCount: 200,
      likeCount: 0,
    },
    {
      key: "genre-tie-charlie",
      title: `Related ${token} tie charlie`,
      genre,
      actors: `unrelated-actor-${token}`,
      vj: `unrelated-vj-${token}`,
      viewCount: 200,
      likeCount: 0,
    },
    {
      key: "genre-tie-delta",
      title: `Related ${token} tie delta`,
      genre,
      actors: `unrelated-actor-${token}`,
      vj: `unrelated-vj-${token}`,
      viewCount: 200,
      likeCount: 0,
    },
    {
      key: "vj-only",
      title: `Related ${token} vj-only`,
      genre: `unrelated-genre-${token}`,
      actors: `unrelated-actor-${token}`,
      vj,
      viewCount: 500,
      likeCount: 6,
    },
    {
      key: "cast-only",
      title: `Related ${token} cast-only`,
      genre: `unrelated-genre-${token}`,
      actors: actorTwo,
      vj: `unrelated-vj-${token}`,
      viewCount: 600,
      likeCount: 7,
    },
    {
      key: "unrelated",
      title: `Unrelated ${token}`,
      genre: `unrelated-genre-${token}`,
      actors: `unrelated-actor-${token}`,
      vj: `unrelated-vj-${token}`,
      viewCount: 10_000,
      likeCount: 0,
    },
    {
      key: "no-matches",
      title: `No matches ${token}`,
      genre: `no-matches-genre-${token}`,
      actors: `no-matches-actor-${token}`,
      vj: `no-matches-vj-${token}`,
      viewCount: 0,
      likeCount: 0,
    },
  ] as const;

  const app = express();
  app.use("/api/likes", (req, _res, next) => {
    Object.assign(req, {
      auth: () => ({ userId: `related-test-viewer-${token}`, tokenType: "session_token" }),
    });
    next();
  }, likesRouter);
  app.use("/api/movies", moviesRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    await pool.end();
  });

  const insertedMovies = await db.insert(moviesTable).values(fixtures.map((movie) => ({
    title: movie.title,
    description: `Regression fixture ${movie.key}`,
    imageUrl: "https://example.invalid/image.jpg",
    videoUrl: "https://example.invalid/video.mp4",
    genre: movie.genre,
    year: 2026,
    actors: movie.actors,
    vj: movie.vj,
    viewCount: movie.viewCount,
  }))).returning({ id: moviesTable.id, title: moviesTable.title });
  const movieIds = insertedMovies.map((movie) => movie.id);
  const idsByTitle = new Map(insertedMovies.map((movie) => [movie.title, movie.id]));
  const selectedId = idsByTitle.get(fixtures[0].title);
  assert.ok(selectedId);

  try {
    const likeRows = fixtures.flatMap((movie) => {
      const movieId = idsByTitle.get(movie.title);
      assert.ok(movieId);
      return Array.from({ length: movie.likeCount }, (_, index) => ({
        movieId,
        clerkUserId: `related-test-${token}-${movie.key}-${index}`,
      }));
    });
    if (likeRows.length > 0) await db.insert(likesTable).values(likeRows);

    const address = server.address();
    assert.ok(address && typeof address === "object");
    const readRelated = async (movieId: number = selectedId): Promise<RelatedMovieResponse[]> => {
      const response = await fetch(`http://127.0.0.1:${address.port}/api/movies/${movieId}/related`);
      assert.equal(response.status, 200);
      return await response.json() as RelatedMovieResponse[];
    };
    const body = await readRelated();

    const expectedOrder = [
      "all",
      "genre-vj",
      "genre-cast",
      "cast-vj",
      "genre-high-views",
      "genre-tie-alpha",
      "genre-tie-bravo",
      "genre-tie-charlie",
    ].map((key) => fixtures.find((movie) => movie.key === key)!);

    assert.equal(body.length, 8, "the endpoint should return at most eight recommendations");
    assert.deepEqual(
      body.map((movie) => movie.title),
      expectedOrder.map((movie) => movie.title),
      "recommendations should rank by match score, views, then title and keep the highest-ranked eight",
    );
    assert.ok(body.every((movie) => movie.id !== selectedId), "the selected movie must be excluded");
    assert.ok(
      body.every((movie) => movie.title !== fixtures.find((fixture) => fixture.key === "unrelated")!.title),
      "movies with no matching genre, cast, or VJ must be excluded",
    );
    const noMatchId = idsByTitle.get(fixtures.find((movie) => movie.key === "no-matches")!.title);
    assert.ok(noMatchId);
    assert.deepEqual(
      await readRelated(noMatchId),
      [],
      "a movie with no matching genre, cast, or VJ should return an empty related list",
    );
    await db.delete(moviesTable).where(inArray(moviesTable.id, [noMatchId]));
    const missingTargetResponse = await fetch(
      `http://127.0.0.1:${address.port}/api/movies/${noMatchId}/related`,
    );
    assert.equal(missingTargetResponse.status, 404);
    assert.deepEqual(await missingTargetResponse.json(), { error: "Movie not found" });
    assert.deepEqual(
      body.map((movie) => movie.likeCount),
      expectedOrder.map((movie) => movie.likeCount),
      "each recommendation should have its own like total (including zero)",
    );

    const toggledMovieId = idsByTitle.get(fixtures[1].title);
    assert.ok(toggledMovieId);
    const originalCounts = new Map(body.map((movie) => [movie.id, movie.likeCount]));
    const assertOtherCountsUnchanged = (recommendations: RelatedMovieResponse[]) => {
      for (const [movieId, likeCount] of originalCounts) {
        const recommendation = recommendations.find((movie) => movie.id === movieId);
        assert.ok(recommendation, `recommendation ${movieId} should remain in the related list`);
        if (movieId !== toggledMovieId) {
          assert.equal(recommendation.likeCount, likeCount, `recommendation ${movieId} should keep its like total`);
        }
      }
    };

    const likeResponse = await fetch(`http://127.0.0.1:${address.port}/api/likes/${toggledMovieId}/toggle`, {
      method: "POST",
    });
    assert.equal(likeResponse.status, 200);
    assert.deepEqual(await likeResponse.json(), {
      liked: true,
      count: (originalCounts.get(toggledMovieId) ?? 0) + 1,
    });

    const afterLike = await readRelated();
    const likedRecommendation = afterLike.find((movie) => movie.id === toggledMovieId);
    assert.ok(likedRecommendation);
    assert.equal(likedRecommendation.likeCount, (originalCounts.get(toggledMovieId) ?? 0) + 1);
    assertOtherCountsUnchanged(afterLike);

    const unlikeResponse = await fetch(`http://127.0.0.1:${address.port}/api/likes/${toggledMovieId}/toggle`, {
      method: "POST",
    });
    assert.equal(unlikeResponse.status, 200);
    assert.deepEqual(await unlikeResponse.json(), {
      liked: false,
      count: originalCounts.get(toggledMovieId) ?? 0,
    });

    const afterUnlike = await readRelated();
    const unlikedRecommendation = afterUnlike.find((movie) => movie.id === toggledMovieId);
    assert.ok(unlikedRecommendation);
    assert.equal(unlikedRecommendation.likeCount, originalCounts.get(toggledMovieId) ?? 0);
    assertOtherCountsUnchanged(afterUnlike);
  } finally {
    await db.delete(likesTable).where(inArray(likesTable.movieId, movieIds));
    await db.delete(moviesTable).where(inArray(moviesTable.id, movieIds));
  }
});