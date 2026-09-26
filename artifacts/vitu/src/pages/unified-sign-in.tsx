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

type UnifiedSignInFormProps = {
  onMoreOptions: () => void;
};

export default function UnifiedSignInForm({ onMoreOptions }: UnifiedSignInFormProps) {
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
        setErrorMessage(result.error.message || "The email/username or password is incorrect.");
        return;
      }

      if (signIn.status === "complete") {
        await signIn.finalize();
        setLocation("/");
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
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <Card className="w-full max-w-md border-[#1e3a24] bg-[#0d1f11] shadow-2xl">
        <CardHeader className="space-y-2 text-center">
          <div className="text-xl font-black tracking-tight text-[#4ade80]">VITU</div>
          <CardTitle className="text-2xl font-bold text-[#e8f5e2]">Welcome back to Vitu</CardTitle>
          <CardDescription className="text-[#7aad82]">
            Sign in to access your account.
          </CardDescription>
        </CardHeader>
        <form onSubmit={submit}>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="sign-in-identifier" className="text-[#b3d9bc]">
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
                className="border-[#1e3a24] bg-[#16291a] text-[#e8f5e2]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sign-in-password" className="text-[#b3d9bc]">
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
                className="border-[#1e3a24] bg-[#16291a] text-[#e8f5e2]"
              />
            </div>
            {errorMessage && (
              <p role="alert" className="text-sm text-destructive">
                {errorMessage}
              </p>
            )}
            <Button
              type="submit"
              className="w-full bg-[#4ade80] font-semibold text-[#0d1f11] hover:bg-[#6ee78a]"
              disabled={!isLoaded || busy || !identifier.trim() || !password}
            >
              {busy ? "Signing in..." : "Sign In"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full border-[#1e3a24] bg-[#16291a] text-[#e8f5e2] hover:bg-[#1e3a24]"
              onClick={onMoreOptions}
            >
              Use Google or another sign-in method
            </Button>
            <p className="text-center text-sm text-[#7aad82]">
              Don&apos;t have an account?{" "}
              <Link href="/sign-up" className="font-medium text-[#4ade80] hover:underline">
                Sign up
              </Link>
            </p>
          </CardContent>
        </form>
      </Card>
    </div>
  );
}