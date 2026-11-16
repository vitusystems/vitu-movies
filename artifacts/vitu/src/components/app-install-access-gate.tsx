import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { Button } from "@/components/ui/button";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const playStoreUrl =
  "https://play.google.com/store/apps/details?id=com.movies.vitusystems";

type AccessState = "checking" | "allowed" | "required" | "error";

export function AppInstallAccessGate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();
  const { signOut } = useClerk();
  const [state, setState] = useState<AccessState>("checking");

  const checkAccess = useCallback(async () => {
    if (!isLoaded || !isSignedIn || !userId) {
      setState("allowed");
      return;
    }

    try {
      const token = await getToken();
      if (!token) throw new Error("Sign-in token is unavailable.");

      const response = await fetch(`${basePath}/api/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Could not verify your app sign-in.");

      const user = (await response.json()) as {
        requiresAndroidAppInstall?: boolean;
      };
      setState(user.requiresAndroidAppInstall ? "required" : "allowed");
    } catch {
      setState("error");
    }
  }, [getToken, isLoaded, isSignedIn, userId]);

  useEffect(() => {
    if (!isLoaded) return;
    setState(isSignedIn ? "checking" : "allowed");
    void checkAccess();
  }, [checkAccess, isLoaded, isSignedIn, userId]);

  useEffect(() => {
    if (state !== "required") return;

    const interval = window.setInterval(() => void checkAccess(), 5000);
    const onFocus = () => void checkAccess();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [checkAccess, state]);

  if (!isLoaded || !isSignedIn || state === "allowed") return <>{children}</>;

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <section
        className="w-full max-w-md rounded-2xl border border-border bg-card p-7 text-center shadow-2xl"
        aria-labelledby="app-install-title"
      >
        <div className="mb-5 text-xl font-black tracking-tight text-primary">VITU</div>
        <h1 id="app-install-title" className="text-2xl font-bold text-foreground">
          {state === "checking"
            ? "Checking your app access"
            : state === "error"
              ? "Could not verify app sign-in"
              : "Install Vitu Movies to continue"}
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          {state === "checking"
            ? "Please wait while we check your account."
            : state === "error"
              ? "Check your connection and try again."
              : "Install the Android app, then sign in with this same account. This page will unlock automatically."}
        </p>
        {state === "required" && (
          <Button asChild className="mt-6 w-full">
            <a href={playStoreUrl} target="_blank" rel="noopener noreferrer">
              Install from Google Play
            </a>
          </Button>
        )}
        {state === "error" && (
          <Button className="mt-6 w-full" onClick={() => void checkAccess()}>
            Try again
          </Button>
        )}
        {state !== "checking" && (
          <Button
            variant="ghost"
            className="mt-3 w-full"
            onClick={() => void signOut()}
          >
            Sign out
          </Button>
        )}
      </section>
    </main>
  );
}
