import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { useClerk } from "@clerk/expo";
import { useRouter } from "expo-router";
import React from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { DeviceSessionsPanel } from "@/components/DeviceSessionsPanel";
import { formatBytes, useDownloads } from "@/lib/downloads";
import { type ThemeMode, useThemePreference } from "@/lib/theme";
import { useUser } from "@/lib/user";
import {
  customFetch,
  getGetMyDownloadHistoryQueryKey,
  useGetCurrentUser,
  useGetMyDownloadHistory,
  useGetUserSubscription,
} from "@workspace/api-client-react";

const themeOptions: { mode: ThemeMode; label: string; icon: "sun" | "monitor" | "moon" }[] = [
  { mode: "light", label: "Light", icon: "sun" },
  { mode: "system", label: "System", icon: "monitor" },
  { mode: "dark", label: "Dark", icon: "moon" },
];

export default function ProfileScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, loading } = useUser();
  const { signOut } = useClerk();
  const dls = useDownloads();
  const { mode: themeMode, ready: themeReady, setMode: setThemeMode } = useThemePreference();
  const [themeSaving, setThemeSaving] = React.useState(false);
  const downloadCount = Object.keys(dls.downloads).length;
  const downloadHistory = useGetMyDownloadHistory({
    query: {
      queryKey: getGetMyDownloadHistoryQueryKey(),
      enabled: !!user?.id,
      staleTime: 0,
      refetchOnWindowFocus: true,
    },
  });
  const currentUserQuery = useGetCurrentUser({
    query: { enabled: !!user?.id, refetchInterval: 15_000 } as never,
  });
  const moderationStatus = currentUserQuery.data?.moderationStatus ?? user?.moderationStatus ?? "active";
  const moderationReason = currentUserQuery.data?.moderationReason ?? user?.moderationReason ?? null;
  const moderationUpdatedAt = currentUserQuery.data?.moderationUpdatedAt ?? user?.moderationUpdatedAt ?? null;
  const isAccountRestricted = moderationStatus === "suspended" || moderationStatus === "banned";

  const sub = useGetUserSubscription(user?.id ?? 0, { query: { enabled: !!user?.id && !isAccountRestricted } as never });
  const saveThemeMode = async (mode: ThemeMode) => {
    setThemeSaving(true);
    try {
      await setThemeMode(mode);
    } catch {
      Alert.alert("Theme not saved", "Vitu couldn't save this preference. Please try again.");
    } finally {
      setThemeSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!user) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ paddingTop: insets.top + 60, paddingBottom: insets.bottom + 100, paddingHorizontal: 24, alignItems: "center" }}
      >
        <View style={[styles.avatarBig, { backgroundColor: colors.card }]}>
          <Feather name="user" size={42} color={colors.mutedForeground} />
        </View>
        <Text style={[styles.h1, { color: colors.foreground, marginTop: 20 }]}>Welcome to Vitu</Text>
        <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", textAlign: "center", marginTop: 8, lineHeight: 20 }}>
          Sign in to track your subscription and manage your account.
        </Text>
        <Pressable
          onPress={() => router.push("/sign-in")}
          style={[styles.btn, { backgroundColor: colors.primary, marginTop: 24 }]}
        >
          <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", fontSize: 15 }}>Sign in</Text>
        </Pressable>
      </ScrollView>
    );
  }

  const initials = user.name.trim().split(/\s+/).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
  const onSignOut = () => {
    Alert.alert("Sign out", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              await customFetch("/api/users/me/devices/current/logout", { method: "POST" });
            } catch {
              // Always let Clerk sign out even if the API is unavailable.
            }
            await signOut();
          })();
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 100, paddingHorizontal: 16 }}
    >
      <View style={styles.header}>
        <View style={[styles.avatarBig, { backgroundColor: colors.primary }]}>
          <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_700Bold", fontSize: 26 }}>
            {initials || "?"}
          </Text>
        </View>
        <Text style={[styles.name, { color: colors.foreground }]}>{user.name}</Text>
        <Text style={[styles.phone, { color: colors.mutedForeground }]}>
          {user.email ?? user.phone ?? "Vitu account"}
        </Text>
      </View>

      {moderationStatus !== "active" && (
        <View
          accessibilityRole="alert"
          style={[
            styles.card,
            {
              marginTop: 20,
              padding: 14,
              backgroundColor: colors.card,
              borderColor: isAccountRestricted ? colors.destructive : colors.primary,
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 10,
            },
          ]}
        >
          <Feather
            name="alert-triangle"
            size={18}
            color={isAccountRestricted ? colors.destructive : colors.primary}
          />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 14 }}>
              {moderationStatus === "warned"
                ? "Account warning"
                : moderationStatus === "suspended"
                  ? "Account suspended"
                  : "Account banned"}
            </Text>
            <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 19 }}>
              {moderationReason || (
                moderationStatus === "warned"
                  ? "An administrator has issued a warning for this account."
                  : "Access to Vitu is restricted until an administrator restores this account."
              )}
            </Text>
            {moderationUpdatedAt && (
              <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 2 }}>
                Updated {new Date(moderationUpdatedAt).toLocaleString()}
              </Text>
            )}
            {isAccountRestricted && (
              <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, lineHeight: 16, marginTop: 2 }}>
                You can still view this status and sign out. Contact Vitu support if you believe this is a mistake.
              </Text>
            )}
          </View>
        </View>
      )}

      <Section title="Subscription" colors={colors}>
        {isAccountRestricted ? (
          <Row
            icon="slash"
            iconColor={colors.destructive}
            title={moderationStatus === "banned" ? "Account banned" : "Account suspended"}
            subtitle="Subscription access is unavailable while this restriction is active."
            colors={colors}
          />
        ) : sub.isLoading ? (
          <View style={{ padding: 14 }}><ActivityIndicator color={colors.primary} /></View>
        ) : sub.data?.isSubscribed ? (
          <Row
            icon="check-circle"
            iconColor={colors.primary}
            title={sub.data.plan ?? "Active"}
            subtitle={
              sub.data.isLifetime ? "Lifetime access"
                : sub.data.expiresAt ? `Expires ${new Date(sub.data.expiresAt).toLocaleDateString()}`
                  : ""
            }
            colors={colors}
          />
        ) : (
          <Pressable onPress={() => router.push("/subscribe")}>
            <Row icon="lock" iconColor={colors.mutedForeground} title="No active plan" subtitle="Tap to choose a subscription" colors={colors} chevron />
          </Pressable>
        )}
      </Section>

      {!isAccountRestricted && (
        <>
          <Section title="Library" colors={colors}>
            <Pressable onPress={() => router.push("/downloads")}>
              <Row
                icon="download-cloud"
                title="Downloads"
                subtitle={
                  downloadCount === 0
                    ? "No movies downloaded"
                    : `${downloadCount} ${downloadCount === 1 ? "movie" : "movies"} · ${formatBytes(dls.totalBytes)}`
                }
                colors={colors}
                chevron
              />
            </Pressable>
          </Section>

          <DeviceSessionsPanel />
        </>
      )}

      <Section title="Download history" colors={colors}>
        {downloadHistory.isLoading ? (
          <View style={{ padding: 16, alignItems: "center" }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : downloadHistory.isError ? (
          <Pressable onPress={() => void downloadHistory.refetch()}>
            <Row icon="refresh-cw" title="Couldn't load history" subtitle="Tap to try again" colors={colors} />
          </Pressable>
        ) : downloadHistory.data?.items.length ? (
          downloadHistory.data.items.map((item) => (
            <Pressable
              key={item.id}
              disabled={!item.movieAvailable}
              onPress={() => router.push(`/movie/${item.movieId}`)}
            >
              <Row
                icon={item.movieAvailable ? "download" : "file"}
                title={item.title}
                subtitle={new Date(item.downloadedAt).toLocaleString("en-UG", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
                colors={colors}
                chevron={item.movieAvailable}
              />
            </Pressable>
          ))
        ) : (
          <View style={{ paddingHorizontal: 14, paddingVertical: 16 }}>
            <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 13 }}>
              Movies you request to download will appear here.
            </Text>
          </View>
        )}
      </Section>

      <Section title="Appearance" colors={colors}>
        <View style={{ padding: 12, gap: 10 }}>
          <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 12 }}>
            Choose a theme or follow your device setting.
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {themeOptions.map((option) => {
              const selected = themeMode === option.mode;
              return (
                <Pressable
                  key={option.mode}
                  accessibilityRole="button"
                  accessibilityLabel={`${option.label} theme`}
                  accessibilityState={{ selected, disabled: !themeReady || themeSaving }}
                  disabled={!themeReady || themeSaving}
                  onPress={() => void saveThemeMode(option.mode)}
                  style={{
                    flex: 1,
                    minHeight: 48,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    paddingHorizontal: 4,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected ? colors.primary : colors.background,
                    opacity: !themeReady || themeSaving ? 0.65 : 1,
                  }}
                >
                  <Feather name={option.icon} size={15} color={selected ? colors.primaryForeground : colors.foreground} />
                  <Text style={{ color: selected ? colors.primaryForeground : colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 12 }}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Section>

      <Section title="Account" colors={colors}>
        <Pressable
          onPress={async () => {
            const accountId = user.email ?? user.phone;
            if (!accountId) return;
            await Clipboard.setStringAsync(accountId);
            Alert.alert("Copied", `${user.email ? "Email" : "Phone number"} copied.`);
          }}
        >
          <Row
            icon={user.email ? "mail" : "phone"}
            title={user.email ? "Email" : "Phone"}
            subtitle={user.email ?? user.phone ?? "Not provided"}
            colors={colors}
            chevron
          />
        </Pressable>
        <Pressable onPress={onSignOut}>
          <Row icon="log-out" iconColor={colors.destructive} title="Sign out" colors={colors} />
        </Pressable>
      </Section>

      <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, textAlign: "center", marginTop: 24 }}>
        Vitu Movies · v1.0
      </Text>
    </ScrollView>
  );
}

function Section({ title, colors, children }: { title: string; colors: ReturnType<typeof useColors>; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 24 }}>
      <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_500Medium", fontSize: 11, letterSpacing: 1, marginBottom: 8, paddingHorizontal: 4 }}>
        {title.toUpperCase()}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {children}
      </View>
    </View>
  );
}

function Row({
  icon, iconColor, title, subtitle, chevron, colors,
}: {
  icon: keyof typeof Feather.glyphMap;
  iconColor?: string;
  title: string;
  subtitle?: string;
  chevron?: boolean;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View style={styles.row}>
      <Feather name={icon} size={18} color={iconColor ?? colors.foreground} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ color: colors.foreground, fontFamily: "Inter_500Medium", fontSize: 15 }}>{title}</Text>
        {subtitle ? (
          <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 2 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {chevron ? <Feather name="chevron-right" size={18} color={colors.mutedForeground} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { alignItems: "center", marginBottom: 8 },
  avatarBig: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 22, fontFamily: "Inter_700Bold", marginTop: 12 },
  phone: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 4 },
  card: { borderRadius: 12, borderWidth: 1, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", padding: 14 },
  divider: { height: 1, marginLeft: 14 },
  btn: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10 },
  h1: { fontSize: 24, fontFamily: "Inter_700Bold" },
});
