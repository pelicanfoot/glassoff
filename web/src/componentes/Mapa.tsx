import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre 6 carga su worker (módulo ES) por URL; se la damos explícitamente para que funcione
// igual en desarrollo y en el build de Vite.
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
maplibregl.setWorkerUrl(urlWorker);
import { useEffect, useRef } from 'react';
import { nivelDeNota } from '@core/valoracion/escala.ts';
import { num } from '../formato.ts';
import type { OleajeMapa } from '../api.ts';

export interface PuntoMapa {
  id: string;
  nombre: string;
  lat: number;
  lon: number;
  nota: number | null;
  /** Texto de la etiqueta del spot elegido (p. ej. "1,2–1,6 m"). */
  etiqueta: string | null;
}

/** Encuadres: península + Baleares, y Canarias aparte (como en los mapas del tiempo). */
const VISTAS = {
  peninsula: [[-9.6, 35.9], [4.5, 44.0]] as [[number, number], [number, number]],
  canarias: [[-18.3, 27.5], [-13.2, 29.5]] as [[number, number], [number, number]],
};

/**
 * Margen para encuadrar: arriba, los controles; abajo, el carrusel de tarjetas (y en el móvil,
 * además, la barra de navegación flotante, que va encima del mapa).
 */
const MOVIL = typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches;
const MARGEN = { top: 100, bottom: MOVIL ? 236 : 150, left: 24, right: 24 };
/** Encuadre de las vistas de región: más ajustado a los lados para que la costa se vea grande. */
const ENCUADRE = { top: 96, bottom: MOVIL ? 210 : 140, left: 6, right: 6 };

const ESTILO = {
  claro: 'https://tiles.openfreemap.org/styles/positron',
  oscuro: 'https://tiles.openfreemap.org/styles/dark',
};

/** Ortofotos PNOA del IGN (CC BY 4.0): España a máxima resolución; alrededores, a escala baja. */
const TESELAS_PNOA =
  'https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&VERSION=1.0.0&Layer=OI.OrthoimageCoverage&Style=default&Format=image/jpeg&TileMatrixSet=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}';

/** Rótulos del mapa base en español cuando existan (name:es), si no el nombre local. */
function rotularEnEspanol(m: maplibregl.Map) {
  for (const capa of m.getStyle().layers ?? []) {
    if (capa.type !== 'symbol') continue;
    const campo = m.getLayoutProperty(capa.id, 'text-field');
    if (campo && JSON.stringify(campo).includes('name')) {
      m.setLayoutProperty(capa.id, 'text-field', ['coalesce', ['get', 'name:es'], ['get', 'name']]);
    }
  }
}

/** Mapa base más limpio: las carreteras solo aparecen al acercarse (de lejos son ruido). */
function calmarMapaBase(m: maplibregl.Map) {
  for (const capa of m.getStyle().layers ?? []) {
    const fuente = (capa as { 'source-layer'?: string })['source-layer'];
    if (fuente === 'transportation' || fuente === 'transportation_name') {
      m.setLayerZoomRange(capa.id, Math.max(capa.minzoom ?? 0, 7.5), capa.maxzoom ?? 24);
    }
  }
}

/** Capa satélite (oculta o visible) por debajo de los rótulos del mapa base. */
function ponerSatelite(m: maplibregl.Map, visible: boolean) {
  if (!m.getSource('pnoa')) {
    m.addSource('pnoa', {
      type: 'raster',
      tiles: [TESELAS_PNOA],
      tileSize: 256,
      maxzoom: 19,
      bounds: [-20, 26, 6, 45.5],
      attribution: 'Ortofotos <a href="https://pnoa.ign.es" target="_blank" rel="noopener">PNOA © IGN</a>',
    });
  }
  if (!m.getLayer('pnoa')) {
    const primerRotulo = m.getStyle().layers?.find((c) => c.type === 'symbol')?.id;
    m.addLayer({ id: 'pnoa', type: 'raster', source: 'pnoa', paint: { 'raster-fade-duration': 250 } }, primerRotulo);
  }
  m.setLayoutProperty('pnoa', 'visibility', visible ? 'visible' : 'none');
}

/** Colores del campo de oleaje por altura (m): de azul (poco) a violeta (mucho). */
export const ESCALA_OLEAJE: Array<[number, string]> = [
  [0, '#1d4f8f'],
  [0.5, '#1f86b8'],
  [1, '#22b0a0'],
  [1.5, '#8cc63f'],
  [2, '#f2c230'],
  [3, '#f08a2e'],
  [4, '#e0453a'],
  [6, '#a83279'],
];

/** Puntos del fotograma elegido como GeoJSON (sin los nulos). */
function geojsonOleaje(o: OleajeMapa | null, f: number) {
  const features = [];
  if (o) {
    const fr = Math.min(Math.max(0, f), o.tiempos.length - 1);
    for (let i = 0; i < o.puntos.length; i++) {
      const h = o.altura[fr]?.[i];
      if (h === null || h === undefined) continue;
      features.push({
        type: 'Feature' as const,
        properties: { h, d: o.direccion[fr]?.[i] ?? 0, p: o.periodo[fr]?.[i] ?? null },
        geometry: { type: 'Point' as const, coordinates: o.puntos[i]! },
      });
    }
  }
  return { type: 'FeatureCollection' as const, features };
}

/** Flecha blanca (dirección del oleaje) dibujada en un lienzo, para la capa de símbolos. */
function imagenFlecha(): ImageData {
  const px = 3;
  const lado = 18 * px;
  const c = document.createElement('canvas');
  c.width = c.height = lado;
  const ctx = c.getContext('2d')!;
  ctx.translate(lado / 2, lado / 2);
  ctx.scale(px, px);
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(4.5, 4);
  ctx.lineTo(0, 1.8);
  ctx.lineTo(-4.5, 4);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 2;
  ctx.fill();
  return ctx.getImageData(0, 0, lado, lado);
}

const variable = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const coloresEscala = () => [0, 1, 2, 3, 4, 5].map((i) => variable(`--n${i}`));

function geojson(puntos: PuntoMapa[]) {
  return {
    type: 'FeatureCollection' as const,
    features: puntos.map((p) => ({
      type: 'Feature' as const,
      properties: {
        id: p.id,
        nombre: p.nombre,
        paso: p.nota === null ? -1 : nivelDeNota(p.nota).valor,
        orden: p.nota ?? -1,
      },
      geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
    })),
  };
}

type Coordenadas = [number, number];
const coordenadas = (f: { geometry: unknown }) => (f.geometry as { coordinates: Coordenadas }).coordinates;

/**
 * Mapa de spots: un punto fino por spot, del color de su nota (los mejores, encima). El spot
 * elegido se destaca y lleva una etiqueta con su altura.
 */
export function Mapa({
  puntos,
  tema,
  satelite = false,
  oleaje = null,
  fotograma = 0,
  capaOleaje = false,
  ubicacion = null,
  seleccion,
  centrarEn,
  onElegir,
  onVisibles,
  className = '',
  children,
}: {
  puntos: PuntoMapa[];
  tema: 'claro' | 'oscuro';
  satelite?: boolean;
  /** Campo de oleaje (capa) y fotograma a mostrar. */
  oleaje?: OleajeMapa | null;
  fotograma?: number;
  capaOleaje?: boolean;
  /** Tu posición (botón "Mi ubicación"): se marca y el mapa va hacia ella. */
  ubicacion?: { lon: number; lat: number } | null;
  /** Spot marcado (cambia en directo al deslizar el carrusel). */
  seleccion: string | null;
  /** Spot que el mapa debe traer a la vista si queda fuera (al soltar el carrusel). */
  centrarEn: { id: string } | null;
  onElegir: (id: string) => void;
  /** Spots dentro del encuadre, al cargar y tras cada movimiento del usuario. */
  onVisibles: (ids: string[]) => void;
  className?: string;
  children?: React.ReactNode;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const puntosRef = useRef(puntos);
  puntosRef.current = puntos;
  const elegirRef = useRef(onElegir);
  elegirRef.current = onElegir;
  const visiblesRef = useRef(onVisibles);
  visiblesRef.current = onVisibles;
  const sateliteRef = useRef(satelite);
  sateliteRef.current = satelite;
  const oleajeRef = useRef({ oleaje, fotograma, capaOleaje });
  oleajeRef.current = { oleaje, fotograma, capaOleaje };
  const seleccionRef = useRef(seleccion);
  seleccionRef.current = seleccion;
  /** Movimientos que hace la app (seguir al carrusel): no recalculan la lista de tarjetas. */
  const movimientoPropio = useRef(false);
  const marcador = useRef<maplibregl.Marker | null>(null);

  const avisarVisibles = (m: maplibregl.Map) => {
    const b = m.getBounds();
    visiblesRef.current(puntosRef.current.filter((p) => b.contains([p.lon, p.lat])).map((p) => p.id));
  };

  /** Etiqueta (marcador HTML con la altura) y punto destacado del spot elegido. */
  const marcarElegido = (m: maplibregl.Map) => {
    const p = puntosRef.current.find((x) => x.id === seleccionRef.current);
    (m.getSource('elegido') as maplibregl.GeoJSONSource | undefined)?.setData(geojson(p ? [p] : []));
    marcador.current?.remove();
    marcador.current = null;
    if (!p) return;
    // MapLibre coloca el marcador con transform: la animación va en la pastilla interior.
    const el = document.createElement('div');
    const pastilla = document.createElement('span');
    pastilla.className = 'etiqueta-mapa';
    const paso = p.nota === null ? null : nivelDeNota(p.nota).valor;
    pastilla.style.background = paso === null ? 'var(--c-superficie)' : `var(--n${paso})`;
    pastilla.style.color = paso === null ? 'var(--c-tinta)' : `var(--n${paso}-t)`;
    pastilla.textContent = p.etiqueta ?? (p.nota === null ? 'Sin dato' : num(p.nota));
    el.appendChild(pastilla);
    el.style.pointerEvents = 'none';
    marcador.current = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -13] }).setLngLat([p.lon, p.lat]).addTo(m);
  };

  // Capas de spots: se (re)crean tras cada carga de estilo (cambio de tema).
  const pintarCapas = (m: maplibregl.Map) => {
    const c = coloresEscala();
    const sinDato = variable('--c-tenue');
    const superficie = variable('--c-superficie');
    const tinta = variable('--c-tinta');
    const porPaso = ['match', ['get', 'paso'], 0, c[0]!, 1, c[1]!, 2, c[2]!, 3, c[3]!, 4, c[4]!, 5, c[5]!, sinDato] as maplibregl.ExpressionSpecification;
    // Capa de oleaje (por debajo de los spots): campo de color difuminado y flechas de dirección.
    const o = oleajeRef.current;
    m.addSource('oleaje', { type: 'geojson', data: geojsonOleaje(o.oleaje, o.fotograma) });
    const visible = o.capaOleaje ? 'visible' : 'none';
    m.addLayer({
      id: 'oleaje-campo',
      type: 'circle',
      source: 'oleaje',
      layout: { visibility: visible },
      paint: {
        // Radio ≈ la separación de la rejilla (0,5°) en píxeles, para que los puntos se fundan.
        'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 4, 16, 6, 64, 8, 256, 10, 1024],
        'circle-blur': 1,
        'circle-opacity': 0.5,
        'circle-color': ['interpolate', ['linear'], ['get', 'h'], ...ESCALA_OLEAJE.flat()] as unknown as maplibregl.ExpressionSpecification,
      },
    });
    if (!m.hasImage('flecha-ola')) m.addImage('flecha-ola', imagenFlecha(), { pixelRatio: 3 });
    m.addLayer({
      id: 'oleaje-flecha',
      type: 'symbol',
      source: 'oleaje',
      minzoom: 5,
      layout: {
        visibility: visible,
        'icon-image': 'flecha-ola',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 8, 1],
        'icon-rotate': ['+', ['get', 'd'], 180],
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });

    m.addSource('spots', { type: 'geojson', data: geojson(puntosRef.current) });
    m.addSource('elegido', { type: 'geojson', data: geojson([]) });

    m.addLayer({
      id: 'spots-punto',
      type: 'circle',
      source: 'spots',
      // Los mejores, encima.
      layout: { 'circle-sort-key': ['get', 'orden'] },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 4.5, 7, 6.5, 10, 8.5],
        'circle-color': porPaso,
        'circle-stroke-color': superficie,
        'circle-stroke-width': 1.5,
      },
    });
    m.addLayer({
      id: 'spots-nombre',
      type: 'symbol',
      source: 'spots',
      minzoom: 9,
      layout: {
        'text-field': ['get', 'nombre'],
        'text-size': 12,
        'text-font': ['Noto Sans Regular'],
        'text-offset': [0, 1.2],
        'text-anchor': 'top',
        'text-optional': true,
        'symbol-sort-key': ['-', 0, ['get', 'orden']],
      },
      paint: { 'text-color': tinta, 'text-halo-color': superficie, 'text-halo-width': 1.5 },
    });
    // Spot elegido: más grande y con aro, encima de todo.
    m.addLayer({
      id: 'spots-elegido',
      type: 'circle',
      source: 'elegido',
      paint: {
        'circle-radius': 9.5,
        'circle-color': porPaso,
        'circle-stroke-color': superficie,
        'circle-stroke-width': 3,
      },
    });
    marcarElegido(m);
  };

  useEffect(() => {
    if (!contenedor.current) return;
    // Se abre donde lo dejaste; la primera vez, la península bien encuadrada.
    let guardada: { c: [number, number]; z: number } | null = null;
    try {
      guardada = JSON.parse(localStorage.getItem('glassoff:mapa') ?? 'null');
    } catch {
      /* sin posición guardada */
    }
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: ESTILO[tema],
      ...(guardada ? { center: guardada.c, zoom: guardada.z } : { bounds: VISTAS.peninsula, fitBoundsOptions: { padding: ENCUADRE } }),
      maxZoom: 18,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    // Con ratón: botones de zoom y nombre al pasar por encima. En el móvil nada de eso: zoom con
    // los dedos (como en Mapas) y, al tocar, el spot se elige directamente.
    const raton = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (raton) m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    m.on('style.load', () => {
      rotularEnEspanol(m);
      calmarMapaBase(m);
      ponerSatelite(m, sateliteRef.current);
      pintarCapas(m);
    });
    // Créditos plegados (solo la "i"; se despliegan al tocarla). MapLibre los abre al cargar.
    const plegarCreditos = () => m.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    m.once('load', () => {
      plegarCreditos();
      avisarVisibles(m);
    });
    m.on('resize', plegarCreditos);
    m.on('moveend', () => {
      const c = m.getCenter();
      localStorage.setItem('glassoff:mapa', JSON.stringify({ c: [+c.lng.toFixed(4), +c.lat.toFixed(4)], z: +m.getZoom().toFixed(2) }));
      if (movimientoPropio.current) {
        movimientoPropio.current = false;
        return;
      }
      avisarVisibles(m);
    });

    if (raton) {
      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12 });
      m.on('mouseenter', 'spots-punto', (e) => {
        m.getCanvas().style.cursor = 'pointer';
        const f = e.features?.[0];
        if (f) popup.setLngLat(coordenadas(f)).setText((f.properties as { nombre: string }).nombre).addTo(m);
      });
      m.on('mouseleave', 'spots-punto', () => {
        m.getCanvas().style.cursor = '';
        popup.remove();
      });
    }

    // Toque generoso: el spot más cercano en un radio de 24 px.
    m.on('click', (e) => {
      const r = 24;
      const { x, y } = e.point;
      const cerca = m.queryRenderedFeatures(
        [
          [x - r, y - r],
          [x + r, y + r],
        ],
        { layers: ['spots-elegido', 'spots-punto'] },
      );
      let mejor: { f: maplibregl.MapGeoJSONFeature; d: number } | null = null;
      for (const f of cerca) {
        const p = m.project(coordenadas(f));
        const d = Math.hypot(p.x - x, p.y - y);
        if (!mejor || d < mejor.d) mejor = { f, d };
      }
      const id = (mejor?.f.properties as { id?: string } | undefined)?.id;
      if (id) elegirRef.current(id);
    });

    // Si el contenedor cambia de tamaño (la pestaña del mapa se oculta y vuelve), se reajusta.
    const ro = new ResizeObserver(() => {
      if (contenedor.current && contenedor.current.clientWidth > 0) m.resize();
    });
    ro.observe(contenedor.current);

    mapa.current = m;
    if (import.meta.env.DEV) (window as unknown as { __mapa: maplibregl.Map }).__mapa = m;
    m.on('error', (e) => console.warn('[mapa]', e.error?.message ?? e));
    return () => {
      ro.disconnect();
      marcador.current?.remove();
      m.remove();
      mapa.current = null;
    };
    // El estilo inicial se fija una vez; los cambios de tema se aplican abajo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cambio de tema: nuevo estilo base y colores de la escala del modo.
  const temaInicial = useRef(tema);
  useEffect(() => {
    const m = mapa.current;
    if (!m || temaInicial.current === tema) return;
    temaInicial.current = tema;
    m.setStyle(ESTILO[tema]);
  }, [tema]);

  // Capa de oleaje: datos, fotograma y visibilidad.
  useEffect(() => {
    const m = mapa.current;
    (m?.getSource('oleaje') as maplibregl.GeoJSONSource | undefined)?.setData(geojsonOleaje(oleaje, fotograma));
  }, [oleaje, fotograma]);
  useEffect(() => {
    const m = mapa.current;
    for (const id of ['oleaje-campo', 'oleaje-flecha']) if (m?.getLayer(id)) m.setLayoutProperty(id, 'visibility', capaOleaje ? 'visible' : 'none');
  }, [capaOleaje]);

  // Mi ubicación: punto azul y vuelo hasta allí (la lista de tarjetas pasa a ser la de la zona).
  const marcadorYo = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const m = mapa.current;
    if (!m || !ubicacion) return;
    marcadorYo.current?.remove();
    const el = document.createElement('div');
    el.className = 'punto-yo';
    marcadorYo.current = new maplibregl.Marker({ element: el }).setLngLat([ubicacion.lon, ubicacion.lat]).addTo(m);
    m.flyTo({ center: [ubicacion.lon, ubicacion.lat], zoom: Math.max(m.getZoom(), 9), padding: MARGEN, duration: 1400 });
    return () => {
      marcadorYo.current?.remove();
    };
  }, [ubicacion]);

  // Vista satélite encendida o apagada.
  useEffect(() => {
    const m = mapa.current;
    if (m?.getLayer('pnoa')) m.setLayoutProperty('pnoa', 'visibility', satelite ? 'visible' : 'none');
  }, [satelite]);

  // Cambio de datos (ahora / hoy / mañana).
  useEffect(() => {
    const m = mapa.current;
    (m?.getSource('spots') as maplibregl.GeoJSONSource | undefined)?.setData(geojson(puntos));
    if (m?.getSource('elegido')) marcarElegido(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puntos]);

  // Spot elegido: se marca al momento.
  useEffect(() => {
    const m = mapa.current;
    if (m?.getSource('elegido')) marcarElegido(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccion]);

  // Si queda fuera de la zona útil (tapado por el carrusel o fuera de la pantalla), el mapa lo
  // trae suavemente.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !centrarEn) return;
    const p = puntosRef.current.find((x) => x.id === centrarEn.id);
    if (!p) return;
    const q = m.project([p.lon, p.lat]);
    const { clientWidth: w, clientHeight: h } = m.getContainer();
    // Holgura lateral para que la etiqueta (centrada sobre el punto) no quede cortada.
    const lado = 64;
    const dentro = q.x > lado && q.x < w - lado && q.y > MARGEN.top && q.y < h - MARGEN.bottom;
    // Desde la vista de toda la costa, elegir un spot acerca el mapa a su zona (como en Surfline).
    const lejos = m.getZoom() < 7;
    if (!dentro || lejos) {
      movimientoPropio.current = true;
      m.easeTo({
        center: [p.lon, p.lat],
        zoom: lejos ? 9 : m.getZoom(),
        padding: MARGEN,
        duration: lejos ? 1100 : 700,
        easing: (t) => 1 - Math.pow(1 - t, 3),
      });
    }
  }, [centrarEn]);

  const ir = (v: keyof typeof VISTAS) => mapa.current?.fitBounds(VISTAS[v], { padding: ENCUADRE, duration: 800 });
  return (
    <div className={`mapa-carrusel relative ${className}`}>
      <div ref={contenedor} className="h-full w-full" role="region" aria-label="Mapa de spots coloreados por nota" />
      {children}
      <div className="absolute left-3 top-[60px] z-10 flex gap-1.5">
        {(['peninsula', 'canarias'] as const).map((v) => (
          <button
            key={v}
            onClick={() => ir(v)}
            className="vidrio vidrio-fuerte pulsable h-8 rounded-full px-3 text-[12px] font-semibold text-tinta-2"
          >
            {v === 'peninsula' ? 'Península y Baleares' : 'Canarias'}
          </button>
        ))}
      </div>
    </div>
  );
}
