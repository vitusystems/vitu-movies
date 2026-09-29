import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";

export type ThemeMode = "light" | "system" | "dark";
export type ResolvedColorScheme = "light" | "dark";

const THEME_STORAGE_KEY = "vitu.theme-preference";

interface ThemePreferenceContextValue {
  mode: ThemeMode;
  resolvedColorScheme: ResolvedColorScheme;
  ready: boolean;
  setMode: (mode: ThemeMode) => Promise<void>;
}

const ThemePreferenceContext = createContext<ThemePreferenceContextValue | null>(null);

function isThemeMode(value: string | null): value is ThemeMode {
  return value === "light" || value === "system" || value === "dark";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>("system");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((savedMode) => {
        if (mounted && isThemeMode(savedMode)) setModeState(savedMode);
      })
      .catch(() => {
        // Keep the system preference if local storage is temporarily unavailable.
      })
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const setMode = useCallback(async (nextMode: ThemeMode) => {
    const previousMode = mode;
    setModeState(nextMode);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, nextMode);
    } catch (error) {
      setModeState(previousMode);
      throw error;
    }
  }, [mode]);

  const resolvedColorScheme: ResolvedColorScheme =
    mode === "system" ? (systemScheme === "dark" ? "dark" : "light") : mode;
  const value = useMemo(
    () => ({ mode, resolvedColorScheme, ready, setMode }),
    [mode, resolvedColorScheme, ready, setMode],
  );

  return (
    <ThemePreferenceContext.Provider value={value}>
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