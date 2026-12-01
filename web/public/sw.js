/*
 * Service worker de Glassoff: la app abre aunque no haya cobertura.
 *  · App (HTML, JS, CSS, iconos): primero la red; si falla, la copia guardada.
 *  · Datos (datos/…): primero la red; si falla, el último dato guardado.
 *  · Fotos aéreas y mapa: primero la caché (cambian poco), con límite de tamaño.
 */
const VERSION = 'glassoff-v1';
const APP = `${VERSION}-app`;
const DATOS = `${VERSION}-datos`;
const TESELAS = `${VERSION}-teselas`;
const MAX_TESELAS = 600;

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

async function redPrimero(req, cache) {
  const c = await caches.open(cache);
  try {
    const r = await fetch(req);
    if (r.ok) c.put(req, r.clone());
    return r;
  } catch {
    const guardada = await c.match(req, { ignoreSearch: true });
    if (guardada) return guardada;
    if (req.mode === 'navigate') return (await caches.open(APP)).match('./');
    throw new Error('sin conexión');
  }
}

async function cachePrimero(req) {
  const c = await caches.open(TESELAS);
  const guardada = await c.match(req);
  if (guardada) return guardada;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') {
    c.put(req, r.clone());
    c.keys().then((ks) => ks.length > MAX_TESELAS && Promise.all(ks.slice(0, ks.length - MAX_TESELAS).map((k) => c.delete(k))));
  }
  return r;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    e.respondWith(redPrimero(req, url.pathname.includes('/datos/') ? DATOS : APP));
  } else if (url.hostname === 'www.ign.es' || url.hostname === 'tiles.openfreemap.org') {
    e.respondWith(cachePrimero(req));
  }
});
