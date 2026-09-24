const CACHE_NAME = "vitu-v2";
const STATIC_ASSETS = [
  "/",
  "/favicon.png",
  "/apple-touch-icon.png",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.json",
  "/opengraph.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});

async function bumpAppBadge() {
  if (!("setAppBadge" in self.navigator)) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    const req = new Request("/__badge_count__");
    const res = await cache.match(req);
    let count = 0;
    if (res) {
      try { count = parseInt(await res.text(), 10) || 0; } catch {}
    }
    count += 1;
    await cache.put(req, new Response(String(count)));
    await self.navigator.setAppBadge(count);
  } catch {}
}

async function clearStoredBadge() {
  if ("clearAppBadge" in self.navigator) {
    try { await self.navigator.clearAppBadge(); } catch {}
  }
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(new Request("/__badge_count__"), new Response("0"));
  } catch {}
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "SET_BADGE") {
    const count = event.data.count ?? 0;
    if ("setAppBadge" in self.navigator) {
      count > 0 ? self.navigator.setAppBadge(count) : self.navigator.clearAppBadge();
    }
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) =>
        cache.put(new Request("/__badge_count__"), new Response(String(count)))
      ).catch(() => {})
    );
  } else if (event.data?.type === "CLEAR_BADGE") {
    event.waitUntil(clearStoredBadge());
  }
});

self.addEventListener("push", (event) => {
  let data = {
    title: "Vitu Movies",
    body: "",
    url: "/",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    image: null,
    tag: "vitu-movie",
    data: {},
    actions: [],
  };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    try { if (event.data) data.body = event.data.text(); } catch {}
  }

  const VIBRATE_PATTERN = [300, 120, 300, 120, 500, 120, 300];

  const notifOptions = {
    body: data.body,
    icon: data.icon,
    badge: data.badge,
    data: { url: data.url, ...(data.data || {}) },
    vibrate: VIBRATE_PATTERN,
    tag: data.tag,
    renotify: true,
    requireInteraction: false,
    silent: false,
    timestamp: data.timestamp || Date.now(),
  };

  // Big preview image (e.g. movie poster) — supported on Android Chrome
  if (data.image) notifOptions.image = data.image;

  // Action buttons — e.g. "Watch Now" / "Dismiss"
  if (Array.isArray(data.actions) && data.actions.length > 0) {
    notifOptions.actions = data.actions.slice(0, 2);
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(data.title, notifOptions),
      bumpAppBadge(),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        clients.forEach((c) => c.postMessage({
          type: "PUSH_RECEIVED",
          title: data.title,
          body: data.body,
          url: data.url,
          image: data.image,
          vibrate: VIBRATE_PATTERN,
        }));
      }),
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  // "Dismiss" action — just close, don't navigate
  if (event.action === "dismiss") return;

  const url = event.notification.data?.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((c) => c.url.includes(self.registration.scope));
      if (existing) {
        existing.focus();
        existing.navigate(url);
      } else {
        self.clients.openWindow(url);
      }
    })
  );
});
