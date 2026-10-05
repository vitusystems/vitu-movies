import { db, moviesTable, pool, seasonsSchema } from "@workspace/db";
import { isValidStoredVideoKey, keyFromPublicUrl } from "./lib/wasabi";
import { getTranscodeStatus, startTranscode } from "./lib/media-transcode";

/** One-off sequential backfill. Run deliberately by an operator; never on server startup. */
const sources = new Set<string>();
let skipped = 0;
const movies = await db.select().from(moviesTable);
for (const movie of movies) {
  const urls = [movie.videoUrl];
  const seasons = seasonsSchema.safeParse(movie.seasons);
  if (seasons.success) urls.push(...seasons.data.flatMap((season) => season.episodes.map((episode) => episode.url)));
  for (const url of urls) {
    const key = keyFromPublicUrl(url);
    if (key && isValidStoredVideoKey(key)) sources.add(key);
    else skipped += 1;
  }
}

let failures = 0;
let completed = 0;
for (const key of sources) {
  try {
    const job = await startTranscode(key);
    while (true) {
      const status = getTranscodeStatus(job.sourceId);
      if (!status || status.status === "ready" || status.status === "failed") {
        if (!status || status.status === "failed") failures += 1;
        else completed += 1;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  } catch {
    failures += 1;
  }
}
await pool.end();
process.stdout.write(`${completed}/${sources.size} HLS streams ready; ${skipped} non-Wasabi sources skipped\n`);
if (failures > 0) {
  process.stderr.write(`${failures} HLS transcode jobs failed\n`);
  process.exitCode = 1;
}