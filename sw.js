"use strict";
/* Service worker: precache the app shell so the installed PWA opens
   offline. Everything is on-device; there are no external requests
   and no live/private data to cache. Shared origin: cleanup deletes
   ONLY this app's own-prefix caches, never sibling apps' shells. */
var CACHE = "orientation-lock-camera-v20270101a";
var SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/style.css?v=20270101a",
  "./assets/app.js?v=20270101a",
  "./assets/favicon.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-maskable-512.png",
  "./assets/icons/apple-touch-icon.png"
];
self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});
self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key.indexOf("orientation-lock-camera-") === 0 && key !== CACHE
          ? caches.delete(key) : null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});
self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(request).then(function (cached) {
      var network = fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      }).catch(function () {
        return cached || caches.match("./index.html");
      });
      /* Navigations network-first (fresh shell), assets cache-first. */
      return request.mode === "navigate" ? network : (cached || network);
    })
  );
});
