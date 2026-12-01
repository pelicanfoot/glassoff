/**
 * Datos de la web. Se leen de ficheros estáticos publicados cada 3 h (datos/…):
 * no hay servidor detrás, así que la app funciona desde cualquier alojamiento estático.
 *
 * · Resumen: precalculado para cada nivel de "Tus olas"; el móvil lo pone al día con su
 *   propio reloj (hora actual, próximas horas, cambio de día).
 * · Página de spot: se descargan las series de los modelos y la previsión se calcula aquí,
 *   con la misma lógica pura de src/core y la hora real.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IdNivel } from '@core/niveles.ts';
import type { Perfil } from '@core/perfil.ts';
import type { Serie } from '@core/openmeteo/parse.ts';
import { construirPrevision, type DatosSpot } from '@core/prevision.ts';
import type { Spot } from '@core/spots.ts';
import { aLocal } from '@core/tiempo.ts';
import { previsionWeb, refrescarResumen, type BoyaRef, type PrevisionSpotWeb, type ResumenSpotWeb } from '@core/web.ts';

const BASE = `${import.meta.env.BASE_URL}datos/`;

export interface RespuestaResumen {
  generado: string;
  emitida: string;
  nivel: IdNivel;
  resumen: ResumenSpotWeb[];
}
export type RespuestaPrevision = PrevisionSpotWeb & { generado: string };

export interface ObservacionBoya {
  tiempo: string;
  alturaSignificativa: number | null;
  periodoPico: number | null;
  direccionMedia: number | null;
  vientoVelocidad: number | null;
  vientoDireccion: number | null;
  fuente: string;
}

interface SeriesSpot {
  spot: Spot;
  emitida: string;
  oleaje: Record<string, Serie>;
  mar: Serie | null;
  viento: Record<string, Serie>;
  boya: (BoyaRef & { distanciaKm: number }) | null;
}

export class ErrorApi extends Error {}

async function pedir<T>(ruta: string, senal?: AbortSignal): Promise<T> {
  let r: Response;
  try {
    r = await fetch(ruta, { signal: senal, cache: 'no-cache' });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ErrorApi('Sin conexión y sin datos guardados. Inténtalo de nuevo cuando tengas cobertura.');
  }
  if (r.status === 404) throw new ErrorApi('No hay datos publicados para esta consulta.');
  if (!r.ok) throw new ErrorApi(`No se pudieron cargar los datos (error ${r.status}).`);
  return (await r.json()) as T;
}

export interface Estado<T> {
  datos: T | null;
  error: string | null;
  cargando: boolean;
  recargar: () => void;
}

/** Pide al montar y cuando cambia la ruta; vuelve a pedir cada `cadaMin` minutos. */
function useFichero<T>(ruta: string | null, cadaMin = 10): Estado<T> {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const ultima = useRef<string | null>(null);

  useEffect(() => {
    if (!ruta) return;
    const ctrl = new AbortController();
    if (ultima.current !== ruta) {
      setDatos(null);
      ultima.current = ruta;
    }
    setCargando(true);
    pedir<T>(ruta, ctrl.signal)
      .then((d) => {
        setDatos(d);
        setError(null);
      })
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setError(e.message);
      })
      .finally(() => !ctrl.signal.aborted && setCargando(false));
    return () => ctrl.abort();
  }, [ruta, vuelta]);

  useEffect(() => {
    const t = setInterval(() => setVuelta((v) => v + 1), cadaMin * 60_000);
    const alVolver = () => document.visibilityState === 'visible' && setVuelta((v) => v + 1);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [cadaMin]);

  const recargar = useCallback(() => setVuelta((v) => v + 1), []);
  return { datos, error, cargando, recargar };
}

/** Reloj de la app: se mueve cada minuto (y al volver a la app). */
export function useAhora(): number {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setT(Date.now()), 60_000);
    const alVolver = () => document.visibilityState === 'visible' && setT(Date.now());
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(i);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, []);
  return t;
}

export function useResumen(nivel: IdNivel): Estado<RespuestaResumen> {
  const f = useFichero<RespuestaResumen>(`${BASE}resumen/${nivel}.json`);
  const ahora = useAhora();
  const datos = useMemo(() => {
    if (!f.datos) return null;
    const t = new Date(ahora);
    return {
      ...f.datos,
      generado: t.toISOString(),
      resumen: f.datos.resumen.map((s) => refrescarResumen(s, t, aLocal(t, s.zonaHoraria).fecha)),
    };
  }, [f.datos, ahora]);
  return { ...f, datos };
}

export function usePrevision(id: string, perfil: Perfil): Estado<RespuestaPrevision> {
  const f = useFichero<SeriesSpot>(`${BASE}series/${encodeURIComponent(id)}.json`);
  const ahora = useAhora();
  const datos = useMemo(() => {
    if (!f.datos) return null;
    const s = f.datos;
    const t = new Date(ahora);
    const datosSpot: DatosSpot = { oleaje: new Map(Object.entries(s.oleaje)), mar: s.mar, viento: new Map(Object.entries(s.viento)) };
    const p = construirPrevision(s.spot, datosSpot, perfil, t);
    return { generado: t.toISOString(), ...previsionWeb(s.spot, p, s.emitida, t, s.boya ? [s.boya] : []) };
  }, [f.datos, ahora, perfil]);
  return { ...f, datos };
}

export function useBoya(id: string | null): Estado<{ observacion: ObservacionBoya | null }> {
  const f = useFichero<{ observaciones: Record<string, ObservacionBoya | null> }>(id ? `${BASE}boyas.json` : null, 30);
  return { ...f, datos: f.datos && id ? { observacion: f.datos.observaciones[id] ?? null } : null };
}

// --- Fiabilidad -------------------------------------------------------------

export interface MetricaWeb {
  variable: 'altura' | 'periodo' | 'direccion' | 'viento' | 'direccionViento';
  modelo: string;
  diaPrevio: number;
  region: string;
  n: number;
  sesgo: number;
  mae: number;
  rmse: number;
  r: number | null;
  mediaObservada: number;
  sesgoRelativo: number | null;
  suficiente: boolean;
}

export interface RespuestaFiabilidad {
  generado: string;
  dias: number;
  desde: string | null;
  hasta: string | null;
  boyas: number;
  comparaciones: number;
  observaciones: number;
  metricas: MetricaWeb[];
  conclusiones: Array<{ region: string; texto: string }>;
}

export function useFiabilidad(): Estado<RespuestaFiabilidad> {
  return useFichero<RespuestaFiabilidad>(`${BASE}fiabilidad.json`, 60);
}

export interface VarianteWeb {
  pesos: Record<string, number>;
  mae: number;
  sesgo: number;
}
export interface RespuestaCalibracion {
  pesos: Array<{ region: string; nAjuste: number; nEvaluacion: number; actual: VarianteWeb; ponderado: VarianteWeb; conEcmwf: VarianteWeb; mejora: number; mejoraConEcmwf: number }>;
  nombres: Record<string, string>;
}

export function useCalibracion(): Estado<RespuestaCalibracion> {
  return useFichero<RespuestaCalibracion>(`${BASE}calibracion.json`, 60);
}
