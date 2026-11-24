import Feather from "@expo/vector-icons/Feather";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { VjScaffold } from "@/components/VjScaffold";
import { VjAnalyticsCharts } from "@/components/VjAnalyticsCharts";
import { useColors } from "@/hooks/useColors";
import { getVjToken, setVjToken, vjJson, type SubAdminProfile, type VjAnalytics, type VjEarnings } from "@/lib/vj-fetch";

const fmtUgx = (n: number) => `UGX ${n.toLocaleString()}`;

export default function VjDashboard() {
  const colors = useColors();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState<SubAdminProfile | null>(null);
  const [earnings, setEarnings] = useState<VjEarnings | null>(null);
  const [analytics, setAnalytics] = useState<VjAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const tok = await getVjToken();
      if (!tok) { router.replace("/vj/login"); return; }
      const [me, e, a] = await Promise.all([
        vjJson<SubAdminProfile>("/api/sub-admins/me"),
        vjJson<VjEarnings>("/api/sub-admins/me/earnings"),
        vjJson<VjAnalytics>("/api/sub-admins/me/analytics"),
      ]);
      setProfile(me);
      setEarnings(e);
      setAnalytics(a);
      setError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not load";
      if (msg.toLowerCase().includes("unauthor") || msg.toLowerCase().includes("forbidden")) {
        await setVjToken(null);
        router.replace("/vj/login");
        return;
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const onLogout = () => {
    Alert.alert("Sign out?", "", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out", style: "destructive",
        onPress: async () => {
          try { await vjJson("/api/sub-admins/logout", { method: "POST" }); } catch { /* ignore */ }
          await setVjToken(null);
          router.replace("/vj/login");
        },
      },
    ]);
  };

  if (loading) {
    return (
      <VjScaffold title="VJ Dashboard">
        <View style={[styles.center]}><ActivityIndicator color={colors.primary} /></View>
      </VjScaffold>
    );
  }

  return (
    <VjScaffold title="VJ Dashboard" rightLabel="Sign out" onRight={onLogout}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {error ? (
          <View style={[styles.errorCard, { backgroundColor: colors.card, borderColor: colors.destructive }]}>
            <Feather name="alert-circle" size={18} color={colors.destructive} />
            <Text style={{ color: colors.foreground, fontFamily: "Inter_500Medium", marginLeft: 10, flex: 1 }}>
              {error}
            </Text>
          </View>
        ) : null}

        <Text style={{ color: colors.foreground, fontFamily: "Inter_700Bold", fontSize: 24 }}>
          Welcome, {profile?.displayName ?? ""}
        </Text>
        <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 13, marginTop: 4 }}>
          @{profile?.username}
        </Text>

        {/* Earnings cards */}
        <View style={{ marginTop: 20, gap: 10 }}>
          <View style={[styles.bigCard, { backgroundColor: colors.primary }]}>
            <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_500Medium", fontSize: 12, opacity: 0.85 }}>
              Unpaid balance
            </Text>
            <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_700Bold", fontSize: 32, marginTop: 4 }}>
              {fmtUgx(earnings?.availableUgx ?? 0)}
            </Text>
            <Pressable
              onPress={() => router.push("/vj/withdrawals")}
              style={{ marginTop: 14, alignSelf: "flex-start", backgroundColor: "rgba(0,0,0,0.2)", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 }}
            >
              <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>
                Withdraw funds →
              </Text>
            </Pressable>
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <Stat label="Qualified hours" value={(earnings?.watchHours ?? 0).toLocaleString()} colors={colors} />
            <Stat label="Movies" value={String(earnings?.movieCount ?? 0)} colors={colors} />
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Stat label="Gross earnings" value={fmtUgx(earnings?.grossUgx ?? 0)} colors={colors} />
            <Stat label="Reward / hour" value={fmtUgx(Math.floor((earnings?.ratePer1000WatchHoursUgx ?? 120000) / 1000))} colors={colors} />
          </View>
          <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>
              Withdrawals {earnings?.withdrawalUnlocked ? "unlocked" : "locked"}
            </Text>
            <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 4 }}>
              {(earnings?.watchHours ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} / 1,000 qualified hours
            </Text>
            <View style={{ height: 5, backgroundColor: colors.border, borderRadius: 8, marginTop: 8, overflow: "hidden" }}>
              <View style={{ height: "100%", width: `${Math.min(100, ((earnings?.watchHours ?? 0) / 1000) * 100)}%`, backgroundColor: colors.primary }} />
            </View>
          </View>
        </View>

        {analytics ? <VjAnalyticsCharts analytics={analytics} /> : null}

        {/* Actions */}
        <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>QUICK ACTIONS</Text>
        <View style={{ gap: 10 }}>
          <ActionRow icon="upload-cloud" title="Upload a movie" subtitle="Poster + video to Wasabi" onPress={() => router.push("/vj/upload")} colors={colors} />
          <ActionRow icon="film" title="My movies" subtitle="View your uploads & download counts" onPress={() => router.push("/vj/movies")} colors={colors} />
          <ActionRow icon="dollar-sign" title="Withdrawals" subtitle="Request a payout & view history" onPress={() => router.push("/vj/withdrawals")} colors={colors} />
        </View>

        <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, textAlign: "center", marginTop: 32, lineHeight: 16 }}>
          Rewards accrue at UGX 120 per qualified hour from paid titles watched by active subscribers. Withdrawals unlock at 1,000 qualified hours. Minimum request: UGX 5,000.
        </Text>
      </ScrollView>
    </VjScaffold>
  );
}

function Stat({ label, value, colors }: { label: string; value: string; colors: ReturnType<typeof useColors> }) {
  return (
    <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_500Medium", fontSize: 11 }}>{label}</Text>
      <Text style={{ color: colors.foreground, fontFamily: "Inter_700Bold", fontSize: 18, marginTop: 4 }}>{value}</Text>
    </View>
  );
}

function ActionRow({ icon, title, subtitle, onPress, colors }: {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionRow,
        { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={[styles.actionIcon, { backgroundColor: colors.secondary }]}>
        <Feather name={icon} size={18} color={colors.primary} />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 15 }}>{title}</Text>
        <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 2 }}>{subtitle}</Text>
      </View>
      <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  errorCard: { flexDirection: "row", alignItems: "center", padding: 12, borderRadius: 10, borderWidth: 1, marginBottom: 16 },
  bigCard: { padding: 18, borderRadius: 14 },
  statCard: { flex: 1, padding: 14, borderRadius: 12, borderWidth: 1 },
  sectionHeader: { fontFamily: "Inter_500Medium", fontSize: 11, letterSpacing: 1, marginTop: 28, marginBottom: 10 },
  actionRow: { flexDirection: "row", alignItems: "center", padding: 14, borderRadius: 12, borderWidth: 1 },
  actionIcon: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
});
