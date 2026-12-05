export type MovieCategoryTheme = {
  backgroundColor: string;
  accentColor: string;
  textColor: string;
};

export type MovieCategoryThemes = Record<string, MovieCategoryTheme>;

export const DEFAULT_MOVIE_CATEGORY_THEME: MovieCategoryTheme = {
  backgroundColor: "#10251d",
  accentColor: "#23c55e",
  textColor: "#f4fff7",
};

export function normalizeMovieCategory(category: string): string {
  return category.trim().normalize("NFKC").toLocaleLowerCase();
}

export function parseMovieCategoryThemes(value?: string): MovieCategoryThemes {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const themes: MovieCategoryThemes = {};
    for (const [category, candidate] of Object.entries(parsed)) {
      if (!category.trim() || ["__proto__", "constructor", "prototype"].includes(category)
        || !candidate || typeof candidate !== "object" || Array.isArray(candidate)) continue;
      const theme = candidate as Record<string, unknown>;
      const colors = [theme.backgroundColor, theme.accentColor, theme.textColor];
      if (colors.every((color) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color))) {
        themes[normalizeMovieCategory(category)] = {
          backgroundColor: theme.backgroundColor as string,
          accentColor: theme.accentColor as string,
          textColor: theme.textColor as string,
        };
      }
    }
    return themes;
  } catch {
    return {};
  }
}
