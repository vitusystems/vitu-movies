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

export function buildWhatsAppMovieAnnouncement(
  movie: WhatsAppMovieAnnouncement,
  siteOrigin = "https://movies.vitusystems.com",
  destination: "group" | "channel" = "group",
): string {
  const shareToken = `v1_${Buffer.from(String(movie.id), "utf8").toString("base64url")}`;
  const movieUrl = new URL(`/api/movies/share/${shareToken}`, siteOrigin).toString();
  const requestUrl = new URL("/request-movie", siteOrigin).toString();
  const destinationHeader = destination === "channel"
    ? "📢 *VITU CHANNEL PREMIERE*"
    : "👥 *VITU GROUP PREMIERE*";

  return [
    destinationHeader,
    "",
    movieUrl,
    "",
    "━━━━━━━━━━━━━━",
    "💬 *REQUEST A MOVIE*",
    requestUrl,
  ].join("\n");
}
