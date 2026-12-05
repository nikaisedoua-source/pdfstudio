const CACHE = "ministudio-shell-v7";
const APP_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg","./prompter.js?v=4", "./i18n-studio.js?v=2","./sermon-text.js", "./tools.js?v=1", "./mp3-worker.js", "./vendor/lame.min.js", "../atelier.css?v=1", "../atelier.js?v=2"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith("ministudio-shell-") && key !== CACHE)
      .map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("./index.html")));
    return;
  }
  // Réseau d'abord (mises à jour immédiates), cache si hors ligne.
  event.respondWith(fetch(request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(request, copy));
    }
    return response;
  }).catch(() => caches.match(request)));
});
