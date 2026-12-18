/* FinTrack service worker: keeps the app shell on the device so it opens without a connection.
   The page itself is fetched fresh when there is a connection, so updates arrive on the next launch. */
const VERSION = "fintrack-2026-12-18";
const SHELL = [
  "./",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "fonts/barlow-400.woff2",
  "fonts/barlow-500.woff2",
  "fonts/barlow-600.woff2",
  "fonts/barlow-condensed-600.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The page: network first with a short wait, then the saved copy.
async function page(request) {
  const cache = await caches.open(VERSION);
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 3500);
    const fresh = await fetch(request.url, { cache: "no-cache", signal: ctl.signal });
    clearTimeout(timer);
    if (fresh.ok) { cache.put("./", fresh.clone()); return fresh; }
  } catch (e) { /* offline or slow: fall through to the saved copy */ }
  return (await cache.match("./")) || Response.error();
}

// Everything else (fonts, icons, manifest): saved copy first, then the network.
async function asset(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const fresh = await fetch(request);
  if (fresh.ok) cache.put(request, fresh.clone());
  return fresh;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const isPage = request.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
  event.respondWith(isPage ? page(request) : asset(request));
});
