import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@clerk/react";
import { Download } from "lucide-react";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const playStoreUrl =
  "https://play.google.com/store/apps/details?id=com.movies.vitusystems";

function isAppleMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function AppInstallAccessGate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const [installRequired, setInstallRequired] = useState(false);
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

  return (
    <>
      {children}
      {!isAppleMobile && isLoaded && isSignedIn && installRequired && (
        <aside
          role="region"
          aria-label="Get the Vitu Movies Android app"
          className="fixed inset-x-0 bottom-0 z-[60] min-h-[calc(6rem+env(safe-area-inset-bottom))] border-t border-primary/40 bg-background/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_30px_rgba(0,0,0,0.22)] backdrop-blur md:hidden"
          data-testid="get-android-app-banner"
        >
          <div className="mx-auto flex max-w-screen-sm items-center gap-3">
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
    </>
  );
}
