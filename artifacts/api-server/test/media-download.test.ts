import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { downloadObjectInRanges } from "../src/lib/media-download";

test("retries an incomplete byte range without duplicating partial bytes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "vitu-media-download-"));
  const destination = join(directory, "source.bin");
  const ranges: string[] = [];
  const progress: number[] = [];
  const streamedRanges: Buffer[] = [];
  let firstRangeAttempts = 0;

  try {
    await downloadObjectInRanges({
      destination,
      totalBytes: 8,
      chunkSize: 4,
      maxAttempts: 2,
      readRange: async (range) => {
        ranges.push(range);
        if (range === "bytes=0-3" && firstRangeAttempts++ === 0) {
          return {
            body: Readable.from([Buffer.from([1, 2])]),
            contentLength: 4,
            contentRange: "bytes 0-3/8",
          };
        }
        const start = Number(/^bytes=(\d+)-/.exec(range)?.[1]);
        return {
          body: Readable.from([Buffer.from([start + 1, start + 2, start + 3, start + 4])]),
          contentLength: 4,
          contentRange: `bytes ${start}-${start + 3}/8`,
        };
      },
      onProgress: async (downloadedBytes) => {
        progress.push(downloadedBytes);
      },
      onRangeDownloaded: async ({ bytes }) => {
        streamedRanges.push(bytes);
      },
    });

    assert.deepEqual([...await readFile(destination)], [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(ranges, ["bytes=0-3", "bytes=0-3", "bytes=4-7"]);
    assert.deepEqual(progress, [4, 8]);
    assert.deepEqual(streamedRanges.map((chunk) => [...chunk]), [[1, 2, 3, 4], [5, 6, 7, 8]]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("uses a verified initial prefix without requesting it again", async () => {
  const directory = await mkdtemp(join(tmpdir(), "vitu-media-download-"));
  const destination = join(directory, "source.bin");
  const requestedRanges: string[] = [];
  const streamedRanges: Buffer[] = [];

  try {
    await downloadObjectInRanges({
      destination,
      totalBytes: 8,
      chunkSize: 4,
      initialBytes: Buffer.from([1, 2, 3, 4]),
      readRange: async (range) => {
        requestedRanges.push(range);
        return {
          body: Readable.from([Buffer.from([5, 6, 7, 8])]),
          contentLength: 4,
          contentRange: "bytes 4-7/8",
        };
      },
      onRangeDownloaded: async ({ bytes }) => streamedRanges.push(bytes),
      onProgress: async () => undefined,
    });

    assert.deepEqual(requestedRanges, ["bytes=4-7"]);
    assert.deepEqual([...await readFile(destination)], [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(streamedRanges.map((chunk) => [...chunk]), [[1, 2, 3, 4], [5, 6, 7, 8]]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("cancels a stalled source range without retrying", async () => {
  const directory = await mkdtemp(join(tmpdir(), "vitu-media-download-"));
  const destination = join(directory, "source.bin");
  const controller = new AbortController();
  let attempts = 0;

  try {
    const download = downloadObjectInRanges({
      destination,
      totalBytes: 4,
      chunkSize: 4,
      maxAttempts: 3,
      idleTimeoutMs: 60_000,
      signal: controller.signal,
      readRange: async () => {
        attempts += 1;
        return {
          body: new Readable({ read() {} }),
          contentLength: 4,
          contentRange: "bytes 0-3/4",
        };
      },
      onProgress: async () => undefined,
    });
    setTimeout(() => controller.abort(), 20);

    await assert.rejects(download, { name: "AbortError" });
    assert.equal(attempts, 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("fails a range that stops sending data instead of waiting indefinitely", async () => {
  const directory = await mkdtemp(join(tmpdir(), "vitu-media-download-"));
  const destination = join(directory, "source.bin");

  try {
    await assert.rejects(downloadObjectInRanges({
      destination,
      totalBytes: 4,
      chunkSize: 4,
      maxAttempts: 1,
      idleTimeoutMs: 10,
      readRange: async () => ({
        body: new Readable({ read() {} }),
        contentLength: 4,
        contentRange: "bytes 0-3/4",
      }),
      onProgress: async () => undefined,
    }), /stalled at byte 0/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
