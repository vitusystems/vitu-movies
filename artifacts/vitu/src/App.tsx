import { useEffect, useRef } from "react";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ClerkProvider, SignIn, SignUp, useClerk, useUser, useAuth } from "@clerk/react";
import { setAdminTokenGetter } from "@workspace/api-client-react";

setAdminTokenGetter(() => {
  try { return localStorage.getItem("vitu_admin_token"); } catch { return null; }
});
import { shadcn } from "@clerk/themes";
import { InstallBanner, PushNotificationPrompt, registerServiceWorker, useNewMoviesBadge } from "@/components/install-banner";
import NotFound from "@/pages/not-found";

import Home from "@/pages/home";
import MovieDetail from "@/pages/movie";
import Subscribe from "@/pages/subscribe";
import Profile from "@/pages/profile";

import AdminLogin from "@/pages/admin/login";
import AdminDashboard from "@/pages/admin/dashboard";
import AdminMovies from "@/pages/admin/movies";
import AdminSubscriptions from "@/pages/admin/subscriptions";
import AdminUsers from "@/pages/admin/users";
import AdminReferrals from "@/pages/admin/referrals";
import AdminPayments from "@/pages/admin/payments";
import AdminAnnouncements from "@/pages/admin/announcements";
import AdminSettings from "@/pages/admin/settings";
import AdminSubAdmins from "@/pages/admin/sub-admins";
import AdminWithdrawals from "@/pages/admin/withdrawals";
import VjLogin from "@/pages/vj/login";
import VjDashboard from "@/pages/vj/dashboard";
import VjMovies from "@/pages/vj/movies";
import VjUpload from "@/pages/vj/upload";
import VjWithdrawals from "@/pages/vj/withdrawals";
import Verify2FA, { isTwoFactorVerifiedLocal, markTwoFactorVerified, clearTwoFactorVerified } from "@/pages/verify-2fa";
import LegalPage from "@/pages/legal";

const queryClient = new QueryClient();

const clerkPubKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string;
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL as string | undefined;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "#4ade80",
    colorForeground: "#e8f5e2",
    colorMutedForeground: "#7aad82",
    colorDanger: "#ef4444",
    colorBackground: "#0d1f11",
    colorInput: "#16291a",
    colorInputForeground: "#e8f5e2",
    colorNeutral: "#1e3a24",
    fontFamily: "Inter, sans-serif",
    borderRadius: "0.5rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-[#0d1f11] border border-[#1e3a24] rounded-2xl w-[440px] max-w-full overflow-hidden shadow-[0_0_40px_rgba(74,222,128,0.1)]",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-[#e8f5e2] font-bold",
    headerSubtitle: "text-[#7aad82]",
    socialButtonsBlockButtonText: "text-[#e8f5e2]",
    socialButtonsBlockButton: "border-[#1e3a24] bg-[#16291a] hover:bg-[#1e3a24]",
    formFieldLabel: "text-[#b3d9bc]",
    formFieldInput: "bg-[#16291a] border-[#1e3a24] text-[#e8f5e2]",
    footerActionLink: "text-[#4ade80] hover:text-[#6ee78a]",
    footerActionText: "text-[#7aad82]",
    dividerText: "text-[#7aad82]",
    dividerLine: "bg-[#1e3a24]",
    identityPreviewEditButton: "text-[#4ade80]",
    formFieldSuccessText: "text-[#4ade80]",
    alertText: "text-[#e8f5e2]",
    alert: "border-[#1e3a24] bg-[#16291a]",
    logoBox: "mb-2",
    logoImage: "h-8",
    formButtonPrimary: "bg-[#4ade80] text-[#0d1f11] hover:bg-[#6ee78a] font-semibold",
    footerAction: "bg-transparent",
    otpCodeFieldInput: "bg-[#16291a] border-[#1e3a24] text-[#e8f5e2]",
    formFieldRow: "",
    main: "",
  },
};

function SignInPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
    </div>
  );
}

function SignUpPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} />
    </div>
  );
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);

  return null;
}

// Capture ?ref=CODE from the URL on every load, *before* the user signs in.
// Stored in localStorage and applied later by UserSyncOnSignIn on first /users/me sync.
function ReferralCapture() {
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const ref = url.searchParams.get("ref");
      if (ref && /^[A-Z0-9]{6,12}$/i.test(ref)) {
        localStorage.setItem("vitu_pending_ref", ref.toUpperCase());
      }
    } catch {}
  }, []);
  return null;
}

function UserSyncOnSignIn() {
  const { user, isLoaded, isSignedIn } = useUser();
  const { getToken } = useAuth();
  const syncedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user) return;
    if (syncedRef.current === user.id) return;

    async function sync() {
      if (!user) return;
      try {
        const token = await getToken();
        if (!token) return;

        // Pick up referral code (captured on landing in ReferralCapture, even pre-signup)
        let refCode: string | null = null;
        try {
          refCode = localStorage.getItem("vitu_pending_ref");
        } catch {}

        const meUrl = refCode
          ? `${basePath}/api/users/me?ref=${encodeURIComponent(refCode)}`
          : `${basePath}/api/users/me`;

        const meRes = await fetch(meUrl, {
          headers: { Authorization: `Bearer ${token}` },
        });

        // Only clear pending ref on a successful response so transient errors don't lose attribution
        if (meRes.ok && refCode) {
          try { localStorage.removeItem("vitu_pending_ref"); } catch {}
        }

        const email = user.emailAddresses?.[0]?.emailAddress ?? undefined;
        const name = user.fullName || user.firstName || "Vitu User";
        const avatarUrl = user.imageUrl ?? undefined;

        const updates: Record<string, string> = {};
        if (name) updates.name = name;
        if (email) updates.email = email;
        if (avatarUrl) updates.avatarUrl = avatarUrl;

        await fetch(`${basePath}/api/users/me`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(updates),
        });

        // Record this sign-in for analytics (once per session/user)
        const sessionKey = `vitu_signin_recorded_${user.id}`;
        if (!sessionStorage.getItem(sessionKey)) {
          await fetch(`${basePath}/api/users/signin-event`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => {});
          try { sessionStorage.setItem(sessionKey, "1"); } catch {}
        }

        syncedRef.current = user.id;
      } catch {}
    }

    sync();
  }, [isLoaded, isSignedIn, user, getToken]);

  return null;
}

function TwoFactorGate() {
  const { isLoaded, isSignedIn, user } = useUser();
  const { sessionId, getToken } = useAuth();
  const [location, setLocation] = useLocation();
  const checkedSessionRef = useRef<string | null>(null);

  // Admin (/admin/*) and VJ (/vj/*) portals use their own auth systems
  // independent of Clerk, so they are intentionally exempt from Clerk 2FA.
  const isExempt = (path: string) => {
    const exempt = ["/verify-2fa", "/sign-in", "/sign-up", "/terms", "/privacy", "/refund", "/vj", "/admin"];
    return exempt.some((p) => path === p || path.startsWith(`${p}/`));
  };

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user || !sessionId) return;
    if (isExempt(location)) return;

    // Fast path: this Clerk session is already known-verified locally.
    if (isTwoFactorVerifiedLocal(sessionId)) return;

    // First time we see this Clerk session: check server-side authoritative state.
    if (checkedSessionRef.current === sessionId) {
      // Already checked; not verified — redirect.
      setLocation("/verify-2fa");
      return;
    }
    checkedSessionRef.current = sessionId;
    (async () => {
      try {
        const token = await getToken();
        const r = await fetch(`${basePath}/api/two-factor/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const d = await r.json().catch(() => ({}));
        if (d?.verified) {
          markTwoFactorVerified(sessionId);
        } else {
          setLocation("/verify-2fa");
        }
      } catch {
        setLocation("/verify-2fa");
      }
    })();
  }, [isLoaded, isSignedIn, user, sessionId, location, setLocation, getToken]);

  // When Clerk session id changes (sign-out or new sign-in), drop the stale local flag.
  const prevSessionRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (prevSessionRef.current !== undefined && prevSessionRef.current !== sessionId) {
      clearTwoFactorVerified(prevSessionRef.current);
    }
    prevSessionRef.current = sessionId ?? null;
  }, [sessionId]);

  return null;
}

function PresenceHeartbeat() {
  const { isSignedIn, isLoaded } = useUser();
  const { getToken } = useAuth();

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;

    let cancelled = false;
    const ping = async () => {
      try {
        const token = await getToken();
        if (!token || cancelled) return;
        await fetch(`${basePath}/api/users/heartbeat`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {}
    };

    ping();
    const interval = setInterval(ping, 45_000);
    const onVisible = () => { if (document.visibilityState === "visible") ping(); };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isSignedIn, isLoaded, getToken]);

  return null;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/sign-in/*?" component={SignInPage} />
      <Route path="/sign-up/*?" component={SignUpPage} />
      <Route path="/movie/:id" component={MovieDetail} />
      <Route path="/subscribe" component={Subscribe} />
      <Route path="/profile" component={Profile} />
      <Route path="/terms">{() => <LegalPage which="terms" />}</Route>
      <Route path="/privacy">{() => <LegalPage which="privacy" />}</Route>
      <Route path="/refund">{() => <LegalPage which="refund" />}</Route>

      <Route path="/admin" component={AdminLogin} />
      <Route path="/admin/dashboard" component={AdminDashboard} />
      <Route path="/admin/movies" component={AdminMovies} />
      <Route path="/admin/subscriptions" component={AdminSubscriptions} />
      <Route path="/admin/users" component={AdminUsers} />
      <Route path="/admin/referrals" component={AdminReferrals} />
      <Route path="/admin/payments" component={AdminPayments} />
      <Route path="/admin/announcements" component={AdminAnnouncements} />
      <Route path="/admin/settings" component={AdminSettings} />
      <Route path="/admin/sub-admins" component={AdminSubAdmins} />
      <Route path="/admin/withdrawals" component={AdminWithdrawals} />

      <Route path="/vj" component={VjLogin} />
      <Route path="/vj/dashboard" component={VjDashboard} />
      <Route path="/vj/movies" component={VjMovies} />
      <Route path="/vj/upload" component={VjUpload} />
      <Route path="/vj/withdrawals" component={VjWithdrawals} />

      <Route path="/verify-2fa" component={Verify2FA} />

      <Route component={NotFound} />
    </Switch>
  );
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey!}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: {
          start: {
            title: "Welcome back to Vitu",
            subtitle: "Sign in to access premium African cinema",
          },
        },
        signUp: {
          start: {
            title: "Join Vitu Movies",
            subtitle: "Create your account to start watching",
          },
        },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ClerkQueryClientCacheInvalidator />
          <ReferralCapture />
          <UserSyncOnSignIn />
          <PresenceHeartbeat />
          <TwoFactorGate />
          <Router />
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

// Admin auth is now session-based: an admin must explicitly log in via /admin
// to receive a server-minted, expiring token. There is no client-side auto-grant.

function PwaBootstrap() {
  useEffect(() => { registerServiceWorker(); }, []);
  useNewMoviesBadge();
  return null;
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <PwaBootstrap />
      <ClerkProviderWithRoutes />
      <InstallBanner />
      <PushNotificationPrompt />
    </WouterRouter>
  );
}

export default App;
