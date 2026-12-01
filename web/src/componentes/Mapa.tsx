import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre 6 carga su worker (módulo ES) por URL; se la damos explícitamente para que funcione
// igual en desarrollo y en el build de Vite.
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
maplibregl.setWorkerUrl(urlWorker);
import { useEffect, useRef } from 'react';
import { nivelDeNota } from '@core/valoracion/escala.ts';
import { num } from '../formato.ts';

export interface PuntoMapa {
  id: string;
  nombre: string;
  lat: number;
  lon: number;
  nota: number | null;
}

/** Encuadres: península + Baleares, y Canarias aparte (como en los mapas del tiempo). */
const VISTAS = {
  peninsula: [[-9.6, 35.9], [4.5, 44.0]] as [[number, number], [number, number]],
  canarias: [[-18.3, 27.5], [-13.2, 29.5]] as [[number, number], [number, number]],
};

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

const ESTILO = {
  claro: 'https://tiles.openfreemap.org/styles/positron',
  oscuro: 'https://tiles.openfreemap.org/styles/dark',
};

function coloresEscala(): string[] {
  const cs = getComputedStyle(document.documentElement);
  return [0, 1, 2, 3, 4, 5].map((i) => cs.getPropertyValue(`--n${i}`).trim());
}
function coloresTexto(): string[] {
  const cs = getComputedStyle(document.documentElement);
  return [0, 1, 2, 3, 4, 5].map((i) => cs.getPropertyValue(`--n${i}-t`).trim());
}

function geojson(puntos: PuntoMapa[]) {
  return {
    type: 'FeatureCollection' as const,
    features: puntos.map((p) => ({
      type: 'Feature' as const,
      properties: {
        id: p.id,
        nombre: p.nombre,
        paso: p.nota === null ? -1 : nivelDeNota(p.nota).valor,
        texto: p.nota === null ? '' : num(p.nota),
        orden: p.nota ?? -1,
      },
      geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
    })),
  };
}

export function Mapa({
  puntos,
  tema,
  onElegir,
  className = '',
}: {
  puntos: PuntoMapa[];
  tema: 'claro' | 'oscuro';
  onElegir: (id: string) => void;
  className?: string;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const puntosRef = useRef(puntos);
  puntosRef.current = puntos;
  const elegirRef = useRef(onElegir);
  elegirRef.current = onElegir;

  // Capas de spots: se (re)crean tras cada carga de estilo.
  const pintarCapas = (m: maplibregl.Map) => {
    const fondo = coloresEscala();
    const texto = coloresTexto();
    const porPaso = (cs: string[], sinDato: string) =>
      ['match', ['get', 'paso'], 0, cs[0]!, 1, cs[1]!, 2, cs[2]!, 3, cs[3]!, 4, cs[4]!, 5, cs[5]!, sinDato] as maplibregl.ExpressionSpecification;
    const superficie = getComputedStyle(document.documentElement).getPropertyValue('--c-superficie').trim();
    m.addSource('spots', { type: 'geojson', data: geojson(puntosRef.current) });
    m.addLayer({
      id: 'spots-circulo',
      type: 'circle',
      source: 'spots',
      layout: { 'circle-sort-key': ['get', 'orden'] },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 5, 7, 11, 10, 14],
        'circle-color': porPaso(fondo, '#888'),
        'circle-stroke-color': superficie,
        'circle-stroke-width': 1.5,
      },
    });
    m.addLayer({
      id: 'spots-nota',
      type: 'symbol',
      source: 'spots',
      minzoom: 6.3,
      layout: {
        'text-field': ['get', 'texto'],
        'text-size': 11,
        'text-font': ['Noto Sans Bold'],
        'text-allow-overlap': true,
        'symbol-sort-key': ['get', 'orden'],
      },
      paint: { 'text-color': porPaso(texto, '#fff') },
    });
    m.addLayer({
      id: 'spots-nombre',
      type: 'symbol',
      source: 'spots',
      minzoom: 8.5,
      layout: {
        'text-field': ['get', 'nombre'],
        'text-size': 12,
        'text-font': ['Noto Sans Regular'],
        'text-offset': [0, 1.5],
        'text-anchor': 'top',
        'text-optional': true,
      },
      paint: {
        'text-color': getComputedStyle(document.documentElement).getPropertyValue('--c-tinta').trim(),
        'text-halo-color': superficie,
        'text-halo-width': 1.5,
      },
    });
  };

  useEffect(() => {
    if (!contenedor.current) return;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: ESTILO[tema],
      bounds: VISTAS.peninsula,
      fitBoundsOptions: { padding: 16 },
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('style.load', () => {
      rotularEnEspanol(m);
      pintarCapas(m);
    });
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12 });
    m.on('mouseenter', 'spots-circulo', (e) => {
      m.getCanvas().style.cursor = 'pointer';
      const f = e.features?.[0];
      if (!f) return;
      const p = f.properties as { nombre: string; texto: string };
      popup
        .setLngLat((f.geometry as { coordinates: [number, number] }).coordinates)
        .setHTML(`<strong>${p.nombre.replace(/</g, '&lt;')}</strong>${p.texto ? ` · ${p.texto}` : ''}`)
        .addTo(m);
    });
    m.on('mouseleave', 'spots-circulo', () => {
      m.getCanvas().style.cursor = '';
      popup.remove();
    });
    m.on('click', 'spots-circulo', (e) => {
      const id = e.features?.[0]?.properties?.id as string | undefined;
      if (id) elegirRef.current(id);
    });
    mapa.current = m;
    if (import.meta.env.DEV) (window as unknown as { __mapa: maplibregl.Map }).__mapa = m;
    m.on('error', (e) => console.warn('[mapa]', e.error?.message ?? e));
    return () => {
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

  // Cambio de datos (ahora / próximas / mañana).
  useEffect(() => {
    const s = mapa.current?.getSource('spots') as maplibregl.GeoJSONSource | undefined;
    s?.setData(geojson(puntos));
  }, [puntos]);

  const ir = (v: keyof typeof VISTAS) => mapa.current?.fitBounds(VISTAS[v], { padding: 16, duration: 700 });
  return (
    <div className={`relative ${className}`}>
      <div ref={contenedor} className="h-full w-full" role="region" aria-label="Mapa de spots coloreados por nota" />
      <div className="absolute bottom-8 left-2 z-10 flex gap-1">
        {(['peninsula', 'canarias'] as const).map((v) => (
          <button
            key={v}
            onClick={() => ir(v)}
            className="rounded-lg bg-superficie/90 px-2.5 py-1 text-[12px] font-medium text-tinta shadow-sm ring-1 ring-borde backdrop-blur hover:bg-superficie"
          >
            {v === 'peninsula' ? 'Península y Baleares' : 'Canarias'}
          </button>
        ))}
      </div>
    </div>
  );
}
