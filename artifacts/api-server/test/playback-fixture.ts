import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { db, pool, moviesTable, mediaTranscodeJobsTable } from "@workspace/db";
import { createMp4PlaybackCopy, runMediaCommand } from "../src/lib/mp4-converter";
import { mp4JobId, mp4ObjectKey } from "../src/lib/mp4-playback";
import { deleteObject, headObject, publicUrlFor, putObject } from "../src/lib/wasabi";
import { logger } from "../src/lib/logger";

const statePath = join(tmpdir(), "vitu-playback-fixture.json");

async function main() {
  if (process.argv[2] === "cleanup") {
    const state = JSON.parse(await readFile(statePath, "utf8")) as { movieId: number; key: string };
    if (!state.key.startsWith("videos/playback-test-")) throw new Error("Not a playback test fixture");
    await db.delete(moviesTable).where(eq(moviesTable.id, state.movieId));
    await db.delete(mediaTranscodeJobsTable).where(eq(mediaTranscodeJobsTable.sourceId, mp4JobId(state.key)));
    await deleteObject(mp4ObjectKey(state.key));
    await deleteObject(state.key);
    await rm(statePath);
    logger.info("Playback test fixture cleaned up");
    return;
  }
  const key = `videos/playback-test-${randomUUID()}.mkv`;
  const directory = await mkdtemp(join(tmpdir(), "vitu-playback-fixture-"));
  const signal = new AbortController().signal;
  try {
    const input = join(directory, "original.mkv");
    await runMediaCommand("ffmpeg", [
      "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100",
      "-t", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "libmp3lame", input,
    ], signal);
    await putObject(key, await readFile(input), "video/matroska");
    const original = await headObject(key);
    await createMp4PlaybackCopy(key, signal, () => {});
    const unchanged = await headObject(key);
    if (original.ETag !== unchanged.ETag || original.ContentLength !== unchanged.ContentLength) {
      throw new Error("Original changed during playback-copy preparation");
    }
    const [poster] = await db.select({ imageUrl: moviesTable.imageUrl }).from(moviesTable).limit(1);
    const [movie] = await db.insert(moviesTable).values({
      title: `Playback verification ${randomUUID().slice(0, 8)}`,
      description: "Temporary browser playback verification fixture.",
      imageUrl: poster?.imageUrl ?? "",
      videoUrl: publicUrlFor(key), genre: "Test", year: 2026,
      duration: "0:30", isFree: true, isPublished: true,
    }).returning({ id: moviesTable.id });
    await writeFile(statePath, JSON.stringify({ movieId: movie.id, key }));
    logger.info({ movieId: movie.id, path: `/movie/${movie.id}` }, "Browser playback fixture ready");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  logger.error({ err: error }, "Playback test fixture failed");
  process.exitCode = 1;
}).finally(() => pool.end());
