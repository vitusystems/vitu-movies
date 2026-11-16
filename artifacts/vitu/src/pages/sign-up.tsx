import { useState, type FormEvent } from "react";
import { HandleSSOCallback, useAuth, useSignUp } from "@clerk/react";
import { Link, useLocation } from "wouter";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordRequirements } from "@/components/password-requirements";
import {
  isValidAccountPassword,
  PASSWORD_POLICY_MESSAGE,
} from "@/lib/password-policy";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function SignUpPage() {
  const [location, setLocation] = useLocation();
  const { isLoaded, isSignedIn } = useAuth();
  const { signUp, fetchStatus } = useSignUp();
  const [emailAddress, setEmailAddress] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationSent, setVerificationSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const requestedReturnTo = new URLSearchParams(window.location.search).get("returnTo");
  const redirectTo = requestedReturnTo?.startsWith("/") && !requestedReturnTo.startsWith("//")
    ? requestedReturnTo
    : "/";

  const isFetching = busy || fetchStatus === "fetching";
  const isSsoCallback = location.endsWith("/sso-callback");

  if (isSsoCallback) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <HandleSSOCallback
          navigateToApp={() => setLocation("/install-app-required")}
          navigateToSignIn={() => setLocation("/sign-in")}
          navigateToSignUp={() => setLocation("/sign-up")}
        />
      </div>
    );
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const normalizedEmail = emailAddress.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMessage("Enter a valid email address.");
      return;
    }
    if (!isValidAccountPassword(password)) {
      setErrorMessage(PASSWORD_POLICY_MESSAGE);
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage("The passwords do not match.");
      return;
    }
    if (!isLoaded || isFetching) return;

    setBusy(true);
    try {
      const createResult = await signUp.password({
        emailAddress: normalizedEmail,
        password,
      });
      if (createResult.error) {
        setErrorMessage(createResult.error.message || "Could not create your account.");
        return;
      }

      if (signUp.status === "complete") {
        const finalizeResult = await signUp.finalize();
        if (finalizeResult.error) {
          setErrorMessage(finalizeResult.error.message || "Your account could not be activated.");
          return;
        }
        setLocation("/install-app-required");
        return;
      }

      if (!signUp.unverifiedFields.includes("email_address")) {
        setErrorMessage("Your account needs another verification step. Please try another sign-up option.");
        return;
      }

      const verificationResult = await signUp.verifications.sendEmailCode();
      if (verificationResult.error) {
        setErrorMessage(verificationResult.error.message || "Could not send the verification code.");
        return;
      }
      setVerificationSent(true);
      setStatusMessage(`A verification code was sent to ${normalizedEmail}.`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not create your account.");
    } finally {
      setBusy(false);
    }
  };

  const verifyEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    if (!verificationCode.trim() || isFetching) return;

    setBusy(true);
    try {
      const verifyResult = await signUp.verifications.verifyEmailCode({
        code: verificationCode.trim(),
      });
      if (verifyResult.error) {
        setErrorMessage(verifyResult.error.message || "That verification code is invalid.");
        return;
      }
      if (signUp.status !== "complete") {
        setErrorMessage("Your account needs one more step before it can be activated.");
        return;
      }

      const finalizeResult = await signUp.finalize();
      if (finalizeResult.error) {
        setErrorMessage(finalizeResult.error.message || "Your account could not be activated.");
        return;
      }
      setLocation("/install-app-required");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "That verification code is invalid.");
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    if (isFetching) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const result = await signUp.verifications.sendEmailCode();
      if (result.error) {
        setErrorMessage(result.error.message || "Could not send a new verification code.");
        return;
      }
      setStatusMessage("A new verification code has been sent.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not send a new verification code.");
    } finally {
      setBusy(false);
    }
  };

  const startGoogleSignup = async () => {
    if (!isLoaded || isFetching) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const result = await signUp.sso({
        strategy: "oauth_google",
        redirectUrl: `${window.location.origin}${basePath}/install-app-required`,
        redirectCallbackUrl: `${window.location.origin}${basePath}/sign-up/sso-callback`,
      });
      if (result.error) {
        setErrorMessage(result.error.message || "Google sign-up is unavailable right now.");
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Google sign-up failed.");
    } finally {
      setBusy(false);
    }
  };

  const startOver = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const result = await signUp.reset();
      if (result.error) {
        setErrorMessage(result.error.message || "Could not restart sign-up.");
        return;
      }
      setVerificationSent(false);
      setVerificationCode("");
      setPassword("");
      setConfirmPassword("");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not restart sign-up.");
    } finally {
      setBusy(false);
    }
  };

  if (isLoaded && isSignedIn) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
        <Card className="w-full max-w-md border-border bg-card shadow-2xl">
          <CardHeader className="text-center">
            <CardTitle className="text-2xl font-bold text-foreground">You’re already signed in</CardTitle>
            <CardDescription className="text-muted-foreground">Continue to Vitu Movies.</CardDescription>
          </CardHeader>
          <CardContent>
        <Button className="w-full" onClick={() => setLocation(redirectTo)}>Continue to Vitu</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <Card className="w-full max-w-md border-border bg-card shadow-2xl">
        <CardHeader className="space-y-2 text-center">
          <div className="text-xl font-black tracking-tight text-primary">VITU</div>
          <CardTitle className="text-2xl font-bold text-foreground">
            {verificationSent ? "Verify your email" : "Join Vitu Movies"}
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {verificationSent
              ? `Enter the code sent to ${emailAddress.trim()}.`
              : "Create your account to start watching."}
          </CardDescription>
        </CardHeader>

        {verificationSent ? (
          <form onSubmit={verifyEmail} noValidate>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="sign-up-verification-code">Email verification code</Label>
                <Input
                  id="sign-up-verification-code"
                  value={verificationCode}
                  onChange={(event) => {
                    setVerificationCode(event.target.value);
                    setErrorMessage(null);
                    setStatusMessage(null);
                  }}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  required
                  disabled={isFetching}
                />
              </div>
              {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
              {statusMessage && <p role="status" className="text-sm text-primary">{statusMessage}</p>}
              <Button type="submit" className="w-full" disabled={!isLoaded || isFetching || !verificationCode.trim()}>
                {isFetching ? "Verifying..." : "Verify email"}
              </Button>
              <Button type="button" variant="outline" className="w-full" onClick={resendCode} disabled={isFetching}>
                Send a new code
              </Button>
              <button
                type="button"
                onClick={() => void startOver()}
                className="w-full text-center text-sm text-muted-foreground hover:text-foreground"
                disabled={isFetching}
              >
                Use a different email address
              </button>
            </CardContent>
          </form>
        ) : (
          <form onSubmit={submit} noValidate>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="sign-up-email">Email address</Label>
                <Input
                  id="sign-up-email"
                  type="email"
                  value={emailAddress}
                  onChange={(event) => {
                    setEmailAddress(event.target.value);
                    setErrorMessage(null);
                    setStatusMessage(null);
                  }}
                  autoComplete="email"
                  required
                  disabled={!isLoaded || isFetching}
                  className="border-input bg-background text-foreground"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sign-up-password">Password</Label>
                <Input
                  id="sign-up-password"
                  type="password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setErrorMessage(null);
                    setStatusMessage(null);
                  }}
                  autoComplete="new-password"
                  aria-describedby="sign-up-password-requirements"
                  required
                  disabled={!isLoaded || isFetching}
                  className="border-input bg-background text-foreground"
                />
                <div id="sign-up-password-requirements">
                  <PasswordRequirements password={password} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="sign-up-confirm-password">Confirm password</Label>
                <Input
                  id="sign-up-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    setErrorMessage(null);
                    setStatusMessage(null);
                  }}
                  autoComplete="new-password"
                  required
                  disabled={!isLoaded || isFetching}
                  className="border-input bg-background text-foreground"
                />
                {confirmPassword && password !== confirmPassword && (
                  <p className="text-xs text-destructive">The passwords do not match.</p>
                )}
              </div>
              {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
              {statusMessage && <p role="status" className="text-sm text-primary">{statusMessage}</p>}
              <div id="clerk-captcha" />
              <Button
                type="submit"
                className="w-full bg-primary font-semibold text-primary-foreground hover:opacity-90"
                disabled={!isLoaded || isFetching || !emailAddress.trim() || !password || !confirmPassword}
              >
                {isFetching ? "Creating account..." : "Create account"}
              </Button>
              <div className="relative py-1 text-center text-xs text-muted-foreground">
                <span className="relative z-10 bg-card px-2">or</span>
                <span aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-border" />
              </div>
              <Button
                type="button"
                variant="outline"
                className="w-full border-border bg-background text-foreground hover:bg-muted"
                onClick={startGoogleSignup}
                disabled={!isLoaded || isFetching}
              >
                Continue with Google
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Need another provider?{" "}
                <Link href="/sign-in/options" className="font-medium text-primary hover:underline">
                  See all sign-in options
                </Link>
              </p>
              <p className="text-center text-sm text-muted-foreground">
                Already have an account?{" "}
                <Link href="/sign-in" className="font-medium text-primary hover:underline">
                  Sign in
                </Link>
              </p>
            </CardContent>
          </form>
        )}
      </Card>
    </div>
  );
}