import { useState, type FormEvent } from "react";
import { useAuth, useSignIn } from "@clerk/react";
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
import { setVjToken } from "@/lib/vj-fetch";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function readableSignInError(message: string) {
  if (/verification strategy is not valid for this account/i.test(message)) {
    return "This account needs another sign-in method. Try Google or another option.";
  }
  return message;
}

type UnifiedSignInFormProps = {
  onMoreOptions: () => void;
  redirectUrl?: string;
};

export default function UnifiedSignInForm({ onMoreOptions, redirectUrl = "/" }: UnifiedSignInFormProps) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { isLoaded } = useAuth();
  const { signIn } = useSignIn();
  const [, setLocation] = useLocation();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clerkIdentifier = identifier.trim();
    const normalizedIdentifier = identifier.trim().toLowerCase();
    if (!clerkIdentifier || !password || busy) return;

    setBusy(true);
    setErrorMessage(null);

    try {
      let response: Response;
      try {
        response = await fetch(`${basePath}/api/sub-admins/login`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: normalizedIdentifier, password }),
        });
      } catch {
        throw new Error("Could not reach the sign-in service. Check your connection and try again.");
      }

      const payload = await response.json().catch(() => null) as
        | { token?: unknown; error?: unknown }
        | null;

      if (response.ok) {
        if (typeof payload?.token !== "string" || !payload.token) {
          throw new Error("The VJ sign-in response was incomplete. Please try again.");
        }
        setVjToken(payload.token);
        setLocation("/vj/dashboard");
        return;
      }

      // A generic VJ 401 means these credentials may belong to a regular Clerk user.
      // Other failures must remain visible instead of silently changing auth systems.
      if (response.status !== 401) {
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error
            : "The sign-in service is temporarily unavailable. Please try again.",
        );
      }

      const result = await signIn.password({
        identifier: clerkIdentifier,
        password,
      });
      if (result.error) {
        setErrorMessage(readableSignInError(result.error.message || "The email/username or password is incorrect."));
        return;
      }

      if (signIn.status === "complete") {
        await signIn.finalize();
        setLocation(redirectUrl);
        return;
      }

      if (signIn.status === "needs_client_trust" || signIn.status === "needs_second_factor") {
        setErrorMessage("This account needs another verification step. Choose more sign-in options below.");
        return;
      }

      setErrorMessage("This account needs another sign-in step. Choose more sign-in options below.");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Sign-in failed. Please check your details and try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-8 sm:py-12">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.12),transparent_55%)]" />
      <Card className="w-full max-w-[420px] rounded-2xl border border-border/80 bg-card/95 shadow-xl shadow-black/20">
        <CardHeader className="space-y-3 px-6 pb-5 pt-8 text-center sm:px-8">
          <div className="text-sm font-black tracking-[0.22em] text-primary">VITU</div>
          <div className="space-y-1.5">
            <CardTitle className="text-2xl font-bold tracking-tight text-foreground">Welcome back</CardTitle>
            <CardDescription className="text-muted-foreground">
            Sign in to access your account.
            </CardDescription>
          </div>
        </CardHeader>
        <form onSubmit={submit}>
          <CardContent className="space-y-5 px-6 pb-7 sm:px-8">
            <div className="space-y-1.5">
              <Label htmlFor="sign-in-identifier" className="text-muted-foreground">
                Email or username
              </Label>
              <Input
                id="sign-in-identifier"
                type="text"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                autoComplete="username"
                placeholder="you@example.com or username"
                required
                disabled={!isLoaded || busy}
                className="h-11 rounded-lg border-input bg-background/80 text-foreground placeholder:text-muted-foreground/70 focus-visible:ring-primary/60"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sign-in-password" className="text-muted-foreground">
                Password
              </Label>
              <Input
                id="sign-in-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
                disabled={!isLoaded || busy}
                className="h-11 rounded-lg border-input bg-background/80 text-foreground placeholder:text-muted-foreground/70 focus-visible:ring-primary/60"
              />
            </div>
            {errorMessage && (
              <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-sm leading-relaxed text-destructive">
                {errorMessage}
              </p>
            )}
            <Button
              type="submit"
              className="h-11 w-full rounded-lg bg-primary font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
              disabled={!isLoaded || busy || !identifier.trim() || !password}
            >
              {busy ? "Signing in..." : "Sign In"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full rounded-lg border-border/80 bg-background/50 text-foreground hover:bg-muted"
              onClick={onMoreOptions}
            >
              Use Google or another sign-in method
            </Button>
            <p className="pt-1 text-center text-sm text-muted-foreground">
              Don&apos;t have an account?{" "}
              <Link href="/sign-up" className="font-medium text-primary hover:underline">
                Sign up
              </Link>
            </p>
          </CardContent>
        </form>
      </Card>
    </main>
  );
}