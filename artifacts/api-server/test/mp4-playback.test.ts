import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  canCopyVideo, conversionArguments, runMediaCommand, safeMediaDiagnostic,
} from "../src/lib/mp4-converter";
import { mp4JobId, mp4ObjectKey } from "../src/lib/mp4-playback";

test("MP4 jobs and destinations do not replace originals or historical HLS jobs", () => {
  const original = "videos/original.mkv";
  assert.match(mp4JobId(original), /^mp4:[a-f0-9]{64}$/);
  assert.match(mp4ObjectKey(original), /^playback-mp4\/[a-f0-9]{64}\/video\.mp4$/);
  assert.notEqual(mp4ObjectKey(original), original);
});

test("copy only compatible H.264 and select the default audio instead of attached artwork", () => {
  assert.equal(canCopyVideo({ index: 0, codec_type: "video", codec_name: "h264", pix_fmt: "yuv420p" }), true);
  for (const [codec, format] of [["hevc", "yuv420p"], ["h264", "yuv420p10le"], ["h264", "yuv444p"]]) {
    assert.equal(canCopyVideo({ index: 0, codec_type: "video", codec_name: codec, pix_fmt: format }), false);
  }
  const args = conversionArguments({ streams: [
    { index: 0, codec_type: "video", codec_name: "mjpeg", disposition: { attached_pic: 1 } },
    { index: 1, codec_type: "video", codec_name: "h264", pix_fmt: "yuv420p" },
    { index: 2, codec_type: "audio", codec_name: "mp3" },
    { index: 3, codec_type: "audio", codec_name: "aac", profile: "LC", disposition: { default: 1 } },
  ] }, "input.mkv", "output.mp4");
  assert.ok(args.join(" ").includes("-map 0:1 -map 0:3"));
  assert.ok(args.join(" ").includes("-c:v copy"));
  assert.ok(args.join(" ").includes("-c:a copy"));
  assert.ok(args.includes("+faststart"));
});

test("signed storage URLs are removed from persisted diagnostics", () => {
  const diagnostic = safeMediaDiagnostic("Could not read https://storage.example/video?X-Amz-Signature=private-value: Server error");
  assert.equal(diagnostic.includes("private-value"), false);
  assert.equal(diagnostic.includes("https://"), false);
});

test("a real H.264/MP3 MKV becomes a fast-start H.264/AAC MP4 without changing its input", async () => {
  const directory = await mkdtemp(join(tmpdir(), "vitu-mp4-test-"));
  const input = join(directory, "original.mkv");
  const output = join(directory, "playback.mp4");
  const signal = new AbortController().signal;
  try {
    await runMediaCommand("ffmpeg", [
      "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100",
      "-t", "2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "libmp3lame", input,
    ], signal);
    const before = await readFile(input);
    await runMediaCommand("ffmpeg", conversionArguments({ streams: [
      { index: 0, codec_type: "video", codec_name: "h264", pix_fmt: "yuv420p" },
      { index: 1, codec_type: "audio", codec_name: "mp3" },
    ] }, input, output), signal);
    const result = JSON.parse(await runMediaCommand("ffprobe", [
      "-v", "error", "-show_entries", "stream=codec_type,codec_name,pix_fmt", "-of", "json", output,
    ], signal));
    assert.ok(result.streams.some((s: { codec_type: string; codec_name: string }) => s.codec_type === "video" && s.codec_name === "h264"));
    assert.ok(result.streams.some((s: { codec_type: string; codec_name: string }) => s.codec_type === "audio" && s.codec_name === "aac"));
    const mp4 = await readFile(output);
    assert.ok(mp4.indexOf(Buffer.from("moov")) < mp4.indexOf(Buffer.from("mdat")));
    assert.deepEqual(await readFile(input), before);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
