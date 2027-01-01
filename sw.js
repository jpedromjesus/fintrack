/* FinTrack service worker: keeps the app on the device so it opens without a connection.
   The page itself is fetched fresh when there is a connection, so updates arrive on the next launch. */
const VERSION = "fintrack-2026-12-30a";
// A changed icon or manifest gets a new file name: an earlier worker, and Safari itself, go on answering for the old one.
const SHELL = ["./", "fintrack.webmanifest", "icons/fintrack-192.png", "icons/fintrack-512.png"];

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

// The app's page: network first with a short wait, then the saved copy.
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

// Icons and the manifest: saved copy first, then the network.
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
  const root = new URL("./", self.location.href).pathname;
  if (!url.pathname.startsWith(root)) return;
  const rest = url.pathname.slice(root.length);
  if (rest === "" || rest === "index.html") event.respondWith(page(request));
  else if (rest === "fintrack.webmanifest" || rest.startsWith("icons/")) event.respondWith(asset(request));
  // Anything else under this address, such as a preview copy, is left to the network.
});
