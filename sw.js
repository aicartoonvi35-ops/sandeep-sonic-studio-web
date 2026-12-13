const CACHE_NAME = "sss-shell-v13";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=12",
  "./config.js",
  "./categories.js",
  "./sss-auth.js?v=1",
  "./app.js?v=11",
  "./bhajan-book.html",
  "./bhajan-book.css?v=4",
  "./bhajan-book.js?v=7",
  "./manifest.webmanifest",
  "./assets/logo.jpg",
  "./assets/favicon-32.png",
  "./assets/favicon-64.png",
  "./assets/apple-touch-icon.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;

  // Always hit network for /api/* and never serve stale downloads
  if (url.pathname.includes("/api/") || url.pathname.includes("/downloads/")) {
    event.respondWith(
      fetch(event.request).catch(() =>
        new Response(
          JSON.stringify({ error: "You appear to be offline. Live YouTube playback and channel updates require an internet connection." }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        )
      )
    );
    return;
  }

  // Network-First for HTML navigations, JS, CSS, and JSON so updates show immediately on every device
  const isDynamicAppFile =
    event.request.mode === "navigate" ||
    /\.(?:html|js|css|webmanifest)(?:\?|$)/i.test(url.pathname + url.search) ||
    url.pathname.endsWith("/");

  if (isDynamicAppFile) {
    event.respondWith(
      fetch(event.request, { cache: "no-cache" })
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // Cache-First for static image/icon assets with background refresh
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
