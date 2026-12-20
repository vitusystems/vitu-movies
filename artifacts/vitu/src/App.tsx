import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ClerkProvider, SignIn, useClerk, useUser } from "@clerk/react";
import { ThemeProvider } from "next-themes";
import { setAdminTokenGetter } from "@workspace/api-client-react";
import { UploadWindowManager } from "@/components/upload-window-manager";
import { AppInstallAccessGate } from "@/components/app-install-access-gate";
import { AdminTabErrorBoundary } from "@/components/admin-tab-error-boundary";
import { getCurrentUserRecord } from "@/lib/current-user";

setAdminTokenGetter(() => {
  try { return localStorage.getItem("vitu_admin_token"); } catch { return null; }
});
import { shadcn } from "@clerk/themes";
import { PushNotificationPrompt, useNewMoviesBadge } from "@/components/install-banner";
const NotFound = lazy(() => import("@/pages/not-found"));
const Home = lazy(() => import("@/pages/home"));
const MovieDetail = lazy(() => import("@/pages/movie"));
const ShareTarget = lazy(() => import("@/pages/share-target"));
const Subscribe = lazy(() => import("@/pages/subscribe"));
const Profile = lazy(() => import("@/pages/profile"));
const MovieCollectionPage = lazy(() => import("@/pages/movie-collection"));
const AdminLogin = lazy(() => import("@/pages/admin/login"));
const AdminDashboard = lazy(() => import("@/pages/admin/dashboard"));
const AdminMovies = lazy(() => import("@/pages/admin/movies"));
const AdminSubscriptions = lazy(() => import("@/pages/admin/subscriptions"));
const AdminUsers = lazy(() => import("@/pages/admin/users"));
const AdminReferrals = lazy(() => import("@/pages/admin/referrals"));
const AdminPayments = lazy(() => import("@/pages/admin/payments"));
const AdminAnnouncements = lazy(() => import("@/pages/admin/announcements"));
const AdminSettings = lazy(() => import("@/pages/admin/settings"));
const AdminSubAdmins = lazy(() => import("@/pages/admin/sub-admins"));
const AdminWithdrawals = lazy(() => import("@/pages/admin/withdrawals"));
const VjLogin = lazy(() => import("@/pages/vj/login"));
const VjDashboard = lazy(() => import("@/pages/vj/dashboard"));
const VjMovies = lazy(() => import("@/pages/vj/movies"));
const VjUpload = lazy(() => import("@/pages/vj/upload"));
const VjWithdrawals = lazy(() => import("@/pages/vj/withdrawals"));
const LegalPage = lazy(() => import("@/pages/legal"));
const SignUpPage = lazy(() => import("@/pages/sign-up"));
const HelpPage = lazy(() => import("@/pages/help"));
const RequestMoviePage = lazy(() => import("@/pages/request-movie"));
const AdminHelpRequests = lazy(() => import("@/pages/admin/help-requests"));
const AdminMostSearched = lazy(() => import("@/pages/admin/most-searched"));
const DeveloperApiPage = lazy(() => import("@/pages/developer-api"));
const AdminDeveloperApiPage = lazy(async () => {
  const module = await import("@/pages/developer-api");
  return { default: module.AdminDeveloperApiPage };
});
const ApiDocumentationPage = lazy(() => import("@/pages/api-documentation"));
const AppGuidePage = lazy(() => import("@/pages/app-guide"));
import { AnnouncementPopup } from "@/components/announcement-popup";

const queryClient = new QueryClient();

const clerkPubKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string;
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL as string | undefined;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const ANONYMOUS_VISITOR_KEY = "vitu_anonymous_presence_id";

function getAnonymousVisitorId(): string | null {
  try {
    let visitorId = localStorage.getItem(ANONYMOUS_VISITOR_KEY);
    if (!visitorId || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitorId)) {
      visitorId = crypto.randomUUID();
      localStorage.setItem(ANONYMOUS_VISITOR_KEY, visitorId);
    }
    return visitorId;
  } catch {
    return null;
  }
}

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
    colorPrimary: "hsl(var(--primary))",
    colorForeground: "hsl(var(--foreground))",
    colorMutedForeground: "hsl(var(--muted-foreground))",
    colorDanger: "hsl(var(--destructive))",
    colorBackground: "hsl(var(--background))",
    colorInput: "hsl(var(--input))",
    colorInputForeground: "hsl(var(--foreground))",
    colorNeutral: "hsl(var(--secondary))",
    fontFamily: "Inter, sans-serif",
    borderRadius: "var(--radius)",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-card border border-border rounded-2xl w-[440px] max-w-full overflow-hidden shadow-xl",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-foreground font-bold",
    headerSubtitle: "text-muted-foreground",
    socialButtonsBlockButtonText: "text-foreground",
    socialButtonsBlockButton: "border-border bg-background hover:bg-muted",
    formFieldLabel: "text-muted-foreground",
    formFieldInput: "bg-background border-border text-foreground",
    footerActionLink: "text-primary hover:opacity-80",
    footerActionText: "text-muted-foreground",
    dividerText: "text-muted-foreground",
    dividerLine: "bg-border",
    identityPreviewEditButton: "text-primary",
    formFieldSuccessText: "text-primary",
    alertText: "text-foreground",
    alert: "border-border bg-muted",
    logoBox: "mb-2",
    logoImage: "h-8",
    formButtonPrimary: "bg-primary text-primary-foreground hover:opacity-90 font-semibold",
    footerAction: "bg-transparent",
    otpCodeFieldInput: "bg-background border-border text-foreground",
    formFieldRow: "",
    main: "",
  },
};

function SignInPage() {
  const { isLoaded } = useUser();
  const requestedReturnTo = new URLSearchParams(window.location.search).get("returnTo");
  const redirectUrl = requestedReturnTo?.startsWith("/") && !requestedReturnTo.startsWith("//")
    ? requestedReturnTo
    : "/";
  const isOAuthCallback = window.location.pathname.endsWith("/sso-callback");

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 py-12">
      <SignIn
        routing="path"
        path={`${basePath}/sign-in`}
        signUpUrl={`${basePath}/sign-up?returnTo=${encodeURIComponent(redirectUrl)}`}
        forceRedirectUrl={redirectUrl}
        fallbackRedirectUrl={redirectUrl}
      />
      {isOAuthCallback && !isLoaded && (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Completing your Google sign-in…
        </p>
      )}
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
  const syncedRef = useRef<string | null>(null);
  const syncingRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user) return;
    if (syncedRef.current === user.id || syncingRef.current === user.id) return;
    syncingRef.current = user.id;

    async function sync() {
      if (!user) return;
      try {
        const localUser = await getCurrentUserRecord(user.id);
        if (!localUser || syncingRef.current !== user.id) {
          if (syncingRef.current === user.id) syncingRef.current = null;
          return;
        }

        // The initial account lookup handles local-user creation and referrals.
        // Keep optional profile refresh and analytics off the first-screen path.
        syncedRef.current = user.id;
        syncingRef.current = null;
        window.setTimeout(() => {
          const email = user.emailAddresses?.[0]?.emailAddress ?? undefined;
          const name = user.fullName || user.firstName || "Vitu User";
          const avatarUrl = user.imageUrl ?? undefined;
          const updates: Record<string, string> = {};
          if (name) updates.name = name;
          if (email) updates.email = email;
          if (avatarUrl) updates.avatarUrl = avatarUrl;

          void fetch(`${basePath}/api/users/me`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify(updates),
          }).catch(() => {});

          let shouldRecordSignIn = false;
          const sessionKey = `vitu_signin_recorded_${user.id}`;
          try {
            if (!sessionStorage.getItem(sessionKey)) {
              sessionStorage.setItem(sessionKey, "1");
              shouldRecordSignIn = true;
            }
          } catch {
            shouldRecordSignIn = true;
          }
          if (shouldRecordSignIn) {
            void fetch(`${basePath}/api/users/signin-event`, {
              method: "POST",
              credentials: "same-origin",
            }).catch(() => {});
          }
        }, 350);
      } catch {
        if (syncingRef.current === user.id) syncingRef.current = null;
      }
    }

    sync();
  }, [isLoaded, isSignedIn, user]);

  return null;
}

function PresenceHeartbeat() {
  const { isSignedIn, isLoaded } = useUser();

  useEffect(() => {
    if (!isLoaded) return;

    let cancelled = false;
    const visitorId = getAnonymousVisitorId();
    if (!visitorId) return;
    const ping = async () => {
      try {
        if (cancelled) return;
        await fetch(`${basePath}/api/users/anonymous-heartbeat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ visitorId }),
        });
        if (isSignedIn) {
          await fetch(`${basePath}/api/users/heartbeat`, {
            method: "POST",
            credentials: "same-origin",
          });
        }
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
  }, [isSignedIn, isLoaded]);

  return null;
}

const SITE_VISIT_SESSION_KEY = "vitu_site_visit_recorded";

function SiteVisitRecorder() {
  const [path] = useLocation();
  const attemptedRef = useRef(false);

  useEffect(() => {
    const normalizedPath = path.split("?")[0].replace(/\/+$/, "") || "/";
    const internalPath = normalizedPath === "/admin"
      || normalizedPath.startsWith("/admin/")
      || normalizedPath === "/vj"
      || normalizedPath.startsWith("/vj/");
    if (internalPath || attemptedRef.current) return;

    try {
      const existing = sessionStorage.getItem(SITE_VISIT_SESSION_KEY);
      if (existing) {
        attemptedRef.current = true;
        return;
      }
      sessionStorage.setItem(SITE_VISIT_SESSION_KEY, `pending:${Date.now()}`);
    } catch {
      // Continue without browser storage; the in-memory guard still prevents duplicates.
    }

    attemptedRef.current = true;
    void fetch(`${basePath}/api/users/site-visit`, {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
    }).then((response) => {
      if (!response.ok) throw new Error("Site visit was not recorded");
      try {
        sessionStorage.setItem(SITE_VISIT_SESSION_KEY, "recorded");
      } catch {}
    }).catch(() => {
      attemptedRef.current = false;
      try {
        sessionStorage.removeItem(SITE_VISIT_SESSION_KEY);
      } catch {}
    });
  }, [path]);

  return null;
}

function Router() {
  return (
    <>
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">Loading…</div>}>
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/share-target" component={ShareTarget} />
      <Route path="/sign-in/*?" component={SignInPage} />
      <Route path="/sign-up/*?" component={SignUpPage} />
      <Route path="/m/:token" component={MovieDetail} />
      <Route path="/movie/:id" component={MovieDetail} />
      <Route path="/subscribe" component={Subscribe} />
      <Route path="/profile" component={Profile} />
      <Route path="/developer/api" component={DeveloperApiPage} />
      <Route path="/docs/api" component={ApiDocumentationPage} />
      <Route path="/guide" component={AppGuidePage} />
      <Route path="/translated">{() => <MovieCollectionPage kind="translated" />}</Route>
      <Route path="/clear-copies">{() => <MovieCollectionPage kind="clear-copies" />}</Route>
      <Route path="/terms">{() => <LegalPage which="terms" />}</Route>
      <Route path="/privacy">{() => <LegalPage which="privacy" />}</Route>
      <Route path="/refund">{() => <LegalPage which="refund" />}</Route>
      <Route path="/help" component={HelpPage} />
      <Route path="/request-movie" component={RequestMoviePage} />

      <Route path="/admin">{() => <AdminTabErrorBoundary><AdminLogin /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/dashboard">{() => <AdminTabErrorBoundary><AdminDashboard /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/movies">{() => <AdminTabErrorBoundary><AdminMovies /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/subscriptions">{() => <AdminTabErrorBoundary><AdminSubscriptions /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/users">{() => <AdminTabErrorBoundary><AdminUsers /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/referrals">{() => <AdminTabErrorBoundary><AdminReferrals /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/payments">{() => <AdminTabErrorBoundary><AdminPayments /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/announcements">{() => <AdminTabErrorBoundary><AdminAnnouncements /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/settings">{() => <AdminTabErrorBoundary><AdminSettings /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/sub-admins">{() => <AdminTabErrorBoundary><AdminSubAdmins /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/withdrawals">{() => <AdminTabErrorBoundary><AdminWithdrawals /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/help-requests">{() => <AdminTabErrorBoundary><AdminHelpRequests /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/most-searched">{() => <AdminTabErrorBoundary><AdminMostSearched /></AdminTabErrorBoundary>}</Route>
      <Route path="/admin/developer-api">{() => <AdminTabErrorBoundary><AdminDeveloperApiPage /></AdminTabErrorBoundary>}</Route>

      <Route path="/vj" component={VjLogin} />
      <Route path="/vj/dashboard" component={VjDashboard} />
      <Route path="/vj/movies" component={VjMovies} />
      <Route path="/vj/upload" component={VjUpload} />
      <Route path="/vj/withdrawals" component={VjWithdrawals} />

      <Route component={NotFound} />
    </Switch>
    </Suspense>
    <AnnouncementPopup />
    <UploadWindowManager />
    </>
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
          <SiteVisitRecorder />
          <AppInstallAccessGate>
            <Router />
          </AppInstallAccessGate>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

// Admin auth is now session-based: an admin must explicitly log in via /admin
// to receive a server-minted, expiring token. There is no client-side auto-grant.

function PwaBootstrap() {
  useNewMoviesBadge();
  return null;
}

function App() {
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("windowMode")) return;

    const elements = [document.documentElement, document.body, document.getElementById("root")]
      .filter((element): element is HTMLElement => element !== null);
    const previous = elements.map((element) => ({
      element,
      height: element.style.height,
      overflow: element.style.overflow,
    }));
    elements.forEach((element) => {
      element.style.height = "100%";
      element.style.overflow = "hidden";
    });

    return () => previous.forEach(({ element, height, overflow }) => {
      element.style.height = height;
      element.style.overflow = overflow;
    });
  }, []);

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      forcedTheme="dark"
      storageKey="vitu-theme-preference"
      disableTransitionOnChange
    >
      <WouterRouter base={basePath}>
        <PwaBootstrap />
        <ClerkProviderWithRoutes />
        <PushNotificationPrompt />
      </WouterRouter>
    </ThemeProvider>
  );
}

export default App;
