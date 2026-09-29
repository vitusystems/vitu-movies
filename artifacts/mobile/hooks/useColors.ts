import colors from "@/constants/colors";
import { useThemePreference } from "@/lib/theme";

/**
 * Returns the design tokens for the saved or system-resolved color scheme.
 *
 * The returned object contains all color tokens for the active palette
 * plus scheme-independent values like `radius`.
 */
export function useColors() {
  const { resolvedColorScheme } = useThemePreference();
  const palette = colors[resolvedColorScheme];
  return { ...palette, radius: colors.radius };
}
