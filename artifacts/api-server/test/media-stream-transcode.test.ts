import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { downloadObjectInRanges, writeChunkToWritable } from "../src/lib/media-download";
import {
  canStreamCopyVideo,
  probeStreamingInput,
  runStreamingHlsEncode,
  writeSourceChunkToFfmpeg,
} from "../src/lib/media-stream-transcode";

const RANGE_SIZE = 16 * 1024;
const RANGE_DELAY_MS = 75;

test("bounded probing only enables copy for compatible H.264 4:2:0 inputs", { timeout: 30_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "vitu-streaming-probe-"));
  const fastStartPath = join(directory, "fast-start.mp4");
  const tailMetadataPath = join(directory, "tail-metadata.mp4");

  try {
    for (const [path, movflags] of [
      [fastStartPath, ["-movflags", "+faststart"]],
      [tailMetadataPath, []],
    ] as const) {
      execFileSync("ffmpeg", [
        "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24",
        "-t", "15",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "24",
        "-pix_fmt", "yuv420p",
        ...movflags,
        path,
      ]);
    }

    const probePrefix = async (path: string) => {
      const source = await readFile(path);
      assert.ok(source.length > 64 * 1024, "fixtures must extend beyond the probe prefix");
      return probeStreamingInput(source.subarray(0, 64 * 1024));
    };
    const fastStartProbe = await probePrefix(fastStartPath);
    const fastStartVideo = fastStartProbe?.streams.find((stream) => stream.codec_type === "video");
    assert.ok(canStreamCopyVideo(fastStartVideo), "a compatible stream is recognized from the bounded prefix");

    const tailMetadataProbe = await probePrefix(tailMetadataPath);
    assert.equal(tailMetadataProbe, null, "metadata outside the prefix must not be guessed");

    assert.equal(canStreamCopyVideo({
      codec_type: "video",
      codec_name: "hevc",
      pix_fmt: "yuv420p",
      width: 1280,
      height: 720,
    }), false);
    assert.equal(canStreamCopyVideo({
      codec_type: "video",
      codec_name: "h264",
      pix_fmt: "yuv444p",
      width: 1280,
      height: 720,
    }), false);
    assert.equal(canStreamCopyVideo({
      codec_type: "video",
      codec_name: "h264",
      pix_fmt: "yuv420p",
      width: 3840,
      height: 2160,
    }), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("publishes a playable event playlist before a slow source upload finishes", { timeout: 60_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "vitu-streaming-transcode-"));
  const sourcePath = join(directory, "source.mp4");

  try {
    execFileSync("ffmpeg", [
      "-hide_banner", "-loglevel", "error",
      "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24",
      "-t", "42",
      "-c:v", "libx264", "-preset", "ultrafast", "-crf", "28",
      "-pix_fmt", "yuv420p", "-movflags", "+faststart",
      sourcePath,
    ]);
    const source = await readFile(sourcePath);
    for (const videoMode of ["copy", "encode"] as const) {
      const outputDir = join(directory, `hls-${videoMode}`);
      await mkdir(outputDir, { recursive: true });
      let downloadedBytes = 0;
      let firstPublished: { bytes: number; total: number; playlist: string } | null = null;
      const publishedPlaylists: string[] = [];

      await runStreamingHlsEncode({
        outputDir,
        videoMode,
        onPlaylistUpdate: async (playlist) => {
          const segments = playlist
            .split(/\r?\n/)
            .filter((line) => /^segment-[0-9]{5}\.ts$/.test(line));
          assert.ok(segments.length > 0, "publish only a playlist with at least one complete segment");
          for (const segment of segments) {
            assert.ok((await stat(join(outputDir, segment))).size > 0, "publish segments before their playlist");
          }
          publishedPlaylists.push(playlist);
          if (!firstPublished) {
            firstPublished = { bytes: downloadedBytes, total: source.length, playlist };
          }
        },
        downloadTo: async (input, signal) => {
          await downloadObjectInRanges({
            destination: join(directory, `downloaded-${videoMode}.mp4`),
            totalBytes: source.length,
            chunkSize: RANGE_SIZE,
            maxAttempts: 2,
            readRange: async (range) => {
              await new Promise((resolve) => setTimeout(resolve, RANGE_DELAY_MS));
              const match = /^bytes=(\d+)-(\d+)$/.exec(range);
              assert.ok(match);
              const start = Number(match[1]);
              const end = Number(match[2]);
              const bytes = source.subarray(start, end + 1);
              return {
                body: Readable.from([bytes]),
                contentLength: bytes.length,
                contentRange: `bytes ${start}-${end}/${source.length}`,
              };
            },
            onRangeDownloaded: async ({ bytes }) => {
              const stillReading = await writeSourceChunkToFfmpeg(input, bytes, signal);
              assert.ok(stillReading, "FFmpeg should consume the source until download completion");
              downloadedBytes += bytes.length;
            },
            onProgress: async () => undefined,
            signal,
          });
        },
      });

      assert.ok(firstPublished, `FFmpeg should publish its first complete ${videoMode} segment`);
      assert.ok(
        firstPublished.bytes < firstPublished.total,
        `the first ${videoMode} playlist must publish before download completion`,
      );
      assert.ok(!firstPublished.playlist.includes("#EXT-X-ENDLIST"), "the growing playlist remains an HLS event");
      assert.equal(downloadedBytes, source.length);

      const finalPlaylist = publishedPlaylists.at(-1) ?? "";
      assert.ok(finalPlaylist.includes("#EXT-X-ENDLIST"), "the last published playlist is finalized");
      const finalSegments = finalPlaylist
        .split(/\r?\n/)
        .filter((line) => /^segment-[0-9]{5}\.ts$/.test(line));
      assert.ok(finalSegments.length >= 2, "the fixture contains multiple playable segments");
      for (const segment of finalSegments) {
        assert.ok((await stat(join(outputDir, segment))).size > 0);
      }
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("stops FFmpeg and removes temporary output when source range retries are exhausted", async () => {
  const directory = await mkdtemp(join(tmpdir(), "vitu-streaming-failure-"));
  const outputDir = join(directory, "hls");
  const sourcePath = join(directory, "source.bin");
  await mkdir(outputDir, { recursive: true });
  await writeFile(sourcePath, new Uint8Array());
  let attempts = 0;

  try {
    await assert.rejects(runStreamingHlsEncode({
      outputDir,
      downloadTo: async (input, signal) => {
        await downloadObjectInRanges({
          destination: sourcePath,
          totalBytes: 4,
          chunkSize: 4,
          maxAttempts: 2,
          readRange: async () => {
            attempts += 1;
            return {
              body: Readable.from([Buffer.from([1, 2])]),
              contentLength: 4,
              contentRange: "bytes 0-3/4",
            };
          },
          onRangeDownloaded: ({ bytes }) => writeChunkToWritable(input, bytes, signal),
          onProgress: async () => undefined,
          signal,
        });
      },
    }), /Source video range was incomplete at byte 0/);

    assert.equal(attempts, 2, "source retries remain bounded");
    await assert.rejects(access(outputDir), { code: "ENOENT" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
