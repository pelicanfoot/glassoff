/**
 * Revisar spots: se recorren los spots sin verificar uno a uno sobre la foto aérea, con lo que
 * dice su ficha dibujado encima (hacia dónde mira, de dónde le entra el swell, desde dónde sopla
 * el terral y el punto de consulta del modelo). Se marca "Correcto", "Corregir" (con una nota) o
 * "No lo conozco", y al final se envía la revisión (se copia o se comparte) para aplicarla.
 * Las respuestas se guardan en el móvil hasta enviarlas.
 */
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
maplibregl.setWorkerUrl(urlWorker);
import { useEffect, useMemo, useRef, useState } from 'react';
import { destino, type LatLon } from '@core/angulos.ts';
import { NOMBRE_REGION, type Spot } from '@core/spots.ts';
import { useSpots } from '../api.ts';
import { Icono } from '../componentes/Iconos.tsx';
import { useLocal } from '../estado.ts';
import { cardinal } from '../formato.ts';
import { vibrar } from '../movimiento.ts';

type Estado = 'correcto' | 'corregir' | 'desconocido';
type Respuestas = Record<string, { estado: Estado; nota?: string }>;

const TESELAS_PNOA =
  'https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&VERSION=1.0.0&Layer=OI.OrthoimageCoverage&Style=default&Format=image/jpeg&TileMatrixSet=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}';

/** Márgenes del encuadre: arriba el contador y abajo la leyenda no deben tapar nada. */
const RELLENO = { top: 60, bottom: 96, left: 36, right: 36 };

const COLOR = { swell: '#3d9bff', mira: '#ffffff', terral: '#ff8a3d', consulta: '#f2c230' };

const MAREA = { baja: 'baja', 'baja-media': 'baja a media', media: 'media', 'media-alta': 'media a alta', alta: 'alta', todas: 'cualquiera' } as const;

/** Abanico de la ventana de swell: desde la playa hacia las direcciones de donde viene. */
function abanico(p: LatLon, desde: number, hasta: number, km: number): Array<[number, number]> {
  const ancho = (hasta - desde + 360) % 360 || 360;
  const pasos = Math.max(6, Math.round(ancho / 6));
  const puntos: Array<[number, number]> = [[p.lon, p.lat]];
  for (let i = 0; i <= pasos; i++) {
    const d = destino(p, desde + (ancho * i) / pasos, km);
    puntos.push([d.lon, d.lat]);
  }
  puntos.push([p.lon, p.lat]);
  return puntos;
}

function capas(s: Spot) {
  const linea = (a: LatLon, b: LatLon, tipo: string) => ({
    type: 'Feature' as const,
    properties: { tipo },
    geometry: { type: 'LineString' as const, coordinates: [[a.lon, a.lat], [b.lon, b.lat]] },
  });
  return {
    type: 'FeatureCollection' as const,
    features: [
      { type: 'Feature' as const, properties: { tipo: 'swell' }, geometry: { type: 'Polygon' as const, coordinates: [abanico(s.playa, s.ventanaSwell.desde, s.ventanaSwell.hasta, 2.2)] } },
      linea(s.playa, destino(s.playa, s.orientacion, 1.4), 'mira'),
      linea(destino(s.playa, s.vientoOffshore, 1.4), s.playa, 'terral'),
      { type: 'Feature' as const, properties: { tipo: 'consulta' }, geometry: { type: 'Point' as const, coordinates: [s.consulta.lon, s.consulta.lat] } },
      { type: 'Feature' as const, properties: { tipo: 'playa' }, geometry: { type: 'Point' as const, coordinates: [s.playa.lon, s.playa.lat] } },
    ],
  };
}

function encuadre(s: Spot): [[number, number], [number, number]] {
  const pts = [s.playa, s.consulta, destino(s.playa, s.orientacion, 2.4), destino(s.playa, s.vientoOffshore, 1.6)];
  const lons = pts.map((p) => p.lon);
  const lats = pts.map((p) => p.lat);
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ];
}

function MapaRevision({ spot }: { spot: Spot }) {
  const caja = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const spotRef = useRef(spot);
  spotRef.current = spot;

  useEffect(() => {
    const m = new maplibregl.Map({
      container: caja.current!,
      style: {
        version: 8,
        sources: { pnoa: { type: 'raster', tiles: [TESELAS_PNOA], tileSize: 256, maxzoom: 19 } },
        layers: [
          { id: 'fondo', type: 'background', paint: { 'background-color': '#14181b' } },
          { id: 'pnoa', type: 'raster', source: 'pnoa' },
        ],
      },
      bounds: encuadre(spot),
      fitBoundsOptions: { padding: RELLENO, maxZoom: 15 },
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    m.on('load', () => {
      m.addSource('ficha', { type: 'geojson', data: capas(spotRef.current) });
      m.addLayer({ id: 'swell', type: 'fill', source: 'ficha', filter: ['==', ['get', 'tipo'], 'swell'], paint: { 'fill-color': COLOR.swell, 'fill-opacity': 0.28 } });
      m.addLayer({ id: 'swell-borde', type: 'line', source: 'ficha', filter: ['==', ['get', 'tipo'], 'swell'], paint: { 'line-color': COLOR.swell, 'line-width': 1.5 } });
      // Borde oscuro bajo las líneas: se leen igual sobre mar, arena o campo.
      m.addLayer({ id: 'lineas-borde', type: 'line', source: 'ficha', filter: ['in', ['get', 'tipo'], ['literal', ['mira', 'terral']]], paint: { 'line-color': '#000', 'line-opacity': 0.55, 'line-width': 6 } });
      m.addLayer({ id: 'mira', type: 'line', source: 'ficha', filter: ['==', ['get', 'tipo'], 'mira'], paint: { 'line-color': COLOR.mira, 'line-width': 3 } });
      m.addLayer({ id: 'terral', type: 'line', source: 'ficha', filter: ['==', ['get', 'tipo'], 'terral'], paint: { 'line-color': COLOR.terral, 'line-width': 3, 'line-dasharray': [2, 1.5] } });
      m.addLayer({ id: 'consulta', type: 'circle', source: 'ficha', filter: ['==', ['get', 'tipo'], 'consulta'], paint: { 'circle-radius': 6, 'circle-color': COLOR.consulta, 'circle-stroke-color': '#000', 'circle-stroke-width': 1.5 } });
      m.addLayer({ id: 'playa', type: 'circle', source: 'ficha', filter: ['==', ['get', 'tipo'], 'playa'], paint: { 'circle-radius': 7, 'circle-color': '#fff', 'circle-stroke-color': '#000', 'circle-stroke-width': 2 } });
    });
    mapa.current = m;
    return () => m.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    (m.getSource('ficha') as maplibregl.GeoJSONSource | undefined)?.setData(capas(spot));
    m.fitBounds(encuadre(spot), { padding: RELLENO, maxZoom: 15, duration: 600 });
  }, [spot]);

  return <div ref={caja} className="h-full w-full" />;
}

export function Revisar() {
  const { datos: spots } = useSpots();
  const [respuestas, setRespuestas] = useLocal<Respuestas>('revision', {});
  const pendientes = useMemo(() => (spots ?? []).filter((s) => !s.verificado), [spots]);
  const [indice, setIndice] = useState<number | null>(null);
  const [nota, setNota] = useState('');
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  // Empieza por el primero sin responder.
  useEffect(() => {
    if (indice !== null || !pendientes.length) return;
    const i = pendientes.findIndex((s) => !respuestas[s.id]);
    setIndice(i < 0 ? 0 : i);
  }, [pendientes, respuestas, indice]);

  const spot = indice !== null ? pendientes[indice] : undefined;
  useEffect(() => {
    setCorrigiendo(respuestas[spot?.id ?? '']?.estado === 'corregir');
    setNota(respuestas[spot?.id ?? '']?.nota ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spot?.id]);

  const hechos = Object.keys(respuestas).filter((id) => pendientes.some((s) => s.id === id)).length;
  const ir = (d: number) => {
    if (indice === null) return;
    setIndice(Math.min(pendientes.length - 1, Math.max(0, indice + d)));
  };
  const responder = (estado: Estado) => {
    if (!spot) return;
    vibrar();
    setRespuestas({ ...respuestas, [spot.id]: estado === 'corregir' ? { estado, nota: nota.trim() } : { estado } });
    if (estado !== 'corregir') ir(1);
  };

  const enviar = async () => {
    const lineas = pendientes
      .filter((s) => respuestas[s.id] && respuestas[s.id]!.estado !== 'desconocido')
      .map((s) => {
        const r = respuestas[s.id]!;
        return r.estado === 'correcto' ? `✓ ${s.id} (${s.nombre}): correcto` : `✎ ${s.id} (${s.nombre}): ${r.nota || 'revisar'}`;
      });
    if (!lineas.length) {
      setAviso('Aún no hay spots marcados como correctos o para corregir.');
      return;
    }
    const texto = `Revisión de spots de Glassoff (${lineas.length}):\n${lineas.join('\n')}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Revisión de spots', text: texto });
      else {
        await navigator.clipboard.writeText(texto);
        setAviso('Revisión copiada. Pégala en el chat para aplicarla.');
      }
    } catch {
      try {
        await navigator.clipboard.writeText(texto);
        setAviso('Revisión copiada. Pégala en el chat para aplicarla.');
      } catch {
        setAviso('No se pudo copiar la revisión.');
      }
    }
  };

  if (!spots) return <div className="mx-auto max-w-xl px-4 py-5"><div className="h-[50dvh] animate-pulse rounded-3xl bg-superficie-2" /></div>;

  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 pb-6 pt-3">
      <div>
        <a href="#/ajustes" className="pulsable -ml-1 mb-1 inline-flex items-center gap-1 text-[14px] font-medium text-tenue">
          <Icono nombre="volver" className="h-4 w-4" /> Ajustes
        </a>
        <h1 className="text-[30px] font-bold tracking-[-0.03em]">Revisar spots</h1>
        <p className="text-[13.5px] text-tinta-2">
          {pendientes.length} sin verificar · {hechos} revisados. Marca solo los que conozcas; el resto puede quedarse sin verificar.
        </p>
      </div>

      {!spot ? (
        <p className="vidrio-plano rounded-3xl p-5 text-[14px] text-tinta-2">Todos los spots están verificados.</p>
      ) : (
        <>
          <div className="relative h-[46dvh] min-h-[300px] overflow-hidden rounded-3xl bg-[#14181b]">
            <MapaRevision spot={spot} />
            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap gap-1.5">
              {[
                { c: COLOR.mira, t: 'Mira hacia' },
                { c: COLOR.swell, t: 'Swell' },
                { c: COLOR.terral, t: 'Terral' },
                { c: COLOR.consulta, t: 'Consulta' },
              ].map((l) => (
                <span key={l.t} className="vidrio-foto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold">
                  <span className="h-2 w-2 rounded-full" style={{ background: l.c }} />
                  {l.t}
                </span>
              ))}
            </div>
            <span className="vidrio-foto pointer-events-none absolute right-3 top-3 rounded-full px-2.5 py-1 text-[12px] font-semibold tabular-nums">
              {indice! + 1} / {pendientes.length}
            </span>
          </div>

          <div className="vidrio-plano rounded-3xl p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="truncate text-[20px] font-bold tracking-[-0.02em]">{spot.nombre}</h2>
              {respuestas[spot.id] && (
                <span className="shrink-0 text-[12px] font-semibold text-tenue">
                  {respuestas[spot.id]!.estado === 'correcto' ? 'Correcto' : respuestas[spot.id]!.estado === 'corregir' ? 'Para corregir' : 'No lo conozco'}
                </span>
              )}
            </div>
            <p className="truncate text-[13px] text-tenue">
              {spot.localidad} · {NOMBRE_REGION[spot.region]}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[13.5px]">
              <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-tenue">Mira hacia</dt><dd>{cardinal(spot.orientacion)} ({spot.orientacion}°)</dd></div>
              <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-tenue">Swell</dt><dd>del {cardinal(spot.ventanaSwell.desde)} al {cardinal(spot.ventanaSwell.hasta)}</dd></div>
              <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-tenue">Terral</dt><dd>del {cardinal(spot.vientoOffshore)}</dd></div>
              <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-tenue">Marea</dt><dd>{spot.marea ? MAREA[spot.marea.preferencia] : 'no influye'}</dd></div>
              <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-tenue">Fondo</dt><dd>{spot.fondo}</dd></div>
              <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-tenue">Nivel</dt><dd>{spot.nivel.join(', ')}</dd></div>
            </dl>
            {spot.notas && <p className="mt-3 text-[13px] text-tinta-2">{spot.notas}</p>}

            {corrigiendo && (
              <textarea
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                rows={3}
                placeholder="Qué hay que corregir (p. ej. el pico está 300 m más al norte; el terral es del S)"
                className="mt-3 w-full resize-none rounded-2xl bg-[color:var(--vidrio-lente)] p-3 text-[16px] outline-none"
              />
            )}

            <div className="mt-3 grid grid-cols-3 gap-2">
              <button onClick={() => responder('correcto')} className="pulsable inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-tinta text-[14px] font-semibold text-fondo">
                <Icono nombre="hecho" className="h-4 w-4" /> Correcto
              </button>
              <button
                onClick={() => (corrigiendo ? responder('corregir') : setCorrigiendo(true))}
                className="vidrio-lente pulsable h-11 rounded-full text-[14px] font-semibold"
              >
                {corrigiendo ? 'Guardar' : 'Corregir'}
              </button>
              <button onClick={() => responder('desconocido')} className="vidrio-lente pulsable h-11 rounded-full text-[13px] font-medium text-tinta-2">
                No lo conozco
              </button>
            </div>
            <div className="mt-2 flex justify-between">
              <button onClick={() => ir(-1)} disabled={indice === 0} className="pulsable inline-flex h-9 items-center gap-1 px-1 text-[13px] font-medium text-tenue disabled:opacity-40">
                <Icono nombre="volver" className="h-4 w-4" /> Anterior
              </button>
              <button onClick={() => ir(1)} disabled={indice === pendientes.length - 1} className="pulsable inline-flex h-9 items-center gap-1 px-1 text-[13px] font-medium text-tenue disabled:opacity-40">
                Siguiente <Icono nombre="derecha" className="h-4 w-4" />
              </button>
            </div>
          </div>

          <button onClick={enviar} className="vidrio pulsable h-12 w-full rounded-full text-[15px] font-semibold">
            Enviar revisión ({Object.values(respuestas).filter((r) => r.estado !== 'desconocido').length})
          </button>
          {aviso && <p className="text-center text-[13px] text-tinta-2">{aviso}</p>}
        </>
      )}
    </div>
  );
}
