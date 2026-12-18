import Feather from "@expo/vector-icons/Feather";
import * as WebBrowser from "expo-web-browser";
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
import { useUser } from "@/lib/user";
import { isDownloadEligible } from "@/lib/downloads";
import {
  customFetch,
  useGetUserSubscription,
  useListSubscriptionPlans,
} from "@workspace/api-client-react";

const fmtUgx = (n: number) => `UGX ${n.toLocaleString()}`;
const UNLIMITED_DEVICE_PLANS = new Set(["1month", "1year", "lifetime"]);
const FOUR_DEVICE_PLANS = new Set(["1week", "3weeks"]);

function deviceAllowance(duration: string): string {
  if (UNLIMITED_DEVICE_PLANS.has(duration)) return "Unlimited devices";
  if (FOUR_DEVICE_PLANS.has(duration)) return "Up to 4 devices";
  return "Up to 2 devices";
}

function formatRemaining(expiresAt: string, now: number): string {
  const remainingMs = new Date(expiresAt).getTime() - now;
  if (remainingMs <= 0) return "Expired";
  const days = Math.floor(remainingMs / 86_400_000);
  const hours = Math.floor((remainingMs % 86_400_000) / 3_600_000);
  if (days > 0) return `${days}d ${hours}h remaining`;
  const minutes = Math.floor((remainingMs % 3_600_000) / 60_000);
  return `${hours}h ${minutes}m remaining`;
}

export default function SubscribeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useUser();
  const [busyPlanId, setBusyPlanId] = React.useState<number | null>(null);
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);
  const plans = useListSubscriptionPlans();
  const subStatus = useGetUserSubscription(user?.id ?? 0, {
    query: { enabled: !!user?.id, refetchInterval: 5_000 } as never,
  });

  const onSelect = async (planId: number, label: string) => {
    setBusyPlanId(planId);
    try {
      const result = await customFetch<{
        message: string;
        redirectUrl: string | null;
      }>("/api/payments/nylon/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      if (result.redirectUrl) {
        await WebBrowser.openBrowserAsync(result.redirectUrl);
      } else {
        Alert.alert("Payment request sent", result.message || "Approve the mobile-money prompt on your phone.");
      }
    } catch (error) {
      Alert.alert("Payment could not start", error instanceof Error ? error.message : `Could not start payment for ${label}.`);
    } finally {
      setBusyPlanId(null);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 100,
        paddingHorizontal: 16,
      }}
    >
      <Text style={[styles.h1, { color: colors.foreground }]}>Choose a plan</Text>
      <Text style={[styles.sub, { color: colors.mutedForeground }]}>
        Unlimited streaming. Offline downloads start with the 3-day plan.
      </Text>

      {subStatus.data?.isSubscribed ? (
        <View style={[styles.activeCard, { backgroundColor: colors.card, borderColor: colors.primary }]}>
          <Feather name="check-circle" size={20} color={colors.primary} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold" }}>
              Active: {subStatus.data.plan ?? "—"}
            </Text>
            <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 2 }}>
              {subStatus.data.isLifetime
                ? "Lifetime access"
                : subStatus.data.expiresAt
                  ? `${formatRemaining(subStatus.data.expiresAt, now)} · Expires ${new Date(subStatus.data.expiresAt).toLocaleDateString()}`
                  : ""}
            </Text>
          </View>
        </View>
      ) : null}

      {plans.isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <View style={{ marginTop: 16, gap: 10 }}>
          {(plans.data ?? []).map((p) => (
            <Pressable
              key={p.id}
              disabled={busyPlanId !== null}
              onPress={() => void onSelect(p.id, p.label)}
              style={({ pressed }) => [
                styles.planCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 16 }}>
                  {p.label}
                </Text>
                <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 2 }}>
                  {p.duration} · {deviceAllowance(p.duration)}
                </Text>
                <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 3 }}>
                  {isDownloadEligible(p.duration)
                    ? "Unlimited offline downloads included"
                    : "Offline downloads start with the 3-day plan"}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={{ color: colors.primary, fontFamily: "Inter_700Bold", fontSize: 16 }}>
                  {fmtUgx(p.priceUgx)}
                </Text>
                {busyPlanId === p.id ? (
                  <ActivityIndicator color={colors.primary} style={{ marginTop: 4 }} />
                ) : (
                  <Feather name="chevron-right" size={18} color={colors.mutedForeground} style={{ marginTop: 4 }} />
                )}
              </View>
            </Pressable>
          ))}
        </View>
      )}

      <Text style={[styles.disclaimer, { color: colors.mutedForeground }]}>
        Select a plan to continue to the configured secure payment page. Your access will be updated after payment is confirmed.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 26, fontFamily: "Inter_700Bold", marginTop: 4 },
  sub: { fontSize: 14, fontFamily: "Inter_400Regular", marginTop: 4 },
  activeCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 16,
  },
  planCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  disclaimer: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 24, lineHeight: 16 },
});
