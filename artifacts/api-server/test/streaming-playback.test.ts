import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { playlistSegments, streamingArguments } from "../src/lib/streaming-converter";
import { probeMedia, runMediaCommand } from "../src/lib/mp4-converter";

test("incomplete playlists and unsafe chunk names cannot be published", () => {
  assert.throws(() => playlistSegments("#EXTM3U\nsegment-00000.ts\n"), /incomplete/);
  assert.throws(() => playlistSegments("#EXTM3U\n../original.mkv\n#EXT-X-ENDLIST\n"), /invalid/);
  assert.throws(() => playlistSegments("#EXTM3U\n#EXT-X-ENDLIST\n"), /invalid/);
  assert.deepEqual(playlistSegments("#EXTM3U\n#EXTINF:4,\nsegment-00000.ts\n#EXT-X-ENDLIST\n"), ["segment-00000.ts"]);
});

test("streaming forces short keyframes, compatible codecs and bounded CPU", () => {
  const args = streamingArguments({ streams: [
    { index: 0, codec_type: "video", codec_name: "h264", pix_fmt: "yuv420p" },
    { index: 1, codec_type: "audio", codec_name: "mp3" },
  ] }, "input", "/tmp/test");
  assert.equal(args[args.indexOf("-c:v") + 1], "libx264");
  assert.equal(args[args.indexOf("-c:a") + 1], "aac");
  assert.equal(args[args.indexOf("-threads") + 1], "2");
  assert.equal(args[args.indexOf("-hls_time") + 1], "2");
  assert.equal(args[args.indexOf("-force_key_frames") + 1], "expr:gte(t,n_forced*2)");
  assert.equal(args.includes("+faststart"), false);
});

test("a real MKV becomes complete short H.264/AAC chunks with a playable first frame", async () => {
  const directory = await mkdtemp(join(tmpdir(), "vitu-hls-test-"));
  const input = join(directory, "original.mkv");
  const signal = new AbortController().signal;
  try {
    await runMediaCommand("ffmpeg", [
      "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100",
      "-t", "10", "-c:v", "libx264", "-g", "240", "-pix_fmt", "yuv420p",
      "-c:a", "libmp3lame", input,
    ], signal);
    const original = await readFile(input);
    await runMediaCommand("ffmpeg", streamingArguments(await probeMedia(input, signal), input, directory), signal);
    const playlist = await readFile(join(directory, "index.m3u8"), "utf8");
    const segments = playlistSegments(playlist);
    assert.ok(segments.length >= 5 && segments.length <= 6);
    const durations = [...playlist.matchAll(/#EXTINF:([\d.]+)/g)].map((match) => Number(match[1]));
    assert.equal(durations.length, segments.length);
    assert.ok(durations.every((duration) => duration <= 2.1));
    assert.ok(durations.reduce((total, duration) => total + duration, 0) >= 9.9);
    const probe = await probeMedia(join(directory, segments[0]), signal);
    assert.equal(probe.streams.find((stream) => stream.codec_type === "video")?.codec_name, "h264");
    assert.equal(probe.streams.find((stream) => stream.codec_type === "audio")?.codec_name, "aac");
    await runMediaCommand("ffmpeg", ["-v", "error", "-i", join(directory, segments[0]), "-t", "1", "-f", "null", "-"], signal);
    assert.deepEqual(await readFile(input), original);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
