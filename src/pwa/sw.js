/* MisGastos: guarda la app completa en el iPhone para usarla sin conexión. */
const ARCHIVOS = self.__ARCHIVOS__;
// El alcance evita mezclar cachés si hay otra copia de la app en el mismo dominio.
const PREFIJO = `misgastos:${self.registration.scope}:`;
const CACHE = `${PREFIJO}__HUELLA__`;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(ARCHIVOS.map(async (ruta) => {
      const r = await fetch(new Request(ruta, { cache: 'reload' }));
      if (!r.ok) throw new Error(`No se pudo descargar ${ruta}`);
      await cache.put(ruta, r);
    }));
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nombre of await caches.keys()) {
      if (nombre.startsWith(PREFIJO) && nombre !== CACHE) await caches.delete(nombre);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'activar') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const clave = request.mode === 'navigate' ? './' : request;
    return (await cache.match(clave, { ignoreSearch: request.mode === 'navigate' })) ?? fetch(request);
  })());
});
