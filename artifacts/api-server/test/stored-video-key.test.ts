import assert from "node:assert/strict";
import test from "node:test";
import { isValidStoredVideoKey } from "../src/lib/wasabi";

test("accepts uploaded and legacy root-level video objects", () => {
  assert.equal(isValidStoredVideoKey("videos/clip.mp4"), true);
  assert.equal(isValidStoredVideoKey("videos/clip.mkv"), true);
  for (const extension of ["mxf", "vob", "ogv", "asf", "m2v", "3g2"]) {
    assert.equal(isValidStoredVideoKey(`videos/clip.${extension}`), true);
  }
  assert.equal(isValidStoredVideoKey("FROM 01 - VJ EMMY 2024.mkv"), true);
});

test("rejects non-video objects and unsafe stored paths", () => {
  assert.equal(isValidStoredVideoKey("images/poster.jpg"), false);
  assert.equal(isValidStoredVideoKey("hls/source/index.m3u8"), false);
  assert.equal(isValidStoredVideoKey("../secret.mp4"), false);
  assert.equal(isValidStoredVideoKey("videos//clip.mp4"), false);
  assert.equal(isValidStoredVideoKey("videos/clip.exe"), false);
});
