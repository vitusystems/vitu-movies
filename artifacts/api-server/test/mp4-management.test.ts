import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import express from "express";
import { eq, inArray } from "drizzle-orm";
import { db, pool, moviesTable, subAdminsTable, mediaTranscodeJobsTable } from "@workspace/db";
import moviesRouter from "../src/routes/movies";
import vjRouter from "../src/routes/sub-admins";
import { issueAdminToken, revokeAdminToken } from "../src/lib/admin-auth";
import { issueSubAdminToken, revokeSubAdminToken } from "../src/lib/sub-admin-auth";
import { getMovieMp4Preparations } from "../src/lib/mp4-management";
import { mp4JobId, mp4ObjectKey, queueMp4PlaybackCopy } from "../src/lib/mp4-playback";
import { runOneMp4Job } from "../src/lib/mp4-worker";
import { runMediaCommand } from "../src/lib/mp4-converter";
import { deleteObject, headObject, isWasabiConfigured, publicUrlFor, putObject } from "../src/lib/wasabi";

test("MP4 dashboard retries enforce ownership, are atomic, and leave originals/HLS/other jobs alone", async () => {
  const suffix = randomUUID();
  const key = `videos/mp4-retry-test-${suffix}.mkv`;
  const readyKey = `videos/mp4-ready-test-${suffix}.mkv`;
  const pendingKey = `videos/mp4-pending-test-${suffix}.mkv`;
  const hlsId = `historical-hls-test-${suffix}`;
  const ids = [mp4JobId(key), mp4JobId(readyKey), mp4JobId(pendingKey), hlsId];
  const movieIds: number[] = [];
  const vjIds: number[] = [];
  const tokens: string[] = [];
  let adminToken: string | undefined;
  const app = express();
  app.use(express.json());
  app.use("/api/movies", moviesRouter);
  app.use("/api/sub-admins", vjRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api`;
  try {
    for (let i = 0; i < 2; i++) {
      const [vj] = await db.insert(subAdminsTable).values({
        username: `mp4-test-${suffix}-${i}`, displayName: "MP4 test VJ", passwordHash: "unused",
      }).returning();
      vjIds.push(vj.id);
      tokens.push((await issueSubAdminToken(vj.id)).token);
    }
    adminToken = (await issueAdminToken()).token;
    const [movie] = await db.insert(moviesTable).values({
      title: `MP4 retry test ${suffix}`, description: "Temporary MP4 test",
      imageUrl: "https://example.invalid/poster.jpg", videoUrl: publicUrlFor(key),
      genre: "Test", year: 2026, duration: "0:02", isPublished: true,
      uploadedById: vjIds[0], isSeries: true,
      seasons: [{ season: 1, episodes: [
        { ep: 1, title: "Ready", url: publicUrlFor(readyKey) },
        { ep: 2, title: "Queued", url: publicUrlFor(pendingKey) },
        { ep: 3, title: "External", url: "https://example.invalid/episode.mp4" },
      ] }],
    }).returning();
    movieIds.push(movie.id);
    await db.insert(mediaTranscodeJobsTable).values([
      { sourceId: ids[0], sourceKey: key, status: "failed", progress: 75, stage: "failed-mp4",
        error: "Failed https://storage.invalid/source?signature=do-not-expose" },
      { sourceId: ids[1], sourceKey: readyKey, status: "ready", progress: 100, stage: "ready-mp4" },
      { sourceId: ids[2], sourceKey: pendingKey, status: "pending", stage: "queued-mp4" },
      { sourceId: hlsId, sourceKey: key, status: "failed", error: "Historical HLS failure" },
    ]);
    const untouched = await db.select().from(mediaTranscodeJobsTable).where(inArray(mediaTranscodeJobsTable.sourceId, ids.slice(1)));
    const path = `/sub-admins/me/movies/${movie.id}/mp4-retry`;
    const post = (path: string, headers = {}) => fetch(`${base}${path}`, { method: "POST", headers });
    assert.equal((await post(path)).status, 401);
    assert.equal((await post(`/movies/${movie.id}/mp4-retry`)).status, 401);
    assert.equal((await post(path, { "x-vj-token": tokens[1] })).status, 404);
    assert.equal((await post(`/movies/${movie.id}/mp4-retry`, { "x-admin-token": tokens[0] })).status, 401);
    assert.equal((await post("/sub-admins/me/movies/not-a-number/mp4-retry", { "x-vj-token": tokens[0] })).status, 400);
    const listed = await fetch(`${base}/sub-admins/me/movies`, { headers: { "x-vj-token": tokens[0] } });
    const rows = await listed.json();
    const preparation = rows.find((r: { id: number }) => r.id === movie.id).mp4Preparation;
    assert.deepEqual([preparation.total, preparation.ready, preparation.failed, preparation.active], [3, 1, 1, 1]);
    assert.equal(JSON.stringify(preparation).includes("do-not-expose"), false);
    assert.equal(preparation.videos[3].status, "external");
    const retryResponses = await Promise.all([post(path, { "x-vj-token": tokens[0] }), post(path, { "x-vj-token": tokens[0] })]);
    assert.deepEqual(retryResponses.map((r) => r.status).sort(), [200, 409]);
    const [queued] = await db.select().from(mediaTranscodeJobsTable).where(eq(mediaTranscodeJobsTable.sourceId, ids[0]));
    assert.deepEqual([queued.status, queued.progress, queued.error, queued.leaseOwner, queued.leaseExpiresAt], ["pending", 0, null, null, null]);
    assert.deepEqual(await db.select().from(mediaTranscodeJobsTable).where(inArray(mediaTranscodeJobsTable.sourceId, ids.slice(1))), untouched);
    // Admins can also retry an upload owned by a VJ.
    await db.update(mediaTranscodeJobsTable).set({ status: "failed" }).where(eq(mediaTranscodeJobsTable.sourceId, ids[0]));
    const retry = await post(`/movies/${movie.id}/mp4-retry`, { "x-admin-token": adminToken });
    assert.equal(retry.status, 200);
    assert.deepEqual(await retry.json(), { requeued: 1 });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (adminToken) await revokeAdminToken(adminToken);
    for (const token of tokens) await revokeSubAdminToken(token);
    if (movieIds.length) await db.delete(moviesTable).where(inArray(moviesTable.id, movieIds));
    await db.delete(mediaTranscodeJobsTable).where(inArray(mediaTranscodeJobsTable.sourceId, ids));
    if (vjIds.length) await db.delete(subAdminsTable).where(inArray(subAdminsTable.id, vjIds));
  }
});

test("a failed real worker job recovers through authenticated retry to a verified MP4", { skip: !isWasabiConfigured }, async () => {
  const key = `videos/mp4-recovery-test-${randomUUID()}.mkv`;
  const directory = await mkdtemp(join(tmpdir(), "vitu-mp4-recovery-"));
  const app = express();
  app.use("/api/movies", moviesRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  let movieId: number | undefined;
  let token: string | undefined;
  try {
    // A missing original produces a real failed worker job, without damaging any upload.
    await queueMp4PlaybackCopy(key);
    assert.equal(await runOneMp4Job(key), true);
    const [failed] = await db.select().from(mediaTranscodeJobsTable).where(eq(mediaTranscodeJobsTable.sourceId, mp4JobId(key)));
    assert.equal(failed.status, "failed");
    const input = join(directory, "original.mkv");
    await runMediaCommand("ffmpeg", [
      "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100",
      "-t", "2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "libmp3lame", input,
    ], new AbortController().signal);
    await putObject(key, await readFile(input), "video/matroska");
    const original = await headObject(key);
    const [movie] = await db.insert(moviesTable).values({
      title: `MP4 recovery ${randomUUID()}`, description: "Temporary recovery test",
      imageUrl: "", videoUrl: publicUrlFor(key), genre: "Test", year: 2026,
      duration: "0:02", isPublished: true,
    }).returning();
    movieId = movie.id;
    token = (await issueAdminToken()).token;
    const response = await fetch(`http://127.0.0.1:${address.port}/api/movies/${movie.id}/mp4-retry`, {
      method: "POST", headers: { "x-admin-token": token },
    });
    assert.equal(response.status, 200);
    assert.equal(await runOneMp4Job(key), true);
    const preparation = (await getMovieMp4Preparations([movie])).get(movie.id)!;
    assert.deepEqual([preparation.ready, preparation.failed, preparation.active], [1, 0, 0]);
    const copy = await headObject(mp4ObjectKey(key));
    assert.equal(copy.ContentType, "video/mp4");
    assert.ok(copy.ContentLength! > 0);
    const after = await headObject(key);
    assert.equal(after.ETag, original.ETag);
    assert.equal(after.ContentLength, original.ContentLength);
    const decoded = JSON.parse(await runMediaCommand("ffprobe", [
      "-v", "error", "-show_streams", "-of", "json",
      // Server-side signed URL avoids relying on bucket public-access permissions.
      await (await import("../src/lib/wasabi")).presignReadObject(mp4ObjectKey(key)),
    ], new AbortController().signal));
    assert.ok(decoded.streams.some((s: { codec_name: string }) => s.codec_name === "h264"));
    assert.ok(decoded.streams.some((s: { codec_name: string }) => s.codec_name === "aac"));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (token) await revokeAdminToken(token);
    if (movieId) await db.delete(moviesTable).where(eq(moviesTable.id, movieId));
    await db.delete(mediaTranscodeJobsTable).where(eq(mediaTranscodeJobsTable.sourceId, mp4JobId(key)));
    await deleteObject(mp4ObjectKey(key));
    await deleteObject(key);
    await rm(directory, { recursive: true, force: true });
  }
});

test.after(() => pool.end());
