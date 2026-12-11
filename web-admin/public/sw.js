/* TrọCare PWA service worker.
   - App shell + static assets: stale-while-revalidate (fast, self-healing).
   - Navigations: network-first with offline fallback (always fresh when online).
   - API calls (/api, backend): never cached (always live data).
   - Push notifications: show notification on payment received.
   Bump CACHE_VERSION whenever this file or the cached shell changes. */
const CACHE_VERSION = "trocare-v7";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const OFFLINE_URL = "/offline.html";

const PRECACHE_URLS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/brand/app-icons/app-icon-white-256.png",
  "/brand/app-icons/app-icon-white-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(CACHE_VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isApiRequest = (url) =>
  url.pathname.startsWith("/api") ||
  /^\/(auth|rental|transactions|wallets|trading|webhooks)(\/|$)/.test(url.pathname);

const isPrivateAppRoute = (url) =>
  /^\/(owner|admin|contracts|invoices|deposits|payments|rooms|facilities|settings|complete-profile|pending-approval)(\/|$)/.test(
    url.pathname
  );

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Only handle same-origin requests; let the network handle the rest (API on another host, CDNs).
  if (url.origin !== self.location.origin) return;
  if (isApiRequest(url)) return;

  // Page navigations: network-first. Never cache private authenticated HTML pages;
  // fall back to offline.html when offline.
  if (request.mode === "navigate") {
    if (isPrivateAppRoute(url)) {
      event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
      return;
    }
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match(OFFLINE_URL)))
    );
    return;
  }

  // Static assets: stale-while-revalidate.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});

// ── PUSH NOTIFICATIONS ────────────────────────────────────────────────────────
// These must stay at the top level. They were previously nested inside the
// fetch handler, which meant they were only registered once a fetch had already
// fired: a worker woken by a push alone had no push listener and dropped the
// notification, while an active session re-registered a duplicate listener on
// every asset request and showed the same notification many times over.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data?.json() ?? {}; } catch { data = { title: "TrọCare", body: event.data?.text() ?? "" }; }

  const title = data.title || "TrọCare";
  const options = {
    body: data.body || "",
    icon: data.icon || "/brand/app-icons/app-icon-white-256.png",
    badge: "/brand/app-icons/app-icon-white-64.png",
    tag: data.tag || "trocare-notification",
    renotify: true,
    data: { url: data.url || "/owner/dashboard" },
    vibrate: [200, 100, 200],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/owner/dashboard";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const existing = list.find((c) => c.url.includes(self.location.origin));
      if (existing) { existing.focus(); existing.navigate(url); }
      else clients.openWindow(url);
    }),
  );
});
// ──────────────────────────────────────────────────────────────────────────────
