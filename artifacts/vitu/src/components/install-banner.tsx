import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Download, X, Bell, Loader2 } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const PUSH_DISMISSED_KEY = "vitu_push_dismissed";
const LAST_SEEN_KEY = "vitu_last_seen_movies";
const PUSH_OPERATION_TIMEOUT_MS = 12_000;
const PERMISSION_TIMEOUT_MS = 45_000;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export function deferPushPromptForAWeek(): void {
  try { localStorage.setItem(PUSH_DISMISSED_KEY, String(Date.now())); } catch {}
}

function withTimeout<T>(operation: Promise<T>, label: string, timeoutMs = PUSH_OPERATION_TIMEOUT_MS): Promise<T> {
  let timeoutId: number | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(
      () => reject(new Error(`${label} timed out. Please try again.`)),
      timeoutMs,
    );
  });

  return Promise.race([operation, timeout]).finally(() => {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  });
}

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), PUSH_OPERATION_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function getVapidPublicKey(): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(`${basePath}/api/push/vapid-public-key`);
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
    const permission = await withTimeout(
      Notification.requestPermission(),
      "Notification permission request",
      PERMISSION_TIMEOUT_MS,
    );
    if (permission === "denied") {
      return { ok: false, reason: "Notifications are blocked. Enable them in your browser/app settings and try again." };
    }
    if (permission !== "granted") return { ok: false, reason: "Notification permission was not granted." };

    const registration = await registerServiceWorker();
    if (!registration) return { ok: false, reason: "Could not register the notification service worker. Please reload and try again." };
    const reg = await withTimeout(navigator.serviceWorker.ready, "Service worker startup");
    const vapidKey = await getVapidPublicKey();
    if (!vapidKey) return { ok: false, reason: "Could not load VAPID key from server." };

    let subscription = await withTimeout(reg.pushManager.getSubscription(), "Push subscription lookup");
    if (subscription) {
      const currentKey = subscription.options.applicationServerKey;
      if (currentKey && !applicationServerKeyMatches(currentKey, vapidKey)) {
        await removePushSubscriptionFromServer(subscription.endpoint);
        await withTimeout(subscription.unsubscribe(), "Old push subscription cleanup");
        subscription = null;
      }
    }
    if (!subscription) {
      subscription = await withTimeout(
        reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        }),
        "Push subscription",
      );
    }

    const res = await fetchWithTimeout(`${basePath}/api/push/subscribe`, {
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

function applicationServerKeyMatches(currentKey: ArrayBuffer | ArrayBufferView, vapidKey: string): boolean {
  const currentBytes = currentKey instanceof ArrayBuffer
    ? new Uint8Array(currentKey)
    : new Uint8Array(currentKey.buffer, currentKey.byteOffset, currentKey.byteLength);
  const expectedBytes = new Uint8Array(urlBase64ToUint8Array(vapidKey));
  return currentBytes.length === expectedBytes.length
    && currentBytes.every((byte, index) => byte === expectedBytes[index]);
}

async function removePushSubscriptionFromServer(endpoint: string): Promise<void> {
  const response = await fetchWithTimeout(`${basePath}/api/push/unsubscribe`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
  });
  if (!response.ok) throw new Error(`Server rejected push unsubscribe (${response.status}).`);
}

export async function unsubscribeFromPush(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  try {
    const reg = await withTimeout(navigator.serviceWorker.ready, "Service worker startup");
    const sub = await withTimeout(reg.pushManager.getSubscription(), "Push subscription lookup");
    if (!sub) return true;
    await removePushSubscriptionFromServer(sub.endpoint);
    return await withTimeout(sub.unsubscribe(), "Push unsubscribe");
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

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    return await withTimeout(
      navigator.serviceWorker.register(`${basePath}/sw.js`, { scope: `${basePath || ""}/` }),
      "Service worker registration",
    );
  } catch (error) {
    console.warn("Could not register the Vitu notification service worker.", error);
    return null;
  }
}

export function PushNotificationPrompt() {
  const [visible, setVisible] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!("Notification" in window) || !("PushManager" in window)) return;
    let timer: number | undefined;
    let mounted = true;
    let checking = false;

    const isInstalled = () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    const promptIfInstalled = async (installed = isInstalled()) => {
      if (!installed) return;
      if (Notification.permission === "denied") return;
      if (checking) return;
      checking = true;

      try {
        if (Notification.permission === "granted") {
          try {
            const registration = await registerServiceWorker();
            if (registration) {
              const active = await withTimeout(navigator.serviceWorker.ready, "Service worker startup");
              const subscription = await withTimeout(active.pushManager.getSubscription(), "Push subscription lookup");
              if (subscription) {
                // A TWA/PWA may keep its browser subscription through an app
                // update while the server no longer has the current endpoint.
                // Re-save it so broadcasts reach this installed app again.
                const result = await subscribeToPush();
                if (result.ok) {
                  setSubscribed(true);
                  return;
                }
                if (mounted) {
                  setError(result.reason ?? "Could not refresh this device's notification subscription.");
                  setVisible(true);
                }
                return;
              }
            }
          } catch {
            // Keep the enable prompt available when an earlier registration is incomplete.
          }
        }

        let dismissedAt = 0;
        try {
          dismissedAt = Number(localStorage.getItem(PUSH_DISMISSED_KEY) ?? 0);
        } catch {
          // Continue without the dismissal preference when storage is unavailable.
        }
        const sevenDays = 7 * 24 * 60 * 60 * 1000;
        if (dismissedAt && Date.now() - dismissedAt < sevenDays) return;

        if (timer !== undefined) window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          if (mounted) setVisible(true);
        }, 700);
      } finally {
        checking = false;
      }
    };

    const onInstalled = () => { void promptIfInstalled(true); };
    const onDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) void promptIfInstalled(true);
    };
    const checkInstalledMode = () => { void promptIfInstalled(); };
    const displayMode = window.matchMedia("(display-mode: standalone)");

    void promptIfInstalled();
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("pageshow", checkInstalledMode);
    document.addEventListener("visibilitychange", checkInstalledMode);
    displayMode.addEventListener?.("change", onDisplayModeChange);

    return () => {
      mounted = false;
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("pageshow", checkInstalledMode);
      document.removeEventListener("visibilitychange", checkInstalledMode);
      displayMode.removeEventListener?.("change", onDisplayModeChange);
    };
  }, []);

  const handleAllow = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await subscribeToPush();
      if (result.ok) {
        setSubscribed(true);
        setVisible(false);
        try { localStorage.removeItem(PUSH_DISMISSED_KEY); } catch {}
      } else if (Notification.permission === "denied") {
        setVisible(false);
        setError(result.reason ?? "Notifications are blocked in your device settings.");
      } else {
        setError(result.reason ?? "Could not enable notifications. Please try again.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not enable notifications. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleDismiss = () => {
    setVisible(false);
    deferPushPromptForAWeek();
  };

  if (!visible || subscribed) return null;

  return (
    <div className="fixed bottom-[calc(10rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm animate-in slide-in-from-bottom-4 duration-300 md:bottom-20">
      <div className="bg-card border border-primary/30 rounded-2xl shadow-[0_0_30px_rgba(74,222,128,0.15)] p-4 flex items-center gap-4">
        <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center">
          <Bell size={18} className="text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm">Notifications for Vitu Movies</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Get alerts for new movies and payment updates.
          </p>
          {error && <p role="status" className="mt-1 text-xs text-destructive">{error}</p>}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button size="sm" onClick={handleAllow} disabled={busy} className="gap-1.5 h-8 text-xs">
            {busy ? <Loader2 size={12} className="animate-spin" /> : <Bell size={12} />}
            {busy ? "Enabling…" : "Allow"}
          </Button>
          <button onClick={handleDismiss} disabled={busy} aria-label="Dismiss notification request" className="text-muted-foreground hover:text-foreground p-1 disabled:opacity-50">
            <X size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function useInstallApp() {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);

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
    const mqHandler = (e: MediaQueryListEvent) => { if (e.matches) installedHandler(); };
    mq.addEventListener?.("change", mqHandler);
    window.addEventListener("pageshow", checkInstalled);
    document.addEventListener("visibilitychange", checkInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", installedHandler);
      mq.removeEventListener?.("change", mqHandler);
      window.removeEventListener("pageshow", checkInstalled);
      document.removeEventListener("visibilitychange", checkInstalled);
    };
  }, []);

  const promptInstall = async () => {
    if (!prompt) return;
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === "accepted") setIsInstalled(true);
    } catch (error) {
      console.warn("The browser could not open its install prompt:", error);
    } finally {
      setPrompt(null);
    }
  };

  // Only show Install when the browser can open its native install prompt.
  const canInstall = !isInstalled && prompt !== null;
  return { canInstall, isInstalled, promptInstall };
}

export function InstallBanner() {
  const { canInstall, isInstalled, promptInstall } = useInstallApp();

  if (!canInstall || isInstalled) return null;

  return (
    <>
      <div
        role="region"
        aria-label="Install Vitu Movies"
        className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[60] border-t border-border/70 bg-background/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_30px_rgba(0,0,0,0.18)] backdrop-blur md:bottom-5 md:left-auto md:right-5 md:w-[min(28rem,calc(100vw-2.5rem))] md:rounded-2xl md:border md:px-4 md:pb-4"
        data-testid="install-app-banner"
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
    </>
  );
}
