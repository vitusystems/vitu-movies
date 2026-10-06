import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { db, pool, moviesTable, mediaTranscodeJobsTable } from "@workspace/db";
import { createStreamingPlayback, playlistSegments } from "../src/lib/streaming-converter";
import { runMediaCommand } from "../src/lib/mp4-converter";
import { publicUrlFor, putObject, headObject, getObject, deleteObject, deleteStreamingAssets } from "../src/lib/wasabi";
import { streamingJobFor, streamingJobId } from "../src/lib/streaming-playback";
import { processStreamingImmediately } from "../src/lib/streaming-runner";
import { verifyUploadedVideoUrls } from "../src/lib/movie-publication";
import { issueAdminToken, revokeAdminToken } from "../src/lib/admin-auth";
import { logger } from "../src/lib/logger";

// Real Wasabi round trip; no subscriber notifications or published user records are changed.
async function main() {
  const directory = await mkdtemp(join(tmpdir(), "vitu-streaming-fixture-"));
  const key = `videos/streaming-test-${randomUUID()}.mkv`;
  const badKey = `videos/streaming-test-${randomUUID()}.mkv`;
  let movieId: number | undefined;
  let assets: string[] = [];
  let token: string | undefined;
  try {
    const input = join(directory, "input.mkv");
    const signal = new AbortController().signal;
    await runMediaCommand("ffmpeg", [
      "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100",
      "-t", "10", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "libmp3lame", input,
    ], signal);
    await putObject(key, await readFile(input), "video/matroska");
    const original = await headObject(key);
    const progress: number[] = [];
    const playbackUrl = await createStreamingPlayback(key, signal, (_stage, percent) => { progress.push(percent); });
    assert.ok(progress.includes(1) && progress.includes(99));
    assert.ok(progress.every((value, index) => index === 0 || value >= progress[index - 1]));
    const prefix = playbackUrl.replace("/api/media/streaming/", "streaming-hls/").replace("/index.m3u8", "");
    const playlistObject = await getObject(`${prefix}/index.m3u8`);
    const bytes: Buffer[] = [];
    for await (const chunk of playlistObject.body) bytes.push(Buffer.from(chunk));
    const segments = playlistSegments(Buffer.concat(bytes).toString());
    assets = [...segments, "index.m3u8"].map((name) => `${prefix}/${name}`);
    await db.insert(mediaTranscodeJobsTable).values({
      sourceId: streamingJobId(key), sourceKey: key,
      status: "ready", progress: 100, stage: "ready-streaming", playbackUrl,
    });
    assert.equal(await verifyUploadedVideoUrls([publicUrlFor(key)]), true);
    const api = "http://localhost:80";
    assert.equal((await fetch(`${api}${playbackUrl}`)).status, 404, "unpublished chunks must remain inaccessible");
    const [movie] = await db.insert(moviesTable).values({
      title: "Temporary streaming verification", videoUrl: "https://example.test/series.mp4",
      description: "Temporary verification fixture", duration: "0:10",
      seasons: [{ season: 1, episodes: [{ ep: 1, title: "Verification", url: publicUrlFor(key) }] }],
      imageUrl: "", genre: "Test", year: 2026, isFree: true, isPublished: true, isSeries: true,
    }).returning({ id: moviesTable.id });
    movieId = movie.id;
    const manifest = await fetch(`${api}${playbackUrl}`);
    assert.equal(manifest.status, 200);
    assert.ok((await manifest.text()).includes("#EXT-X-ENDLIST"));
    const firstChunkUrl = `${api}${playbackUrl.replace("index.m3u8", segments[0])}`;
    const partial = await fetch(firstChunkUrl, { headers: { Range: "bytes=0-1023" } });
    assert.equal(partial.status, 206);
    assert.equal((await partial.arrayBuffer()).byteLength, 1024);
    await runMediaCommand("ffmpeg", ["-v", "error", "-i", firstChunkUrl, "-t", "1", "-f", "null", "-"], signal);
    const unchanged = await headObject(key);
    assert.equal(unchanged.ETag, original.ETag);
    assert.equal(unchanged.ContentLength, original.ContentLength);
    ({ token } = await issueAdminToken());
    const mp4Key = `videos/streaming-test-${randomUUID()}.mp4`;
    await processStreamingImmediately(mp4Key);
    assert.equal(await streamingJobFor(mp4Key), undefined, "MP4 uploads must not create streaming jobs");
    const readyState = await fetch(`${api}/api/uploads/streaming?key=${encodeURIComponent(key)}`, { headers: { "x-admin-token": token } });
    const readyStatus = await readyState.json();
    assert.equal(readyStatus.status, "ready");
    assert.equal(readyStatus.progress, 100);
    const legacyStart = await fetch(`${api}/api/uploads/transcode`, {
      method: "POST", headers: { "x-admin-token": token, "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    });
    assert.equal(legacyStart.status, 202);
    const legacyJob = await legacyStart.json();
    assert.equal(legacyJob.progress, 100);
    assert.match(legacyJob.sourceId, /^[a-f0-9]{64}$/);
    const legacyState = await fetch(`${api}/api/uploads/transcode/${legacyJob.sourceId}`, {
      headers: { "x-admin-token": token },
    });
    assert.equal(legacyState.status, 200);
    assert.equal((await legacyState.json()).status, "ready");

    await putObject(badKey, Buffer.from("not a valid movie"), "video/matroska");
    await processStreamingImmediately(badKey);
    await fetch(`${api}/api/uploads/streaming?key=${encodeURIComponent(badKey)}`, { headers: { "x-admin-token": token } });
    const deadline = Date.now() + 60_000;
    let failed;
    do {
      const [job] = await db.select().from(mediaTranscodeJobsTable)
        .where(eq(mediaTranscodeJobsTable.sourceId, streamingJobId(badKey)));
      failed = job;
      if (job.status === "failed") break;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    } while (Date.now() < deadline);
    assert.equal(failed?.status, "failed");
    const state = await fetch(`${api}/api/uploads/streaming?key=${encodeURIComponent(badKey)}`, { headers: { "x-admin-token": token } });
    const status = await state.json();
    assert.equal(status.status, "failed");
    assert.ok(status.error && !status.error.includes("X-Amz"));
    const retry = await fetch(`${api}/api/uploads/streaming/retry`, {
      method: "POST", headers: { "x-admin-token": token, "Content-Type": "application/json" },
      body: JSON.stringify({ key: badKey }),
    });
    assert.equal(retry.status, 200);
    const retryDeadline = Date.now() + 30_000;
    let retryStatus: string | undefined;
    do {
      const retryState = await fetch(`${api}/api/uploads/streaming?key=${encodeURIComponent(badKey)}`, { headers: { "x-admin-token": token } });
      retryStatus = (await retryState.json()).status;
      if (retryStatus === "failed") break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    } while (Date.now() < retryDeadline);
    assert.equal(retryStatus, "failed", "direct retry should reach a failed state for the deliberately invalid test file");
    await new Promise((resolve) => setTimeout(resolve, 100));
    logger.info({ segments: segments.length }, "Streaming verification passed: playable chunks, publication gate, unchanged original, visible failure and retry");
  } finally {
    if (token) await revokeAdminToken(token);
    if (movieId) await db.delete(moviesTable).where(eq(moviesTable.id, movieId));
    await db.delete(mediaTranscodeJobsTable).where(inArray(mediaTranscodeJobsTable.sourceId, [streamingJobId(key), streamingJobId(badKey)]));
    await deleteStreamingAssets(assets);
    await Promise.all([deleteObject(key), deleteObject(badKey)]);
    await rm(directory, { recursive: true, force: true });
    await pool.end();
  }
}
main().catch((error) => { logger.error({ err: error }, "Streaming verification failed"); process.exitCode = 1; });
