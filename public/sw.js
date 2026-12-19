/* Service worker de FedePlace: permite abrir la app sin conexión.
   - Navegación: red primero (así las actualizaciones llegan solas); si no hay red, la última copia.
   - Archivos propios (JS/CSS/íconos): se guardan al usarlos y se sirven de la copia si falla la red.
   - Todo lo de otros dominios (Firebase, mapas) pasa directo: la sincronización nunca se cachea. */
const CACHE = "fedeplace-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const fresh = await fetch(req);
          if (fresh.ok) cache.put("./", fresh.clone());
          return fresh;
        } catch {
          return (await cache.match("./")) || (await cache.match(req)) || Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      // Los archivos con hash (assets/*) no cambian: copia primero. El resto: red primero.
      const immutable = /\/assets\//.test(url.pathname);
      if (hit && immutable) return hit;
      try {
        const fresh = await fetch(req);
        if (fresh.ok) cache.put(req, fresh.clone());
        return fresh;
      } catch {
        return hit || Response.error();
      }
    })(),
  );
});
