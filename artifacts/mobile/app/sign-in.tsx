import { Feather } from "@expo/vector-icons";
import { useAuth, useSignIn, useSignUp, useSSO } from "@clerk/expo";
import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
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
import { setVjToken, vjFetch } from "@/lib/vj-fetch";

WebBrowser.maybeCompleteAuthSession();

export default function SignInScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { signIn, errors: signInErrors, fetchStatus: signInFetchStatus } = useSignIn();
  const { signUp, errors: signUpErrors, fetchStatus: signUpFetchStatus } = useSignUp();
  const { startSSOFlow } = useSSO();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [emailAddress, setEmailAddress] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [verificationSent, setVerificationSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isBusy = isSubmitting || signInFetchStatus === "fetching" || signUpFetchStatus === "fetching";

  const finish = useCallback(() => {
    router.replace("/(tabs)/profile");
  }, [router]);

  useEffect(() => {
    if (isLoaded && isSignedIn) finish();
  }, [finish, isLoaded, isSignedIn]);

  if (!isLoaded || isSignedIn) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const onSubmit = async () => {
    if (isBusy) return;
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      if (mode === "sign-in") {
        const vjResponse = await vjFetch("/api/sub-admins/login", {
          method: "POST",
          body: JSON.stringify({
            username: emailAddress.trim().toLowerCase(),
            password,
          }),
        });
        const vjPayload = await vjResponse.json().catch(() => null) as
          | { token?: unknown; error?: unknown }
          | null;

        if (vjResponse.ok) {
          if (typeof vjPayload?.token !== "string" || !vjPayload.token) {
            setErrorMessage("The VJ sign-in response was incomplete. Please try again.");
            return;
          }
          await setVjToken(vjPayload.token);
          router.replace("/vj");
          return;
        }

        if (vjResponse.status !== 401) {
          setErrorMessage(
            typeof vjPayload?.error === "string"
              ? vjPayload.error
              : "The sign-in service is temporarily unavailable. Please try again.",
          );
          return;
        }

        const result = await signIn.password({ emailAddress: emailAddress.trim(), password });
        if (result.error) {
          setErrorMessage(result.error.message ?? "Could not sign in.");
          return;
        }
        if (signIn.status === "complete") {
          await signIn.finalize();
          finish();
        } else if (signIn.status === "needs_client_trust") {
          setErrorMessage("A verification step is required. Check your email and try again.");
        } else if (signIn.status === "needs_second_factor") {
          setErrorMessage("Multi-factor authentication is enabled for this account. Complete it on the website first.");
        }
        return;
      }

      const result = await signUp.password({ emailAddress: emailAddress.trim(), password });
      if (result.error) {
        setErrorMessage(result.error.message ?? "Could not create your account.");
        return;
      }
      await signUp.verifications.sendEmailCode();
      setVerificationSent(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Authentication failed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const verifySignUp = async () => {
    setErrorMessage(null);
    try {
      await signUp.verifications.verifyEmailCode({ code: code.trim() });
      if (signUp.status !== "complete") {
        setErrorMessage("Your account needs one more step before it can be activated.");
        return;
      }
      await signUp.finalize();
      finish();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "That verification code is invalid.");
    }
  };

  const signInWithGoogle = useCallback(async () => {
    setErrorMessage(null);
    try {
      const { createdSessionId, setActive } = await startSSOFlow({
        strategy: "oauth_google",
        redirectUrl: AuthSession.makeRedirectUri({ scheme: "mobile" }),
      });
      if (createdSessionId) {
        await setActive?.({ session: createdSessionId });
        finish();
      } else {
        setErrorMessage("Google sign-in needs one more step. Please finish the setup and try again.");
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Google sign-in failed.");
    }
  }, [finish, startSSOFlow]);

  const clerkError =
    mode === "sign-in"
      ? signInErrors.fields.identifier?.message ?? signInErrors.fields.password?.message
      : signUpErrors.fields.emailAddress?.message ?? signUpErrors.fields.password?.message;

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

        <Text style={[styles.h1, { color: colors.foreground }]}>
          {verificationSent ? "Verify your email" : mode === "sign-in" ? "Welcome back" : "Create your account"}
        </Text>
        <Text style={[styles.sub, { color: colors.mutedForeground }]}>
          {verificationSent
            ? `Enter the code we sent to ${emailAddress.trim()}.`
            : "Use the same Vitu account you use on the website."}
        </Text>

        {verificationSent ? (
          <>
            <Field
              label="Verification code"
              value={code}
              onChangeText={setCode}
              placeholder="Enter the code from your email"
              keyboardType="number-pad"
              colors={colors}
            />
            <Pressable
              onPress={verifySignUp}
              disabled={!code.trim() || isBusy}
              style={({ pressed }) => [
                styles.btn,
                { backgroundColor: colors.primary, marginTop: 28, opacity: pressed || isBusy ? 0.7 : 1 },
              ]}
            >
              {isBusy ? <ActivityIndicator color={colors.primaryForeground} /> : (
                <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", fontSize: 15 }}>
                  Verify email
                </Text>
              )}
            </Pressable>
            <Pressable onPress={() => void signUp.verifications.sendEmailCode()} style={{ alignItems: "center", marginTop: 16 }}>
              <Text style={{ color: colors.primary, fontFamily: "Inter_500Medium", fontSize: 13 }}>Send a new code</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={{ marginTop: 32, gap: 16 }}>
              <Field
                label={mode === "sign-in" ? "Email or username" : "Email address"}
                value={emailAddress}
                onChangeText={setEmailAddress}
                placeholder={mode === "sign-in" ? "you@example.com or username" : "you@example.com"}
                autoCapitalize="none"
                keyboardType={mode === "sign-in" ? "default" : "email-address"}
                colors={colors}
              />
              <Field
                label="Password"
                value={password}
                onChangeText={setPassword}
                placeholder={mode === "sign-up" ? "At least 8 characters" : "Enter your password"}
                secureTextEntry
                colors={colors}
              />
            </View>

            {(errorMessage || clerkError) ? (
              <Text style={[styles.error, { color: colors.destructive }]}>{errorMessage ?? clerkError}</Text>
            ) : null}

            <Pressable
              onPress={onSubmit}
              disabled={!emailAddress.trim() || !password || isBusy}
              style={({ pressed }) => [
                styles.btn,
                { backgroundColor: colors.primary, marginTop: 28, opacity: pressed || isBusy ? 0.7 : 1 },
              ]}
            >
              {isBusy ? <ActivityIndicator color={colors.primaryForeground} /> : (
                <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", fontSize: 15 }}>
                  {mode === "sign-in" ? "Sign in" : "Create account"}
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={signInWithGoogle}
              disabled={isBusy}
              style={[styles.googleButton, { borderColor: colors.border, backgroundColor: colors.card }]}
            >
              <Feather name="globe" size={17} color={colors.foreground} />
              <Text style={{ color: colors.foreground, fontFamily: "Inter_500Medium", fontSize: 14 }}>
                Continue with Google
              </Text>
            </Pressable>
            {mode === "sign-up" ? <View nativeID="clerk-captcha" /> : null}
          </>
        )}

        {!verificationSent ? (
          <Pressable
            onPress={() => {
              setMode(mode === "sign-in" ? "sign-up" : "sign-in");
              setErrorMessage(null);
            }}
            style={{ alignItems: "center", marginTop: 20 }}
          >
            <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_400Regular", fontSize: 13 }}>
              {mode === "sign-in" ? "New to Vitu? " : "Already have an account? "}
              <Text style={{ color: colors.primary, fontFamily: "Inter_600SemiBold" }}>
                {mode === "sign-in" ? "Create an account" : "Sign in"}
              </Text>
            </Text>
          </Pressable>
        ) : null}

        <Text style={[styles.terms, { color: colors.mutedForeground }]}>
          Your Vitu account keeps your subscription, referrals, and downloads available across devices.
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
  googleButton: {
    marginTop: 12,
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  error: { fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 12, lineHeight: 18 },
  terms: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "center", marginTop: 16, lineHeight: 16 },
});
