// Siempre busca la versión nueva en internet; si no hay conexión, muestra la última guardada.
const CACHE = "c100-v2";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(
    fetch(r).then((res) => {
      if (res.ok && r.mode === "navigate") { const c = res.clone(); caches.open(CACHE).then((k) => k.put(r.url.split("?")[0], c)); }
      return res;
    }).catch(() => caches.match(r.mode === "navigate" ? r.url.split("?")[0] : r))
  );
});
