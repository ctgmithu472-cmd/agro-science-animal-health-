const CACHE_NAME = "asah-pwa-shell-v1";
const APP_SHELL = [
  "./",
  "./manifest.webmanifest",
  "./assets/app-icon.svg",
  "./assets/app-icon-192.png",
  "./assets/app-icon-512.png",
  "./assets/agro-science-logo.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith("asah-pwa-shell-") && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  // Never cache API traffic, POST requests, or other external services.
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // Keep app pages network-first. Only the public home screen is an offline fallback.
  if (request.mode === "navigate") {
    const homePath = new URL(self.registration.scope).pathname;
    if (url.pathname === homePath) {
      event.respondWith(
        fetch(request).then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put("./", copy));
          }
          return response;
        }).catch(() => caches.match("./"))
      );
    }
    return;
  }

  // Cache only the small, non-sensitive app-shell assets.
  if (APP_SHELL.some(path => new URL(path, self.registration.scope).pathname === url.pathname)) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request))
    );
  }
});