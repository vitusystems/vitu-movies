import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Download, X, Bell, BellOff } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const PUSH_DISMISSED_KEY = "vitu_push_dismissed";
const LAST_SEEN_KEY = "vitu_last_seen_movies";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

async function getVapidPublicKey(): Promise<string | null> {
  try {
    const res = await fetch(`${basePath}/api/push/vapid-public-key`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.publicKey ?? null;
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const buf = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i);
  return buf;
}

export async function subscribeToPush(): Promise<{ ok: boolean; reason?: string }> {
  if (!("serviceWorker" in navigator)) return { ok: false, reason: "Service workers not supported on this browser." };
  if (!("PushManager" in window)) return { ok: false, reason: "Push notifications are not supported on this browser. On iPhone, install the app to your Home Screen first." };
  if (!("Notification" in window)) return { ok: false, reason: "Notifications are not supported on this browser." };

  try {
    const permission = await Notification.requestPermission();
    if (permission === "denied") {
      return { ok: false, reason: "Notifications are blocked. Enable them in your browser/app settings and try again." };
    }
    if (permission !== "granted") return { ok: false, reason: "Notification permission was not granted." };

    const reg = await navigator.serviceWorker.ready;
    const vapidKey = await getVapidPublicKey();
    if (!vapidKey) return { ok: false, reason: "Could not load VAPID key from server." };

    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
    }

    const res = await fetch(`${basePath}/api/push/subscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(subscription.toJSON()),
    });
    if (!res.ok) return { ok: false, reason: `Server rejected subscription (${res.status}).` };

    return { ok: true };
  } catch (err: any) {
    return { ok: false, reason: err?.message ?? "Failed to enable notifications." };
  }
}

export async function unsubscribeFromPush(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return true;
    await fetch(`${basePath}/api/push/unsubscribe`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    });
    await sub.unsubscribe();
    return true;
  } catch {
    return false;
  }
}

async function fetchTotalMovies(): Promise<number> {
  try {
    const res = await fetch(`${basePath}/api/movies?limit=1`);
    if (!res.ok) return 0;
    const data = await res.json();
    return data.total ?? 0;
  } catch {
    return 0;
  }
}

async function syncBadge(forceUnread?: number): Promise<number> {
  let unread = 0;
  if (typeof forceUnread === "number") {
    unread = Math.max(0, forceUnread);
  } else {
    const total = await fetchTotalMovies();
    const lastSeen = parseInt(localStorage.getItem(LAST_SEEN_KEY) ?? "0", 10);
    unread = Math.max(0, total - lastSeen);
  }

  if ("setAppBadge" in navigator) {
    try {
      unread > 0
        ? await (navigator as any).setAppBadge(unread)
        : await (navigator as any).clearAppBadge();
    } catch {}
  }

  if ("serviceWorker" in navigator) {
    const reg = await navigator.serviceWorker.ready.catch(() => null);
    reg?.active?.postMessage({ type: "SET_BADGE", count: unread });
  }
  return unread;
}

export function useNewMoviesBadge() {
  useEffect(() => {
    syncBadge();
    const interval = setInterval(() => { syncBadge(); }, 60 * 1000);

    const onPush = (event: MessageEvent) => {
      if (event.data?.type === "PUSH_RECEIVED") {
        syncBadge();
        try {
          const pattern = event.data.vibrate ?? [300, 120, 300, 120, 500];
          if ("vibrate" in navigator) navigator.vibrate(pattern);
        } catch {}
      }
    };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onPush);
    }

    const onVisible = () => {
      if (document.visibilityState === "visible") syncBadge();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onPush);
      }
    };
  }, []);

  const markAllSeen = async () => {
    const total = await fetchTotalMovies();
    localStorage.setItem(LAST_SEEN_KEY, String(total));
    if ("clearAppBadge" in navigator) {
      try { await (navigator as any).clearAppBadge(); } catch {}
    }
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready.catch(() => null);
      reg?.active?.postMessage({ type: "CLEAR_BADGE" });
    }
  };

  return { markAllSeen };
}

export function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("/sw.js")
        .catch(() => {});
    });
  }
}

export function PushNotificationPrompt() {
  const [visible, setVisible] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  useEffect(() => {
    if (!("Notification" in window) || !("PushManager" in window)) return;
    if (Notification.permission === "granted") {
      setSubscribed(true);
      return;
    }
    if (Notification.permission === "denied") return;
    const dismissedAt = parseInt(localStorage.getItem(PUSH_DISMISSED_KEY) ?? "0", 10);
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
    if (dismissedAt && Date.now() - dismissedAt < SEVEN_DAYS) return;
    setTimeout(() => setVisible(true), 5000);
  }, []);

  const handleAllow = async () => {
    const result = await subscribeToPush();
    setSubscribed(result.ok);
    setVisible(false);
    if (result.ok) localStorage.removeItem(PUSH_DISMISSED_KEY);
  };

  const handleDismiss = () => {
    setVisible(false);
    localStorage.setItem(PUSH_DISMISSED_KEY, String(Date.now()));
  };

  if (!visible || subscribed) return null;

  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm animate-in slide-in-from-bottom-4 duration-300">
      <div className="bg-card border border-primary/30 rounded-2xl shadow-[0_0_30px_rgba(74,222,128,0.15)] p-4 flex items-center gap-4">
        <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center">
          <Bell size={18} className="text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm">Get notified</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Stay updated when new movies drop
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button size="sm" onClick={handleAllow} className="gap-1.5 h-8 text-xs shadow-[0_0_12px_rgba(74,222,128,0.2)]">
            <Bell size={12} />
            Allow
          </Button>
          <button onClick={handleDismiss} className="text-muted-foreground hover:text-foreground p-1">
            <X size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function useInstallApp() {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installationAvailable, setInstallationAvailable] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [iosInstructionsOpen, setIosInstructionsOpen] = useState(false);

  useEffect(() => {
    const checkInstalled = () => {
      const isStandalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as any).standalone === true;
      if (!isStandalone) return;
      setIsInstalled(true);
      setPrompt(null);
    };
    checkInstalled();

    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) && !(window as any).MSStream;
    const android = /android/i.test(ua);
    const isMobileUserAgent = ios || android || /mobi|tablet/i.test(ua);
    const viewportQuery = window.matchMedia("(max-width: 767px)");
    const updateMobile = () => setIsMobile(isMobileUserAgent || viewportQuery.matches);
    updateMobile();
    viewportQuery.addEventListener?.("change", updateMobile);
    if (ios) setIsIos(true);
    if (android) setIsAndroid(true);

    const handler = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
      setInstallationAvailable(true);
    };
    window.addEventListener("beforeinstallprompt", handler);

    const installedHandler = () => {
      setIsInstalled(true);
      setPrompt(null);
    };
    window.addEventListener("appinstalled", installedHandler);

    const mq = window.matchMedia("(display-mode: standalone)");
    const mqHandler = (e: MediaQueryListEvent) => { if (e.matches) installedHandler(); };
    mq.addEventListener?.("change", mqHandler);
    window.addEventListener("pageshow", checkInstalled);
    document.addEventListener("visibilitychange", checkInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", installedHandler);
      mq.removeEventListener?.("change", mqHandler);
      viewportQuery.removeEventListener?.("change", updateMobile);
      window.removeEventListener("pageshow", checkInstalled);
      document.removeEventListener("visibilitychange", checkInstalled);
    };
  }, []);

  const promptInstall = async () => {
    if (prompt) {
      try {
        await prompt.prompt();
        const { outcome } = await prompt.userChoice;
        if (outcome === "accepted") setIsInstalled(true);
      } catch {
        setIosInstructionsOpen(true);
      }
      setPrompt(null);
      return;
    }
    // Fallback: show platform-specific instructions modal
    setIosInstructionsOpen(true);
  };

  // Show the install button if not already installed AND either:
  //  - we have a native install prompt (modern Chrome/Edge desktop & Android), OR
  //  - the user is on a mobile device (so we can show manual instructions for iOS / older Android)
  const canInstall = !isInstalled && (prompt !== null || installationAvailable || isMobile);

  return { canInstall, isInstalled, isIos, isAndroid, isMobile, promptInstall, iosInstructionsOpen, setIosInstructionsOpen };
}

export function InstallBanner() {
  const {
    canInstall,
    isInstalled,
    isIos,
    isAndroid,
    promptInstall,
    iosInstructionsOpen,
    setIosInstructionsOpen,
  } = useInstallApp();

  if (!canInstall || isInstalled) return null;

  return (
    <>
      <div
        role="region"
        aria-label="Install Vitu Movies"
        className="fixed inset-x-0 bottom-0 z-[60] border-t border-border/70 bg-background/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_30px_rgba(0,0,0,0.18)] backdrop-blur md:bottom-5 md:left-auto md:right-5 md:w-[min(28rem,calc(100vw-2.5rem))] md:rounded-2xl md:border md:px-4 md:pb-4"
        data-testid="install-app-bottom-nav"
      >
        <div className="mx-auto flex max-w-screen-sm items-center gap-3 md:max-w-none">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/15">
            <Download size={18} className="text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">Install Vitu Movies</p>
            <p className="truncate text-xs text-muted-foreground">
              Add Vitu to your home screen for quick access.
            </p>
          </div>
          <Button
            size="sm"
            onClick={promptInstall}
            className="shrink-0 gap-1.5"
            data-testid="button-install-app"
          >
            <Download size={14} />
            Install
          </Button>
        </div>
      </div>

      {iosInstructionsOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => setIosInstructionsOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-primary/30 bg-card p-6 shadow-[0_0_40px_rgba(74,222,128,0.2)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/30 bg-primary/20">
                  <span className="text-lg font-black text-primary">V</span>
                </div>
                <div>
                  <h3 className="font-semibold">Install Vitu Movies</h3>
                  <p className="text-xs text-muted-foreground">
                    {isIos ? "iPhone / iPad" : isAndroid ? "Android" : "Your browser"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIosInstructionsOpen(false)}
                className="text-muted-foreground hover:text-foreground"
                aria-label="Close install instructions"
              >
                <X size={18} />
              </button>
            </div>
            {isIos ? (
              <ol className="list-inside list-decimal space-y-3 text-sm text-muted-foreground">
                <li>Tap the <strong className="text-foreground">Share</strong> button at the bottom of Safari.</li>
                <li>Scroll down and tap <strong className="text-foreground">“Add to Home Screen”</strong>.</li>
                <li>Tap <strong className="text-foreground">Add</strong> in the top right.</li>
              </ol>
            ) : (
              <ol className="list-inside list-decimal space-y-3 text-sm text-muted-foreground">
                <li>Open your browser menu.</li>
                <li>Choose <strong className="text-foreground">“Install app”</strong> or <strong className="text-foreground">“Add to Home screen”</strong>.</li>
                <li>Confirm the installation.</li>
              </ol>
            )}
            <Button onClick={() => setIosInstructionsOpen(false)} className="mt-5 w-full">
              Got it
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
