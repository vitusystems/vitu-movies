import assert from "node:assert/strict";
import test from "node:test";
import { movieDescriptionPreview } from "../src/lib/movie-description-preview";

test("movie preview keeps short descriptions unchanged", () => {
  assert.equal(movieDescriptionPreview("A short film description."), "A short film description.");
});

test("movie preview truncates long descriptions with five dots", () => {
  const preview = movieDescriptionPreview("A family story. ".repeat(30));

  assert.ok(preview.length <= 160);
  assert.ok(preview.endsWith("....."));
  assert.ok(preview.length >= 130);
});

test("movie preview flattens line breaks before truncating", () => {
  assert.equal(movieDescriptionPreview("First line\nSecond line"), "First line Second line");
});
