import assert from "node:assert/strict";
import test from "node:test";
import { buildWhatsAppMovieAnnouncement } from "../src/lib/whatsapp-movie-message";

test("movie availability message is short and links to the movie Open Graph page", () => {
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

  assert.match(message, /🎬 \*The Vitu Story\* is now on Vitu Movies\./);
  assert.match(message, /Watch:/);
  assert.match(message, /https:\/\/movies\.vitusystems\.com\/api\/movies\/share\/v1_NDI/);
  assert.match(message, /Suggest a movie privately: https:\/\/movies\.vitusystems\.com\/request-movie/);
  assert.doesNotMatch(message, /A Ugandan drama|Drama • 2026|Google Play/);
});

test("movie availability message sanitizes the title and keeps the link on one line", () => {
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

  assert.match(message, /🎬 \*Series \*fake admin notice\*\* is now on Vitu Movies\./);
  assert.match(message, /Watch: https:\/\/movies\.vitusystems\.com\/api\/movies\/share\/v1_OQ/);
  assert.match(message, /Suggest a movie privately: https:\/\/movies\.vitusystems\.com\/request-movie/);
  assert.doesNotMatch(message, /First line Second line/);
});
