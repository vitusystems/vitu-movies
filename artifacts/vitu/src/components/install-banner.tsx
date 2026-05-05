import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Download, X, Bell, BellOff } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISSED_KEY = "vitu_install_dismissed";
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

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export async function subscribeToPush(): Promise<boolean> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return false;
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return false;

    const reg = await navigator.serviceWorker.ready;
    const vapidKey = await getVapidPublicKey();
    if (!vapidKey) return false;

    const existing = await reg.pushManager.getSubscription();
    if (existing) await existing.unsubscribe();

    const subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidKey),
    });

    await fetch(`${basePath}/api/push/subscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(subscription.toJSON()),
    });

    return true;
  } catch {
    return false;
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
    if (localStorage.getItem(PUSH_DISMISSED_KEY)) return;
    if (Notification.permission === "granted") {
      setSubscribed(true);
      return;
    }
    if (Notification.permission === "denied") return;
    setTimeout(() => setVisible(true), 8000);
  }, []);

  const handleAllow = async () => {
    const ok = await subscribeToPush();
    setSubscribed(ok);
    setVisible(false);
    localStorage.setItem(PUSH_DISMISSED_KEY, "1");
  };

  const handleDismiss = () => {
    setVisible(false);
    localStorage.setItem(PUSH_DISMISSED_KEY, "1");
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
  const [isIos, setIsIos] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [iosInstructionsOpen, setIosInstructionsOpen] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    if (isStandalone) {
      setIsInstalled(true);
      return;
    }

    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !(window as any).MSStream;
    if (ios) setIsIos(true);

    const handler = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);

    const installedHandler = () => {
      setIsInstalled(true);
      setPrompt(null);
    };
    window.addEventListener("appinstalled", installedHandler);

    const mq = window.matchMedia("(display-mode: standalone)");
    const mqHandler = (e: MediaQueryListEvent) => {
      if (e.matches) setIsInstalled(true);
    };
    mq.addEventListener?.("change", mqHandler);

    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", installedHandler);
      mq.removeEventListener?.("change", mqHandler);
    };
  }, []);

  const promptInstall = async () => {
    if (isIos) {
      setIosInstructionsOpen(true);
      return;
    }
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") setIsInstalled(true);
    setPrompt(null);
  };

  const canInstall = !isInstalled && (isIos || prompt !== null);

  return { canInstall, isInstalled, isIos, promptInstall, iosInstructionsOpen, setIosInstructionsOpen };
}

export function InstallAppButton() {
  const { canInstall, isIos, promptInstall, iosInstructionsOpen, setIosInstructionsOpen } = useInstallApp();
  if (!canInstall) return null;

  return (
    <>
      <Button
        size="sm"
        onClick={promptInstall}
        className="gap-2 shadow-[0_0_12px_rgba(74,222,128,0.2)]"
      >
        <Download size={14} />
        Install App
      </Button>
      {iosInstructionsOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setIosInstructionsOpen(false)}
        >
          <div
            className="bg-card border border-primary/30 rounded-2xl p-6 max-w-sm w-full shadow-[0_0_40px_rgba(74,222,128,0.2)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center">
                  <span className="text-primary font-black text-lg">V</span>
                </div>
                <div>
                  <h3 className="font-semibold">Install Vitu Movies</h3>
                  <p className="text-xs text-muted-foreground">{isIos ? "iPhone / iPad" : "Mobile"}</p>
                </div>
              </div>
              <button onClick={() => setIosInstructionsOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X size={18} />
              </button>
            </div>
            <ol className="text-sm text-muted-foreground space-y-3 list-decimal list-inside">
              <li>Tap the <strong className="text-foreground">Share</strong> button at the bottom of Safari.</li>
              <li>Scroll down and tap <strong className="text-foreground">"Add to Home Screen"</strong>.</li>
              <li>Tap <strong className="text-foreground">Add</strong> in the top right.</li>
            </ol>
            <Button onClick={() => setIosInstructionsOpen(false)} className="w-full mt-5">
              Got it
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

export function InstallBanner() {
  return null;
}
