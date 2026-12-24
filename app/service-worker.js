const CACHE_NAME = "wardwell-inventory-shell-v1";
const APP_ASSETS = [
  "./",
  "index.html",
  "styles.css",
  "inventory-core.js",
  "app.js",
  "pwa.js",
  "manifest.webmanifest",
  "pwa-192.png",
  "pwa-512.png"
].map((asset) => new URL(asset, self.registration.scope));

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_ASSETS);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith("wardwell-inventory-shell-") && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    let response;
    try {
      response = await fetch(request);
    } catch (error) {
      const cachedResponse = await cache.match(request);
      if (cachedResponse) return cachedResponse;
      if (request.mode === "navigate") {
        const offlinePage = await cache.match(new URL("index.html", self.registration.scope));
        if (offlinePage) return offlinePage;
      }
      throw error;
    }

    if (response.ok && response.type === "basic") {
      try {
        await cache.put(request, response.clone());
      } catch (error) {
        console.error("Wardwell could not update its offline cache.", error);
      }
    }
    return response;
  })());
});
