import assert from "node:assert/strict";
import test from "node:test";
import { buildWhatsAppMovieAnnouncement } from "../src/lib/whatsapp-movie-message";

test("movie availability message links the preview and clearly labels the request action", () => {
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
  assert.match(message, /https:\/\/movies\.vitusystems\.com\/api\/movies\/share\/v1_NDI/);
  assert.match(message, /━━━━━━━━━━━━━━\n💬 \*REQUEST A MOVIE\*/);
  assert.match(message, /https:\/\/movies\.vitusystems\.com\/request-movie/);
  assert.ok(message.indexOf("/api/movies/share/") < message.indexOf("/request-movie"));
  assert.doesNotMatch(message, /A Ugandan drama|Drama • 2026|Google Play/);
});

test("movie availability message styles channel posts separately", () => {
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
  assert.match(message, /https:\/\/movies\.vitusystems\.com\/api\/movies\/share\/v1_OQ/);
  assert.match(message, /💬 \*REQUEST A MOVIE\*\nhttps:\/\/movies\.vitusystems\.com\/request-movie/);
});
