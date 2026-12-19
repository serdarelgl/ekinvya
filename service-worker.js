const CACHE_NAME = "ekinvya-shell-v22";
const APP_SHELL = [
  "./",
  "./index.html",
  "./aydinlatma.html",
  "./styles.css?v=20261220-input-map-1",
  "./npk-input.js?v=20261220-input-map-1",
  "./app.js?v=20261220-input-map-1",
  "./season-ledger.js?v=20261217-season-ledger-1",
  "./farm-costs.js?v=20261220-input-map-1",
  "./field-map.js",
  "./parcel-detail.js?v=20261128-gemini-flash-lite-2",
  "./auth.js?v=20261220-input-map-1",
  "./supabase-config.js",
  "./cloud-storage.js",
  "./assets/tarla-harita-study.css?v=20261220-input-map-1",
  "./assets/tarla-harita-study.js?v=20261220-input-map-1",
  "./vendor/supabase.min.js",
  "./manifest.webmanifest",
  "./favicon.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key.startsWith("ekinvya-shell-") && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      return await caches.match(request)
        || (request.mode === "navigate" ? await caches.match("./index.html") : Response.error());
    }
  })());
});
