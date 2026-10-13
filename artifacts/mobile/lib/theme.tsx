import React, { createContext, useContext } from "react";

export type ResolvedColorScheme = "dark";

interface ThemePreferenceContextValue {
  resolvedColorScheme: ResolvedColorScheme;
}

const ThemePreferenceContext = createContext<ThemePreferenceContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <ThemePreferenceContext.Provider value={{ resolvedColorScheme: "dark" }}>
      {children}
    </ThemePreferenceContext.Provider>
  );
}

export function useThemePreference(): ThemePreferenceContextValue {
  const value = useContext(ThemePreferenceContext);
  if (!value) {
    throw new Error("useThemePreference must be used inside ThemeProvider.");
  }
  return value;
}