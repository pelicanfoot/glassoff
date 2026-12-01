/*
 * Service worker de Glassoff: la app abre al instante y también sin cobertura.
 *  · assets/… (JS y CSS con huella en el nombre, no cambian nunca): de la copia guardada; si no
 *    está, de la red.
 *  · Página, iconos y datos/…: primero la red, pero como mucho 3 s si hay copia guardada (con
 *    poca cobertura se ve la última previsión en vez de esperar); sin red, la copia.
 * Las fotos aéreas y las teselas del mapa (otros dominios) no se guardan: en algunos navegadores
 * cada respuesta opaca ocupa varios MB de cuota.
 */
const VERSION = 'glassoff-v3';
const APP = `${VERSION}-app`;
const ASSETS = `${VERSION}-assets`;
const DATOS = `${VERSION}-datos`;
const ESPERA_MAX = 3000;
const MAX_ASSETS = 60;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP).then((c) => c.addAll(['./', './manifest.webmanifest', './iconos/apple-touch-icon.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Copia guardada primero (para ficheros que no cambian); se recortan los más antiguos. */
async function copiaPrimero(req) {
  const c = await caches.open(ASSETS);
  const guardada = await c.match(req);
  if (guardada) return guardada;
  const r = await fetch(req);
  if (r.ok) {
    await c.put(req, r.clone());
    const claves = await c.keys();
    for (const k of claves.slice(0, Math.max(0, claves.length - MAX_ASSETS))) await c.delete(k);
  }
  return r;
}

/** Red primero, con un límite de espera si ya hay copia guardada. */
async function redConLimite(req, cache) {
  const c = await caches.open(cache);
  const red = fetch(req).then((r) => {
    if (r.ok) c.put(req, r.clone());
    return r;
  });
  const guardada = (await c.match(req, { ignoreSearch: true })) ?? (req.mode === 'navigate' ? await (await caches.open(APP)).match('./') : undefined);
  if (!guardada) return red;
  red.catch(() => {}); // si gana la copia y luego la red falla, que no quede un error suelto
  const limite = new Promise((ok) => setTimeout(() => ok(guardada), ESPERA_MAX));
  return Promise.race([red, limite]).catch(() => guardada);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/assets/')) e.respondWith(copiaPrimero(req));
  else e.respondWith(redConLimite(req, url.pathname.includes('/datos/') ? DATOS : APP));
});
