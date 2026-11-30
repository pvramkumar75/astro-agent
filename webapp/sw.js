// Offline cache. A new version is fetched in the background and switched to when the user presses "Update now".
const VERSION = "__VERSION__";
const CACHE = "astro-agent-" + VERSION;
const CORE = ["./", "index.html", "app.js", "app.css", "report.css", "manifest.webmanifest", "js/astro.js", "js/engine.js",
  "js/services.js", "js/panchang.js",
  "js/classical.js", "js/systems.js", "js/icons.js", "data/de440_1900_2100.bin", "data/rulebook.sealed", "data/places.json", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (event) => {
  // cache: "reload" skips the browser's ordinary web cache, so a new version never stores old files
  event.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: "reload" }))))
    .then(() => self.registration.active ? null : self.skipWaiting()));
});

self.addEventListener("message", (event) => { if (event.data === "activate") self.skipWaiting(); });

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("astro-agent-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return; // AI calls go straight out
  if (url.pathname.endsWith("/version.json")) return; // always ask the server which version is current
  event.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(event.request, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(event.request);
    if (res.ok && url.pathname.includes("/vendor/")) cache.put(event.request, res.clone()); // pdf reader, kept after first use
    return res;
  }));
});
