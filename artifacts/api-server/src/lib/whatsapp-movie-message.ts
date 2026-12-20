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
  destination: "group" | "channel" = "group",
): string {
  const shareToken = `v1_${Buffer.from(String(movie.id), "utf8").toString("base64url")}`;
  const movieUrl = new URL(`/api/movies/share/${shareToken}`, siteOrigin).toString();
  const requestUrl = new URL("/request-movie", siteOrigin).toString();
  const description = clean(movie.description, 220);
  const destinationHeader = destination === "channel"
    ? "📢 *VITU CHANNEL PREMIERE*"
    : "👥 *VITU GROUP PREMIERE*";

  return [
    destinationHeader,
    "",
    `🎬 *${clean(movie.title, 180)}*`,
    description ? `*${description}*` : "",
    "",
    "━━━━━━━━━━━━━━",
    `▶️ *WATCH MOVIE*`,
    movieUrl,
    "━━━━━━━━━━━━━━",
    `💬 *REQUEST PRIVATELY*`,
    requestUrl,
  ].join("\n");
}
