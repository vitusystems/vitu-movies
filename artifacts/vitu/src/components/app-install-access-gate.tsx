import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@clerk/react";
import { Download, Share, X } from "lucide-react";
import { useSiteSettings } from "@/hooks/use-settings";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const playStoreUrl =
  "https://play.google.com/store/apps/details?id=com.movies.vitusystems";
const ANDROID_BANNER_DISMISSED_KEY = "vitu_android_play_store_banner_hidden";
const IOS_BANNER_DISMISSED_KEY = "vitu_ios_webapp_banner_hidden";

function wasBannerDismissed(key: string): boolean {
  try {
    return localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}

function isAppleMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isInstalledWebApp(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches
    || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function AppInstallAccessGate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const { data: settings, isSuccess: settingsLoaded } = useSiteSettings();
  const [installRequired, setInstallRequired] = useState(false);
  const [androidBannerDismissed, setAndroidBannerDismissed] = useState(() =>
    wasBannerDismissed(ANDROID_BANNER_DISMISSED_KEY),
  );
  const [iosBannerDismissed, setIosBannerDismissed] = useState(() =>
    wasBannerDismissed(IOS_BANNER_DISMISSED_KEY),
  );
  const [showIosInstallSteps, setShowIosInstallSteps] = useState(false);
  const isAppleMobile = isAppleMobileDevice();

  const checkInstallStatus = useCallback(async () => {
    if (isAppleMobile) {
      setInstallRequired(false);
      return;
    }
    if (!isLoaded || !isSignedIn || !userId) {
      setInstallRequired(false);
      return;
    }

    try {
      const response = await fetch(`${basePath}/api/users/me`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!response.ok) return;

      const user = (await response.json()) as {
        requiresAndroidAppInstall?: boolean;
      };
      const required = user.requiresAndroidAppInstall === true;
      setInstallRequired(required);
    } catch {
      // Keep sign-in and normal browsing available if the account check is offline.
    }
  }, [isAppleMobile, isLoaded, isSignedIn, userId]);

  useEffect(() => {
    if (isAppleMobile) {
      setInstallRequired(false);
      return;
    }
    if (!isLoaded) return;
    if (!isSignedIn) {
      setInstallRequired(false);
      return;
    }
    setInstallRequired(true);
    void checkInstallStatus();
  }, [checkInstallStatus, isAppleMobile, isLoaded, isSignedIn, userId]);

  useEffect(() => {
    if (!installRequired) return;

    const interval = window.setInterval(() => void checkInstallStatus(), 5000);
    const onFocus = () => void checkInstallStatus();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [checkInstallStatus, installRequired]);

  const dismissBanner = (key: string, update: (dismissed: boolean) => void) => {
    update(true);
    try {
      localStorage.setItem(key, "true");
    } catch {
      // Keep the banner hidden for this page view if storage is unavailable.
    }
  };

  return (
    <>
      {children}
      {!isAppleMobile
        && isLoaded
        && isSignedIn
        && installRequired
        && settingsLoaded
        && settings.get_app_banner_enabled === "true"
        && !androidBannerDismissed && (
        <aside
          role="region"
          aria-label="Get the Vitu Movies Android app"
          className="fixed inset-x-0 bottom-0 z-[60] min-h-[calc(6rem+env(safe-area-inset-bottom))] border-t border-primary/40 bg-background/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_30px_rgba(0,0,0,0.22)] backdrop-blur md:hidden"
          data-testid="get-android-app-banner"
        >
          <button
            type="button"
            onClick={() => dismissBanner(ANDROID_BANNER_DISMISSED_KEY, setAndroidBannerDismissed)}
            aria-label="Hide Google Play app banner"
            className="absolute right-2 top-2 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            data-testid="button-hide-android-app-banner"
          >
            <X size={16} />
          </button>
          <div className="mx-auto flex max-w-screen-sm items-center gap-3 pr-5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Download size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Get the Vitu Movies app</p>
              <p className="text-xs text-muted-foreground">
                Install from Google Play and sign in to your account.
              </p>
            </div>
            <a
              href={playStoreUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Get Vitu Movies on Google Play"
              className="shrink-0 rounded-md transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <img
                src={`${basePath}/google-play-badge.png`}
                alt=""
                className="h-auto w-40"
                width={160}
                height={48}
              />
            </a>
          </div>
        </aside>
      )}
      {isAppleMobile
        && isLoaded
        && isSignedIn
        && !isInstalledWebApp()
        && !iosBannerDismissed && (
        <aside
          role="region"
          aria-label="Install the Vitu Movies web app"
          className="fixed inset-x-0 bottom-0 z-[60] border-t border-primary/40 bg-background/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_30px_rgba(0,0,0,0.22)] backdrop-blur md:hidden"
          data-testid="get-ios-webapp-banner"
        >
          <button
            type="button"
            onClick={() => dismissBanner(IOS_BANNER_DISMISSED_KEY, setIosBannerDismissed)}
            aria-label="Hide web app install banner"
            className="absolute right-2 top-2 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            data-testid="button-hide-ios-install-banner"
          >
            <X size={16} />
          </button>
          <div className="mx-auto flex max-w-screen-sm items-start gap-3 pr-5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Share size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Add Vitu to your Home Screen</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Install the web app for quick access on your iPhone.
              </p>
              <button
                type="button"
                onClick={() => setShowIosInstallSteps((visible) => !visible)}
                aria-expanded={showIosInstallSteps}
                aria-controls="ios-webapp-install-steps"
                className="mt-2 text-xs font-semibold text-primary underline-offset-4 hover:underline"
                data-testid="button-ios-install-instructions"
              >
                {showIosInstallSteps ? "Hide instructions" : "How to install"}
              </button>
              {showIosInstallSteps && (
                <ol id="ios-webapp-install-steps" className="mt-2 list-inside list-decimal space-y-1 text-xs leading-relaxed text-muted-foreground">
                  <li>Open this page in Safari and tap the Share button.</li>
                  <li>Choose “Add to Home Screen,” then tap “Add.”</li>
                </ol>
              )}
            </div>
          </div>
        </aside>
      )}
    </>
  );
}
