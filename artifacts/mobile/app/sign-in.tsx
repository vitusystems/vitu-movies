import Feather from "@expo/vector-icons/Feather";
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

const PASSWORD_POLICY_MESSAGE =
  "Use at least 8 characters, including at least one letter, one number, and one symbol.";

function getPasswordRequirements(password: string) {
  return [
    { key: "length", label: "At least 8 characters", met: password.length >= 8 },
    { key: "letter", label: "At least one letter", met: /[A-Za-z]/.test(password) },
    { key: "number", label: "At least one number", met: /\d/.test(password) },
    {
      key: "symbol",
      label: "At least one symbol (such as ! or #)",
      met: /[^A-Za-z0-9\s]/.test(password),
    },
  ];
}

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
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState("");
  const [verificationSent, setVerificationSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isBusy = isSubmitting || signInFetchStatus === "fetching" || signUpFetchStatus === "fetching";
  const passwordRequirements = getPasswordRequirements(password);
  const passwordIsValid = passwordRequirements.every((requirement) => requirement.met);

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
    if (mode === "sign-up") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddress.trim())) {
        setErrorMessage("Enter a valid email address.");
        return;
      }
      if (!passwordIsValid) {
        setErrorMessage(PASSWORD_POLICY_MESSAGE);
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage("The passwords do not match.");
        return;
      }
    }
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
      const codeResult = await signUp.verifications.sendEmailCode();
      if (codeResult.error) {
        setErrorMessage(codeResult.error.message ?? "Could not send the verification code.");
        return;
      }
      setVerificationSent(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Authentication failed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const verifySignUp = async () => {
    if (!code.trim() || isBusy) return;
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const verificationResult = await signUp.verifications.verifyEmailCode({ code: code.trim() });
      if (verificationResult.error) {
        setErrorMessage(verificationResult.error.message ?? "That verification code is invalid.");
        return;
      }
      if (signUp.status !== "complete") {
        setErrorMessage("Your account needs one more step before it can be activated.");
        return;
      }
      await signUp.finalize();
      finish();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "That verification code is invalid.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const resendSignUpCode = async () => {
    if (isBusy) return;
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const result = await signUp.verifications.sendEmailCode();
      if (result.error) {
        setErrorMessage(result.error.message ?? "Could not send a new verification code.");
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not send a new verification code.");
    } finally {
      setIsSubmitting(false);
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
              onChangeText={(value) => {
                setCode(value);
                setErrorMessage(null);
              }}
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
            {(errorMessage || clerkError) ? (
              <Text style={[styles.error, { color: colors.destructive }]}>{errorMessage ?? clerkError}</Text>
            ) : null}
            <Pressable
              onPress={resendSignUpCode}
              disabled={isBusy}
              style={{ alignItems: "center", marginTop: 16, opacity: isBusy ? 0.7 : 1 }}
            >
              <Text style={{ color: colors.primary, fontFamily: "Inter_500Medium", fontSize: 13 }}>
                {isBusy ? "Sending..." : "Send a new code"}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={{ marginTop: 32, gap: 16 }}>
              <Field
                label={mode === "sign-in" ? "Email or username" : "Email address"}
                value={emailAddress}
                onChangeText={(value) => {
                  setEmailAddress(value);
                  setErrorMessage(null);
                }}
                placeholder={mode === "sign-in" ? "you@example.com or username" : "you@example.com"}
                autoCapitalize="none"
                keyboardType={mode === "sign-in" ? "default" : "email-address"}
                colors={colors}
              />
              <Field
                label="Password"
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  setErrorMessage(null);
                }}
                placeholder={mode === "sign-up" ? "Letter, number, and symbol required" : "Enter your password"}
                secureTextEntry
                autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
                colors={colors}
              />
              {mode === "sign-up" && (
                <>
                  <View style={{ marginTop: -8, gap: 4 }}>
                    {passwordRequirements.map((requirement) => (
                      <Text
                        key={requirement.key}
                        style={{
                          color: requirement.met ? colors.primary : colors.mutedForeground,
                          fontFamily: "Inter_400Regular",
                          fontSize: 12,
                        }}
                      >
                        {requirement.met ? "✓" : "○"} {requirement.label}
                      </Text>
                    ))}
                  </View>
                  <Field
                    label="Confirm password"
                    value={confirmPassword}
                    onChangeText={(value) => {
                      setConfirmPassword(value);
                      setErrorMessage(null);
                    }}
                    placeholder="Enter your password again"
                    secureTextEntry
                    autoComplete="new-password"
                    colors={colors}
                  />
                  {confirmPassword.length > 0 && password !== confirmPassword && (
                    <Text style={[styles.error, { color: colors.destructive }]}>The passwords do not match.</Text>
                  )}
                </>
              )}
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
              setConfirmPassword("");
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
