import Feather from "@expo/vector-icons/Feather";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { setVjToken, vjJson } from "@/lib/vj-fetch";

export default function VjLoginScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const normalizedIdentifier = identifier.trim().toLowerCase();
    if (!normalizedIdentifier || !password) {
      Alert.alert("Missing info", "Enter the email or username and password provided by your admin.");
      return;
    }
    setBusy(true);
    try {
      const data = await vjJson<{ token: string; subAdmin: { displayName: string } }>(
        "/api/sub-admins/login",
        { method: "POST", body: JSON.stringify({ username: normalizedIdentifier, password }) },
      );
      await setVjToken(data.token);
      router.replace("/vj");
    } catch (err) {
      Alert.alert("Login failed", err instanceof Error ? err.message : "Invalid credentials");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 24, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={20}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 32 }}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Feather name="arrow-left" size={22} color={colors.foreground} />
          </Pressable>
        </View>

        <View style={{ alignItems: "center", marginBottom: 32 }}>
          <View style={[styles.logo, { backgroundColor: colors.card, borderColor: colors.primary }]}>
            <Feather name="film" size={32} color={colors.primary} />
          </View>
          <Text style={[styles.h1, { color: colors.foreground, marginTop: 16 }]}>VJ Sign In</Text>
          <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 13, marginTop: 6 }}>
            Use the email or username and password provided by your admin.
          </Text>
        </View>

        <View style={{ gap: 14 }}>
          <Field
            label="Email or username"
            value={identifier}
            onChangeText={setIdentifier}
            autoCapitalize="none"
            autoCorrect={false}
            colors={colors}
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            colors={colors}
          />
        </View>

        <Pressable
          onPress={submit}
          disabled={busy}
          style={({ pressed }) => [
            styles.btn,
            { backgroundColor: colors.primary, marginTop: 24, opacity: pressed || busy ? 0.7 : 1 },
          ]}
        >
          {busy
            ? <ActivityIndicator color={colors.primaryForeground} />
            : <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", fontSize: 15 }}>Sign in</Text>}
        </Pressable>

        <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 11, textAlign: "center", marginTop: 20, lineHeight: 16 }}>
          VJ accounts are created by admins. Contact the admin if you need access.
        </Text>
      </KeyboardAwareScrollView>
    </View>
  );
}

function Field({
  label, colors, ...input
}: {
  label: string;
  colors: ReturnType<typeof useColors>;
} & React.ComponentProps<typeof TextInput>) {
  return (
    <View>
      <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_500Medium", fontSize: 12, marginBottom: 6 }}>
        {label}
      </Text>
      <TextInput
        {...input}
        placeholderTextColor={colors.mutedForeground}
        style={[styles.input, { backgroundColor: colors.card, color: colors.foreground, borderColor: colors.border }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  logo: {
    width: 72, height: 72, borderRadius: 16,
    alignItems: "center", justifyContent: "center",
    borderWidth: 1,
  },
  h1: { fontSize: 26, fontFamily: "Inter_700Bold" },
  input: {
    borderWidth: 1, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 14,
    fontFamily: "Inter_500Medium", fontSize: 15,
  },
  btn: { paddingVertical: 14, borderRadius: 10, alignItems: "center" },
});
