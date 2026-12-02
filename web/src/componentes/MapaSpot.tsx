/**
 * Mapa satélite a pantalla completa de un spot (se abre al tocar la foto aérea). Ortofotos PNOA
 * del IGN con zoom libre, el punto de la playa y el botón "Cómo llegar".
 * Se carga aparte (MapLibre pesa ~1 MB): solo cuando se abre.
 */
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
maplibregl.setWorkerUrl(urlWorker);
import { useEffect, useRef } from 'react';
import { urlComoLlegar } from '../formato.ts';

const TESELAS_PNOA =
  'https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&VERSION=1.0.0&Layer=OI.OrthoimageCoverage&Style=default&Format=image/jpeg&TileMatrixSet=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}';

const PIN = `<svg viewBox="0 0 32 42" width="34" height="44" style="filter:drop-shadow(0 3px 6px rgba(0,0,0,.55))" aria-hidden="true">
  <path d="M16 41C16 41 3 25.5 3 15.5a13 13 0 0 1 26 0C29 25.5 16 41 16 41z" fill="#fff"/>
  <circle cx="16" cy="15.5" r="5" fill="#111"/></svg>`;

export default function MapaSpot({ nombre, lat, lon, onCerrar }: { nombre: string; lat: number; lon: number; onCerrar: () => void }) {
  const contenedor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const m = new maplibregl.Map({
      container: contenedor.current!,
      style: {
        version: 8,
        sources: {
          pnoa: {
            type: 'raster',
            tiles: [TESELAS_PNOA],
            tileSize: 256,
            maxzoom: 19,
            attribution: 'Ortofotos <a href="https://pnoa.ign.es" target="_blank" rel="noopener">PNOA © IGN</a>',
          },
        },
        layers: [
          { id: 'fondo', type: 'background', paint: { 'background-color': '#14181b' } },
          { id: 'pnoa', type: 'raster', source: 'pnoa', paint: { 'raster-fade-duration': 200 } },
        ],
      },
      center: [lon, lat],
      zoom: 15.4,
      minZoom: 6,
      maxZoom: 19.5,
      // Sin la "i" de créditos sobre el mapa (molestaba al tocar): los créditos de
      // OpenStreetMap, OpenFreeMap/OpenMapTiles e IGN están en Ajustes → Fuentes de datos.
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    const pin = document.createElement('div');
    pin.innerHTML = PIN;
    new maplibregl.Marker({ element: pin, anchor: 'bottom' }).setLngLat([lon, lat]).addTo(m);

    // Mientras está abierto, la página de debajo no se desplaza; Escape cierra.
    const raiz = document.documentElement;
    const antes = raiz.style.overflow;
    raiz.style.overflow = 'hidden';
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', tecla);
    return () => {
      raiz.style.overflow = antes;
      window.removeEventListener('keydown', tecla);
      m.remove();
    };
  }, [lat, lon, onCerrar]);

  return (
    <div className="abrir-mapa mapa-completo fixed inset-0 z-[60] bg-[#14181b]" role="dialog" aria-modal="true" aria-label={`Mapa de ${nombre}`}>
      <div ref={contenedor} className="h-full w-full" />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-3 px-3 pt-[calc(var(--alto-cabecera)+4px)]">
        <button onClick={onCerrar} aria-label="Cerrar mapa" className="vidrio-foto pulsable pointer-events-auto grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <span className="vidrio-foto min-w-0 truncate rounded-full px-3.5 py-2 text-[14px] font-semibold">{nombre}</span>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-4 pb-[calc(20px+env(safe-area-inset-bottom))]">
        <a
          href={urlComoLlegar(lat, lon, nombre)}
          target="_blank"
          rel="noopener noreferrer"
          className="pulsable pointer-events-auto inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-semibold text-black shadow-[0_10px_30px_-8px_rgba(0,0,0,0.6)]"
        >
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden="true">
            <path d="M20.2 3.8a.9.9 0 0 0-1-.2L3.9 10.3a.9.9 0 0 0 .1 1.7l6.3 1.7 1.7 6.3a.9.9 0 0 0 1.7.1l6.7-15.3a.9.9 0 0 0-.2-1z" />
          </svg>
          Cómo llegar
        </a>
      </div>
    </div>
  );
}
