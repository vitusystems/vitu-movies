import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import { ClerkLoaded, ClerkProvider, useAuth } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import React, { useEffect, useState } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { customFetch, setAuthTokenGetter, setBaseUrl } from "@workspace/api-client-react";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { DownloadsProvider } from "@/lib/downloads";
import { UserProvider, useUser } from "@/lib/user";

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
  return (
    <Stack screenOptions={{ headerBackTitle: "Back", headerShown: false, contentStyle: { backgroundColor: "#0a0f0a" } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="movie/[id]" options={{ animation: "fade_from_bottom" }} />
      <Stack.Screen name="downloads" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="sign-in" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
      <Stack.Screen name="vj" />
    </Stack>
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

  // Keep descendants from issuing authenticated API requests before the
  // module-level token getter is registered.
  if (!tokenGetterReady) return null;

  return <>{children}</>;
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
          <ErrorBoundary>
            <AuthTokenBridge>
              <QueryClientProvider client={queryClient}>
                <UserProvider>
                  <PresenceHeartbeat />
                  <DownloadsProvider>
                    <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#0a0f0a" }}>
                      <KeyboardProvider>
                        <StatusBar style="light" />
                        <RootLayoutNav />
                      </KeyboardProvider>
                    </GestureHandlerRootView>
                  </DownloadsProvider>
                </UserProvider>
              </QueryClientProvider>
            </AuthTokenBridge>
          </ErrorBoundary>
        </SafeAreaProvider>
      </ClerkLoaded>
    </ClerkProvider>
  );
}
