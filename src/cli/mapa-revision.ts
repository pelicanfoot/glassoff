/**
 * Genera un HTML autónomo (MapLibre GL + teselas de OpenStreetMap) para revisar
 * visualmente cada spot: playa, punto de consulta, orientación, ventana de swell
 * y viento offshore. Es una herramienta de revisión, no la interfaz final (fase 2).
 */
import { destino, normalizar, type LatLon } from '../core/angulos.ts';
import { NOMBRE_REGION, type ProblemaSpot, type Spot } from '../core/spots.ts';

type Geometria =
  | { type: 'Point'; coordinates: [number, number] }
  | { type: 'LineString'; coordinates: [number, number][] }
  | { type: 'Polygon'; coordinates: [number, number][][] };

interface Feature {
  type: 'Feature';
  properties: Record<string, string | number | boolean>;
  geometry: Geometria;
}

const c = (p: LatLon): [number, number] => [Number(p.lon.toFixed(5)), Number(p.lat.toFixed(5))];

function sector(centro: LatLon, desde: number, hasta: number, km: number): [number, number][] {
  const ancho = normalizar(hasta - desde);
  const pasos = Math.max(2, Math.ceil(ancho / 5));
  const arco = Array.from({ length: pasos + 1 }, (_, i) => c(destino(centro, desde + (ancho * i) / pasos, km)));
  return [c(centro), ...arco, c(centro)];
}

function flecha(desdeP: LatLon, rumbo: number, km: number): [number, number][][] {
  const punta = destino(desdeP, rumbo, km);
  const ala = km * 0.3;
  return [
    [c(desdeP), c(punta)],
    [c(destino(punta, rumbo + 180 - 25, ala)), c(punta), c(destino(punta, rumbo + 180 + 25, ala))],
  ];
}

export function geojsonRevision(spots: Spot[], problemas: ProblemaSpot[]): { type: 'FeatureCollection'; features: Feature[] } {
  const features: Feature[] = [];
  for (const s of spots) {
    const ps = problemas.filter((p) => p.spotId === s.id);
    const estado = ps.some((p) => p.gravedad === 'error') ? 'error' : ps.length ? 'aviso' : 'ok';
    const base = { id: s.id, confianza: s.confianza, estado };
    features.push({ type: 'Feature', properties: { ...base, capa: 'ventana' }, geometry: { type: 'Polygon', coordinates: [sector(s.playa, s.ventanaSwell.desde, s.ventanaSwell.hasta, 6)] } });
    features.push({ type: 'Feature', properties: { ...base, capa: 'consulta-linea' }, geometry: { type: 'LineString', coordinates: [c(s.playa), c(s.consulta)] } });
    for (const l of flecha(s.playa, s.orientacion, 3.5)) features.push({ type: 'Feature', properties: { ...base, capa: 'orientacion' }, geometry: { type: 'LineString', coordinates: l } });
    // Viento offshore: sopla DESDE vientoOffshore hacia la playa.
    for (const l of flecha(destino(s.playa, s.vientoOffshore, 2.5), s.vientoOffshore + 180, 2.2)) features.push({ type: 'Feature', properties: { ...base, capa: 'offshore' }, geometry: { type: 'LineString', coordinates: l } });
    features.push({ type: 'Feature', properties: { ...base, capa: 'consulta' }, geometry: { type: 'Point', coordinates: c(s.consulta) } });
    features.push({ type: 'Feature', properties: { ...base, capa: 'playa' }, geometry: { type: 'Point', coordinates: c(s.playa) } });
  }
  return { type: 'FeatureCollection', features };
}

const esc = (t: string) => t.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

export function generarMapaRevision(spots: Spot[], problemas: ProblemaSpot[]): string {
  const datos = {
    geojson: geojsonRevision(spots, problemas),
    spots: spots.map((s) => ({
      ...s,
      regionNombre: NOMBRE_REGION[s.region],
      problemas: problemas.filter((p) => p.spotId === s.id),
    })),
  };
  // JSON embebido de forma segura dentro de <script>.
  const json = JSON.stringify(datos).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Glassoff · Revisión de spots</title>
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css">
<script src="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js"></script>
<style>
  :root { color-scheme: light dark; --fondo:#fff; --texto:#1b2430; --tenue:#6b7684; --borde:#e3e7ec; }
  @media (prefers-color-scheme: dark) { :root { --fondo:#141a21; --texto:#e8edf2; --tenue:#8d99a6; --borde:#2a333d; } }
  * { box-sizing: border-box; }
  body { margin:0; font:14px/1.4 system-ui, sans-serif; background:var(--fondo); color:var(--texto); display:grid; grid-template-columns: 340px 1fr; height:100vh; }
  @media (max-width: 760px) { body { grid-template-columns: 1fr; grid-template-rows: 45vh 55vh; } aside { order: 2; } }
  aside { overflow:auto; border-right:1px solid var(--borde); padding:12px; }
  h1 { font-size:17px; margin:0 0 4px; }
  .tenue { color:var(--tenue); font-size:12px; }
  .filtros { display:flex; gap:6px; flex-wrap:wrap; margin:10px 0; }
  .filtros button { border:1px solid var(--borde); background:none; color:inherit; border-radius:14px; padding:3px 10px; cursor:pointer; font-size:12px; }
  .filtros button.activo { background:var(--texto); color:var(--fondo); }
  h2 { font-size:13px; margin:14px 0 4px; text-transform:uppercase; letter-spacing:.04em; color:var(--tenue); }
  .spot { padding:6px 8px; border-radius:6px; cursor:pointer; display:flex; gap:8px; align-items:center; }
  .spot:hover { background:color-mix(in srgb, var(--texto) 8%, transparent); }
  .punto { width:10px; height:10px; border-radius:50%; flex:none; }
  .marca { margin-left:auto; font-size:11px; }
  #mapa { height:100%; }
  .leyenda { font-size:12px; margin-top:12px; border-top:1px solid var(--borde); padding-top:8px; }
  .leyenda div { display:flex; gap:6px; align-items:center; margin:2px 0; }
  .muestra { width:22px; height:10px; display:inline-block; }
  .maplibregl-popup-content { color:#1b2430; font:13px/1.4 system-ui, sans-serif; max-width:320px; }
  .err { color:#c0392b; } .avi { color:#b7791f; }
</style>
</head>
<body>
<aside>
  <h1>Glassoff · Revisión de spots</h1>
  <div class="tenue">${spots.length} spots · haz clic en uno para ver detalles. Revisa sobre todo los de confianza baja y los marcados con ✗/!.</div>
  <div class="filtros" id="filtros">
    <button data-f="todos" class="activo">Todos</button>
    <button data-f="problemas">Con avisos</button>
    <button data-f="baja">Confianza baja</button>
    <button data-f="media">Confianza media</button>
    <button data-f="sin-verificar">Sin verificar</button>
  </div>
  <div id="lista"></div>
  <div class="leyenda">
    <div><span class="muestra" style="background:#2b8cbe55;border:1px solid #2b8cbe"></span> Ventana de swell (de dónde viene)</div>
    <div><span class="muestra" style="border-top:3px solid #222"></span> Orientación de la playa (hacia dónde mira)</div>
    <div><span class="muestra" style="border-top:3px solid #2e9e5b"></span> Viento offshore (sopla hacia el mar)</div>
    <div><span class="muestra" style="border-top:2px dashed #8e44ad"></span> Playa → punto de consulta del modelo</div>
    <div><span class="punto" style="background:#2e9e5b"></span> confianza alta <span class="punto" style="background:#e0a100"></span> media <span class="punto" style="background:#d64541"></span> baja</div>
  </div>
  <p class="tenue">Mapa © colaboradores de OpenStreetMap. Datos de spots: borrador de Glassoff, sin verificar.</p>
</aside>
<div id="mapa"></div>
<script>
const DATOS = ${json};
const colorConf = { alta: '#2e9e5b', media: '#e0a100', baja: '#d64541' };
const mapa = new maplibregl.Map({
  container: 'mapa',
  style: {
    version: 8,
    sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">colaboradores de OpenStreetMap</a>' } },
    layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
  },
  center: [-4, 39], zoom: 4.8,
});
mapa.addControl(new maplibregl.NavigationControl(), 'top-right');
mapa.on('load', () => {
  mapa.addSource('spots', { type: 'geojson', data: DATOS.geojson });
  mapa.addLayer({ id: 'ventana', type: 'fill', source: 'spots', filter: ['==', ['get', 'capa'], 'ventana'], paint: { 'fill-color': '#2b8cbe', 'fill-opacity': 0.25 }, minzoom: 8 });
  mapa.addLayer({ id: 'ventana-borde', type: 'line', source: 'spots', filter: ['==', ['get', 'capa'], 'ventana'], paint: { 'line-color': '#2b8cbe', 'line-width': 1 }, minzoom: 8 });
  mapa.addLayer({ id: 'consulta-linea', type: 'line', source: 'spots', filter: ['==', ['get', 'capa'], 'consulta-linea'], paint: { 'line-color': '#8e44ad', 'line-width': 1.5, 'line-dasharray': [2, 2] }, minzoom: 8 });
  mapa.addLayer({ id: 'orientacion', type: 'line', source: 'spots', filter: ['==', ['get', 'capa'], 'orientacion'], paint: { 'line-color': '#222', 'line-width': 3 }, minzoom: 8 });
  mapa.addLayer({ id: 'offshore', type: 'line', source: 'spots', filter: ['==', ['get', 'capa'], 'offshore'], paint: { 'line-color': '#2e9e5b', 'line-width': 2.5 }, minzoom: 9 });
  mapa.addLayer({ id: 'consulta', type: 'circle', source: 'spots', filter: ['==', ['get', 'capa'], 'consulta'], paint: { 'circle-radius': 4, 'circle-color': '#8e44ad' }, minzoom: 8 });
  mapa.addLayer({ id: 'playa', type: 'circle', source: 'spots', filter: ['==', ['get', 'capa'], 'playa'], paint: {
    'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 4, 10, 8],
    'circle-color': ['match', ['get', 'confianza'], 'alta', colorConf.alta, 'media', colorConf.media, colorConf.baja],
    'circle-stroke-width': ['match', ['get', 'estado'], 'error', 3, 'aviso', 2, 1],
    'circle-stroke-color': ['match', ['get', 'estado'], 'error', '#c0392b', 'aviso', '#b7791f', '#fff'] } });
  mapa.on('click', 'playa', (e) => abrir(e.features[0].properties.id));
  mapa.on('mouseenter', 'playa', () => (mapa.getCanvas().style.cursor = 'pointer'));
  mapa.on('mouseleave', 'playa', () => (mapa.getCanvas().style.cursor = ''));
});
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let popup;
function abrir(id) {
  const s = DATOS.spots.find((x) => x.id === id);
  mapa.flyTo({ center: [s.playa.lon, s.playa.lat], zoom: 11.5 });
  popup?.remove();
  const probs = s.problemas.map((p) => '<div class="' + (p.gravedad === 'error' ? 'err">✗ ' : 'avi">! ') + esc(p.mensaje) + '</div>').join('');
  popup = new maplibregl.Popup({ maxWidth: '340px' }).setLngLat([s.playa.lon, s.playa.lat]).setHTML(
    '<b>' + esc(s.nombre) + '</b> <span style="color:#6b7684">' + esc(s.id) + '</span><br>' +
    esc(s.localidad) + ' (' + esc(s.provincia) + ')<br>' +
    'Mira a <b>' + s.orientacion + '°</b> · ventana <b>' + s.ventanaSwell.desde + '°–' + s.ventanaSwell.hasta + '°</b> · offshore <b>' + s.vientoOffshore + '°</b><br>' +
    'Marea: ' + esc(s.marea ? s.marea.preferencia + (s.marea.nota ? ' — ' + s.marea.nota : '') : 'no aplica') + '<br>' +
    'Fondo: ' + esc(s.fondo) + ' · ' + esc(s.tipoRompiente) + ' · nivel: ' + esc(s.nivel.join('/')) + '<br>' +
    '<i>' + esc(s.notas) + '</i><br>' +
    'Confianza: <b style="color:' + colorConf[s.confianza] + '">' + s.confianza + '</b>' + (s.notasConfianza ? ' — ' + esc(s.notasConfianza) : '') + probs
  ).addTo(mapa);
}
let filtro = 'todos';
function pasa(s) {
  if (filtro === 'problemas') return s.problemas.length > 0;
  if (filtro === 'baja' || filtro === 'media') return s.confianza === filtro;
  if (filtro === 'sin-verificar') return !s.verificado;
  return true;
}
function pintar() {
  const regiones = [...new Set(DATOS.spots.map((s) => s.regionNombre))];
  document.getElementById('lista').innerHTML = regiones.map((r) => {
    const ss = DATOS.spots.filter((s) => s.regionNombre === r && pasa(s));
    if (!ss.length) return '';
    return '<h2>' + esc(r) + ' (' + ss.length + ')</h2>' + ss.map((s) => {
      const e = s.problemas.some((p) => p.gravedad === 'error') ? '<span class="marca err">✗</span>' : s.problemas.length ? '<span class="marca avi">!</span>' : '';
      return '<div class="spot" data-id="' + esc(s.id) + '"><span class="punto" style="background:' + colorConf[s.confianza] + '"></span>' + esc(s.nombre) + e + '</div>';
    }).join('');
  }).join('');
}
document.getElementById('lista').addEventListener('click', (e) => { const d = e.target.closest('.spot'); if (d) abrir(d.dataset.id); });
document.getElementById('filtros').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  filtro = b.dataset.f;
  document.querySelectorAll('#filtros button').forEach((x) => x.classList.toggle('activo', x === b));
  pintar();
});
pintar();
</script>
</body>
</html>
`;
}

// Usado por el test para comprobar el escape.
export { esc as _escaparHtml };
