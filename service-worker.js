const CACHE_NAME = "ekinvya-shell-v25";
const APP_SHELL = [
  "./",
  "./index.html",
  "./satellite-panel.css?v=20261220-ndvi-1",
  "./deneme.html",
  "./deneme.css?v=20261220-today-1",
  "./deneme.js?v=20261220-today-1",
  "./today.js?v=20261220-today-1",
  "./today.css?v=20261220-today-1",
  "./assistant-expense.js?v=20261220-today-1",
  "./farm-insights.js?v=20261220-today-1",
  "./assets/ekinvya-bugun.jpg",
  "./assets/ekinvya-npk.jpg",
  "./assets/ekinvya-asistan.jpg",
  "./aydinlatma.html",
  "./styles.css?v=20261220-today-1",
  "./npk-input.js?v=20261220-today-1",
  "./app.js?v=20261220-ndvi-1",
  "./season-ledger.js?v=20261217-season-ledger-1",
  "./farm-costs.js?v=20261220-today-1",
  "./field-map.js",
  "./parcel-detail.js?v=20261220-today-1",
  "./auth.js?v=20261220-today-1",
  "./supabase-config.js",
  "./cloud-storage.js?v=20261220-today-1",
  "./assets/tarla-harita-study.css?v=20261220-ndvi-1",
  "./assets/tarla-harita-study.js?v=20261220-ndvi-1",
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
      return (await caches.match(request, { ignoreSearch: true }))
        || (request.mode === "navigate" ? await caches.match("./index.html", { ignoreSearch: true }) : Response.error());
    }
  })());
});
