import assert from "node:assert/strict";
import test from "node:test";
import { buildWhatsAppMovieAnnouncement } from "../src/lib/whatsapp-movie-message";

test("movie availability message highlights its description and separates watch and request links", () => {
  const message = buildWhatsAppMovieAnnouncement({
    id: 42,
    title: "The Vitu Story",
    description: "A Ugandan drama about a family.",
    genre: "Drama",
    year: 2026,
    rating: "PG",
    duration: "1h 45m",
    actors: "A. Actor, B. Actor",
    isFree: true,
    isSeries: false,
  });

  assert.match(message, /👥 \*VITU GROUP PREMIERE\*/);
  assert.match(message, /🎬 \*The Vitu Story\*/);
  assert.match(message, /\*A Ugandan drama about a family\.\*/);
  assert.match(message, /▶️ \*WATCH MOVIE\*\nhttps:\/\/movies\.vitusystems\.com\/api\/movies\/share\/v1_NDI/);
  assert.match(message, /━━━━━━━━━━━━━━\n💬 \*REQUEST PRIVATELY\*/);
  assert.match(message, /https:\/\/movies\.vitusystems\.com\/api\/movies\/share\/v1_NDI/);
  assert.match(message, /https:\/\/movies\.vitusystems\.com\/request-movie/);
  assert.doesNotMatch(message, /Drama • 2026|Google Play/);
});

test("movie availability message sanitizes text, keeps links on separate lines, and styles channel posts", () => {
  const message = buildWhatsAppMovieAnnouncement({
    id: 9,
    title: "Series\n*fake admin notice*",
    description: "First line\nSecond line",
    genre: "Drama",
    year: 2026,
    rating: "PG",
    duration: "8 episodes",
    actors: null,
    isFree: false,
    isSeries: true,
  }, undefined, "channel");

  assert.match(message, /📢 \*VITU CHANNEL PREMIERE\*/);
  assert.match(message, /🎬 \*Series \*fake admin notice\*\*/);
  assert.match(message, /\*First line Second line\*/);
  assert.match(message, /▶️ \*WATCH MOVIE\*\nhttps:\/\/movies\.vitusystems\.com\/api\/movies\/share\/v1_OQ/);
  assert.match(message, /💬 \*REQUEST PRIVATELY\*\nhttps:\/\/movies\.vitusystems\.com\/request-movie/);
});

test("movie availability message truncates long descriptions", () => {
  const description = "A".repeat(300);
  const message = buildWhatsAppMovieAnnouncement({
    id: 5,
    title: "A Movie",
    description,
    genre: "Drama",
    year: 2026,
    rating: "PG",
    duration: "1h",
    actors: null,
    isFree: false,
    isSeries: false,
  });

  assert.match(message, new RegExp(`\\*${"A".repeat(220)}\\*`));
  assert.doesNotMatch(message, new RegExp("A".repeat(221)));
});
