import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { VjScaffold } from "@/components/VjScaffold";
import { useColors } from "@/hooks/useColors";
import { getVjToken, vjJson, type VjEarnings, type VjWithdrawal } from "@/lib/vj-fetch";

const fmtUgx = (n: number) => `UGX ${n.toLocaleString()}`;
const MIN_WITHDRAW = 5000;

const STATUS_COLORS: Record<VjWithdrawal["status"], string> = {
  pending: "#fbbf24",
  approved: "#60a5fa",
  paid: "#4ade80",
  rejected: "#ef4444",
};

export default function VjWithdrawalsScreen() {
  const colors = useColors();
  const router = useRouter();

  const [items, setItems] = useState<VjWithdrawal[]>([]);
  const [earnings, setEarnings] = useState<VjEarnings | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showRequest, setShowRequest] = useState(false);

  const load = useCallback(async () => {
    const tok = await getVjToken();
    if (!tok) { router.replace("/vj/login"); return; }
    try {
      const [w, e] = await Promise.all([
        vjJson<{ withdrawals: VjWithdrawal[] }>("/api/withdrawals/me"),
        vjJson<VjEarnings>("/api/sub-admins/me/earnings"),
      ]);
      setItems(w.withdrawals ?? []);
      setEarnings(e);
    } catch { /* ignore */ }
    setLoading(false);
  }, [router]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <VjScaffold
      title="Withdrawals"
      back
      rightLabel="Request"
      onRight={() => {
        if ((earnings?.availableUgx ?? 0) < MIN_WITHDRAW) {
          Alert.alert("Not enough", `You need at least ${fmtUgx(MIN_WITHDRAW)} available to request a withdrawal.`);
          return;
        }
        setShowRequest(true);
      }}
    >
      {loading ? (
        <View style={[styles.center]}><ActivityIndicator color={colors.primary} /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(w) => String(w.id)}
          ListHeaderComponent={
            <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
              <View style={[styles.balanceCard, { backgroundColor: colors.primary }]}>
                <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_500Medium", fontSize: 12, opacity: 0.85 }}>
                  Available
                </Text>
                <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_700Bold", fontSize: 28, marginTop: 4 }}>
                  {fmtUgx(earnings?.availableUgx ?? 0)}
                </Text>
                <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 6, opacity: 0.85 }}>
                  Pending: {fmtUgx(earnings?.pendingUgx ?? 0)} · Paid: {fmtUgx(earnings?.paidUgx ?? 0)}
                </Text>
              </View>
              <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_500Medium", fontSize: 11, letterSpacing: 1, marginTop: 20 }}>
                HISTORY
              </Text>
            </View>
          }
          contentContainerStyle={{ paddingBottom: 40 }}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          ListEmptyComponent={
            <View style={[styles.center, { padding: 32 }]}>
              <Feather name="dollar-sign" size={42} color={colors.mutedForeground} />
              <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_500Medium", marginTop: 12, textAlign: "center" }}>
                No withdrawal requests yet
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border, marginHorizontal: 16 }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.foreground, fontFamily: "Inter_700Bold", fontSize: 16 }}>
                  {fmtUgx(item.amountUgx)}
                </Text>
                <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 4 }}>
                  {item.payoutMethod} · {item.payoutDetails}
                </Text>
                <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 2 }}>
                  {new Date(item.createdAt).toLocaleString()}
                </Text>
                {item.notes ? (
                  <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 4, fontStyle: "italic" }}>
                    “{item.notes}”
                  </Text>
                ) : null}
              </View>
              <View style={[styles.statusPill, { backgroundColor: `${STATUS_COLORS[item.status]}22`, borderColor: STATUS_COLORS[item.status] }]}>
                <Text style={{ color: STATUS_COLORS[item.status], fontFamily: "Inter_700Bold", fontSize: 10, letterSpacing: 0.5 }}>
                  {item.status.toUpperCase()}
                </Text>
              </View>
            </View>
          )}
        />
      )}

      <RequestModal
        visible={showRequest}
        onClose={() => setShowRequest(false)}
        onSubmitted={async () => { setShowRequest(false); await load(); }}
        max={earnings?.availableUgx ?? 0}
      />
    </VjScaffold>
  );
}

function RequestModal({ visible, onClose, onSubmitted, max }: {
  visible: boolean;
  onClose: () => void;
  onSubmitted: () => void;
  max: number;
}) {
  const colors = useColors();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("MTN Mobile Money");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const amt = parseInt(amount, 10);
    if (!amt || amt < MIN_WITHDRAW) {
      Alert.alert("Invalid amount", `Minimum withdrawal is ${fmtUgx(MIN_WITHDRAW)}.`);
      return;
    }
    if (amt > max) {
      Alert.alert("Too much", `You only have ${fmtUgx(max)} available.`);
      return;
    }
    if (!details.trim()) {
      Alert.alert("Missing details", "Please enter your payout phone or account.");
      return;
    }
    setBusy(true);
    try {
      await vjJson("/api/withdrawals", {
        method: "POST",
        body: JSON.stringify({
          amountUgx: amt,
          payoutMethod: method.trim(),
          payoutDetails: details.trim(),
        }),
      });
      setAmount(""); setDetails("");
      onSubmitted();
      Alert.alert("Requested", "Your withdrawal request has been submitted.");
    } catch (err) {
      Alert.alert("Failed", err instanceof Error ? err.message : "Could not submit request");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="formSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_500Medium", fontSize: 14 }}>Cancel</Text>
          </Pressable>
          <Text style={{ color: colors.foreground, fontFamily: "Inter_700Bold", fontSize: 16 }}>New Withdrawal</Text>
          <Pressable onPress={submit} disabled={busy} hitSlop={8}>
            <Text style={{ color: colors.primary, fontFamily: "Inter_700Bold", fontSize: 14 }}>
              {busy ? "..." : "Submit"}
            </Text>
          </Pressable>
        </View>
        <KeyboardAwareScrollView contentContainerStyle={{ padding: 20, gap: 16 }} bottomOffset={20}>
          <View>
            <Text style={[styles.modalLabel, { color: colors.mutedForeground }]}>Amount (UGX)</Text>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="number-pad"
              placeholder={`min ${MIN_WITHDRAW}, max ${max}`}
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, color: colors.foreground, borderColor: colors.border }]}
            />
            <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 4 }}>
              Available: {fmtUgx(max)}
            </Text>
          </View>
          <View>
            <Text style={[styles.modalLabel, { color: colors.mutedForeground }]}>Payout method</Text>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              {["MTN Mobile Money", "Airtel Money", "Bank"].map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setMethod(m)}
                  style={[
                    styles.methodChip,
                    {
                      backgroundColor: method === m ? colors.primary : colors.card,
                      borderColor: method === m ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={{
                    color: method === m ? colors.primaryForeground : colors.foreground,
                    fontFamily: "Inter_500Medium", fontSize: 12,
                  }}>
                    {m}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View>
            <Text style={[styles.modalLabel, { color: colors.mutedForeground }]}>
              {method === "Bank" ? "Account number & bank" : "Phone number"}
            </Text>
            <TextInput
              value={details}
              onChangeText={setDetails}
              placeholder={method === "Bank" ? "e.g. 1234567890 — Stanbic" : "e.g. 0700123456"}
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, color: colors.foreground, borderColor: colors.border }]}
            />
          </View>
        </KeyboardAwareScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  balanceCard: { padding: 20, borderRadius: 14 },
  row: { flexDirection: "row", alignItems: "flex-start", padding: 14, borderRadius: 12, borderWidth: 1 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, borderWidth: 1, marginLeft: 10 },
  modalHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1,
  },
  modalLabel: { fontFamily: "Inter_500Medium", fontSize: 11, letterSpacing: 0.5, marginBottom: 6 },
  input: {
    borderWidth: 1, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12,
    fontFamily: "Inter_500Medium", fontSize: 15,
  },
  methodChip: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1,
  },
});
