const CACHE_NAME = "sss-shell-v20";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=14",
  "./config.js",
  "./categories.js",
  "./sss-auth.js?v=6",
  "./app.js?v=14",
  "./bhajan-book.html",
  "./bhajan-book.css?v=7",
  "./bhajan-book.js?v=11",
  "./manifest.webmanifest",
  "./assets/logo.jpg"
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

  // Always hit network directly for /api/* and /downloads/*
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

  // Versioned CSS/JS & static assets: Cache-First (instant load!) with background refresh for unversioned assets
  const isHtmlNav =
    event.request.mode === "navigate" ||
    /\.html(?:\?|$)/i.test(url.pathname) ||
    url.pathname.endsWith("/");

  if (isHtmlNav) {
    // Fast Network-First with 2.0s timeout fallback to cached HTML so slow connections don't hang
    event.respondWith(
      new Promise((resolve) => {
        let settled = false;
        const timer = setTimeout(() => {
          caches.match(event.request).then((c) => {
            if (!settled && c) {
              settled = true;
              resolve(c);
            }
          });
        }, 2000);
        fetch(event.request, { cache: "no-cache" })
          .then((res) => {
            clearTimeout(timer);
            if (res && res.status === 200) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            if (!settled) {
              settled = true;
              resolve(res);
            }
          })
          .catch(() => {
            clearTimeout(timer);
            if (!settled) {
              settled = true;
              resolve(caches.match(event.request));
            }
          });
      })
    );
    return;
  }

  // Instant Cache-First for versioned JS/CSS/images/data
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached && url.search.includes("v=")) {
        return cached;
      }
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
