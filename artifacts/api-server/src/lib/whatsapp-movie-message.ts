export type WhatsAppMovieAnnouncement = {
  id: number;
  title: string;
  description: string;
  genre: string;
  year: number;
  rating: string;
  duration: string;
  actors: string | null;
  isFree: boolean;
  isSeries: boolean;
};

const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.movies.vitusystems";

function clean(value: string | null | undefined, maxLength: number): string {
  return (value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function buildWhatsAppMovieAnnouncement(
  movie: WhatsAppMovieAnnouncement,
  siteOrigin = "https://movies.vitusystems.com",
): string {
  const movieUrl = new URL(`/movie/${movie.id}`, siteOrigin).toString();
  const details = [
    clean(movie.genre, 100),
    movie.year ? String(movie.year) : "",
    clean(movie.rating, 12),
    clean(movie.duration, 32),
    movie.isSeries ? "Series" : "Movie",
    movie.isFree ? "Free to watch" : "Subscription required",
  ].filter(Boolean);
  const description = clean(movie.description, 500);

  return [
    "*🎬 NOW AVAILABLE ON VITU MOVIES*",
    "",
    `*${clean(movie.title, 180)}*`,
    details.join(" • "),
    movie.actors ? `Cast: ${clean(movie.actors, 240)}` : "",
    description ? `\n${description}` : "",
    "",
    "Available on the Vitu Movies app and website.",
    "Watch on the website:",
    movieUrl,
    "",
    `Open or install the Android app: ${PLAY_STORE_URL}`,
  ].filter(Boolean).join("\n");
}
