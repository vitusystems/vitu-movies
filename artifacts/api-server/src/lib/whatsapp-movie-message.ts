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
  const shareToken = `v1_${Buffer.from(String(movie.id), "utf8").toString("base64url")}`;
  const movieUrl = new URL(`/api/movies/share/${shareToken}`, siteOrigin).toString();
  const requestUrl = new URL("/request-movie", siteOrigin).toString();

  return [
    `🎬 *${clean(movie.title, 180)}* is now on Vitu Movies.`,
    `Watch: ${movieUrl}`,
    `Suggest a movie privately: ${requestUrl}`,
  ].join("\n");
}
