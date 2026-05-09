import { Feather } from "@expo/vector-icons";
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
import { useUser } from "@/lib/user";
import { useCreateUser } from "@workspace/api-client-react";

export default function SignInScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { setUser } = useUser();

  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const create = useCreateUser();

  const onSubmit = async () => {
    const phoneTrim = phone.trim();
    const nameTrim = name.trim();
    if (!nameTrim || !phoneTrim) {
      Alert.alert("Missing info", "Please enter your name and phone number.");
      return;
    }
    if (phoneTrim.length < 7) {
      Alert.alert("Invalid phone", "Please enter a valid phone number.");
      return;
    }
    try {
      const u = await create.mutateAsync({ data: { phone: phoneTrim, name: nameTrim } });
      await setUser({ id: u.id, phone: u.phone, name: u.name });
      router.back();
    } catch (err) {
      Alert.alert("Sign in failed", err instanceof Error ? err.message : "Could not sign you in.");
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 24, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={20}
      >
        <View style={{ flexDirection: "row", justifyContent: "flex-end", marginBottom: 12 }}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Feather name="x" size={24} color={colors.foreground} />
          </Pressable>
        </View>

        <Text style={[styles.h1, { color: colors.foreground }]}>Sign in</Text>
        <Text style={[styles.sub, { color: colors.mutedForeground }]}>
          We&apos;ll use your phone number to keep track of your subscription and downloads.
        </Text>

        <View style={{ marginTop: 32, gap: 16 }}>
          <Field
            label="Your name"
            value={name}
            onChangeText={setName}
            placeholder="e.g. Jane Nakato"
            autoCapitalize="words"
            colors={colors}
          />
          <Field
            label="Phone number"
            value={phone}
            onChangeText={setPhone}
            placeholder="e.g. 0700123456"
            keyboardType="phone-pad"
            colors={colors}
          />
        </View>

        <Pressable
          onPress={onSubmit}
          disabled={create.isPending}
          style={({ pressed }) => [
            styles.btn,
            { backgroundColor: colors.primary, marginTop: 28, opacity: pressed || create.isPending ? 0.7 : 1 },
          ]}
        >
          {create.isPending ? (
            <ActivityIndicator color={colors.primaryForeground} />
          ) : (
            <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", fontSize: 15 }}>
              Continue
            </Text>
          )}
        </Pressable>

        <Text style={[styles.terms, { color: colors.mutedForeground }]}>
          By continuing you agree to receive subscription-related communications.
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
        style={[
          styles.input,
          {
            backgroundColor: colors.card,
            color: colors.foreground,
            borderColor: colors.border,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 30, fontFamily: "Inter_700Bold", marginTop: 4 },
  sub: { fontSize: 14, fontFamily: "Inter_400Regular", marginTop: 8, lineHeight: 20 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontFamily: "Inter_500Medium",
    fontSize: 15,
  },
  btn: { paddingVertical: 14, borderRadius: 10, alignItems: "center" },
  terms: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "center", marginTop: 16, lineHeight: 16 },
});
