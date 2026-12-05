import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { useFonts } from "@expo-google-fonts/inter/useFonts";
import { ClerkLoaded, ClerkProvider, useAuth } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import * as SystemUI from "expo-system-ui";
import { StatusBar } from "expo-status-bar";
import React, { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { customFetch, setAuthTokenGetter, setBaseUrl } from "@workspace/api-client-react";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useColors } from "@/hooks/useColors";
import { DownloadsProvider } from "@/lib/downloads";
import { ThemeProvider, useThemePreference } from "@/lib/theme";
import { AuthTokenReadyContext, UserProvider, useUser } from "@/lib/user";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});

const domain = process.env.EXPO_PUBLIC_DOMAIN;
if (domain) {
  setBaseUrl(`https://${domain}`);
}

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
if (!publishableKey) {
  throw new Error("Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY");
}

const proxyUrl = process.env.EXPO_PUBLIC_CLERK_PROXY_URL || undefined;

function RootLayoutNav() {
  const colors = useColors();
  return (
    <Stack screenOptions={{ headerBackTitle: "Back", headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="movie/[id]" options={{ animation: "fade_from_bottom" }} />
      <Stack.Screen name="downloads" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="download-player/[id]" options={{ animation: "fade_from_bottom" }} />
      <Stack.Screen name="sign-in" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
      <Stack.Screen name="vj" />
    </Stack>
  );
}

function ThemedAppShell() {
  const colors = useColors();
  const { resolvedColorScheme } = useThemePreference();
  useEffect(() => {
    if (Platform.OS !== "android") return;
    void SystemUI.setBackgroundColorAsync(colors.background).catch((error) => {
      console.warn("Unable to sync the system UI background with the selected theme.", error);
    });
  }, [colors.background]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardProvider>
        <StatusBar style={resolvedColorScheme === "dark" ? "light" : "dark"} />
        <RootLayoutNav />
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

function AuthTokenBridge({ children }: { children: React.ReactNode }) {
  const { getToken } = useAuth();
  const [tokenGetterReady, setTokenGetterReady] = useState(false);

  useEffect(() => {
    setAuthTokenGetter(() => getToken());
    setTokenGetterReady(true);
    return () => setAuthTokenGetter(null);
  }, [getToken]);

  return (
    <AuthTokenReadyContext.Provider value={tokenGetterReady}>
      {children}
    </AuthTokenReadyContext.Provider>
  );
}

function PresenceHeartbeat() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user) return;

    let cancelled = false;
    const ping = async () => {
      if (cancelled) return;
      try {
        await customFetch("/api/users/heartbeat", { method: "POST" });
      } catch {
        // Heartbeat failures must not interrupt playback or sign-in.
      }
    };

    void ping();
    const interval = setInterval(() => void ping(), 45_000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void ping();
    });

    return () => {
      cancelled = true;
      clearInterval(interval);
      subscription.remove();
    };
  }, [isLoaded, isSignedIn, user?.id]);

  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <ClerkProvider publishableKey={publishableKey!} tokenCache={tokenCache} proxyUrl={proxyUrl}>
      <ClerkLoaded>
        <SafeAreaProvider>
          <ThemeProvider>
            <ErrorBoundary>
              <AuthTokenBridge>
                <QueryClientProvider client={queryClient}>
                  <UserProvider>
                    <PresenceHeartbeat />
                    <DownloadsProvider>
                      <ThemedAppShell />
                    </DownloadsProvider>
                  </UserProvider>
                </QueryClientProvider>
              </AuthTokenBridge>
            </ErrorBoundary>
          </ThemeProvider>
        </SafeAreaProvider>
      </ClerkLoaded>
    </ClerkProvider>
  );
}
