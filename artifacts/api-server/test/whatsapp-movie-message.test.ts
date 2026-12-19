import assert from "node:assert/strict";
import test from "node:test";
import { buildWhatsAppMovieAnnouncement } from "../src/lib/whatsapp-movie-message";

test("movie availability message includes app, website, and useful movie metadata", () => {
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

  assert.match(message, /NOW AVAILABLE ON VITU MOVIES/);
  assert.match(message, /The Vitu Story/);
  assert.match(message, /Drama • 2026 • PG • 1h 45m • Movie • Free to watch/);
  assert.match(message, /Available on the Vitu Movies app and website/);
  assert.match(message, /Watch on the website/);
  assert.match(message, /https:\/\/movies\.vitusystems\.com\/movie\/42/);
  assert.match(message, /https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.movies\.vitusystems/);
});

test("movie availability message keeps metadata on safe single lines", () => {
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
  });

  assert.match(message, /\*Series \*fake admin notice\*\*/);
  assert.match(message, /First line Second line/);
  assert.match(message, /Series • Subscription required/);
});
