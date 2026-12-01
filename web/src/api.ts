/** Acceso a la API de Glassoff desde la web. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PrevisionSpotWeb, ResumenSpotWeb } from '@core/web.ts';
import type { PerfilUsuario } from './estado.ts';

export interface RespuestaResumen {
  generado: string;
  emitida: string;
  perfil: PerfilUsuario;
  resumen: ResumenSpotWeb[];
}
export type RespuestaPrevision = PrevisionSpotWeb & { generado: string; perfil: PerfilUsuario };

export interface ObservacionBoya {
  tiempo: string;
  alturaSignificativa: number | null;
  periodoPico: number | null;
  direccionMedia: number | null;
  vientoVelocidad: number | null;
  vientoDireccion: number | null;
  fuente: string;
}

export class ErrorApi extends Error {}

async function pedir<T>(ruta: string, senal?: AbortSignal): Promise<T> {
  let r: Response;
  try {
    r = await fetch(ruta, { signal: senal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ErrorApi('No hay conexión con el servidor de Glassoff. ¿Está arrancado (npm run dev)?');
  }
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi((cuerpo as { error?: string }).error ?? `Error ${r.status}`);
  return cuerpo as T;
}

const qPerfil = (p: PerfilUsuario) => `min=${p.alturaMin}&max=${p.alturaMax}`;

export interface Estado<T> {
  datos: T | null;
  error: string | null;
  cargando: boolean;
  recargar: () => void;
}

/** Hook genérico: pide al montar y cuando cambia la clave; refresca cada `cadaMin` minutos. */
function useDatos<T>(clave: string | null, cadaMin = 10): Estado<T> {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const ultimaClave = useRef<string | null>(null);

  useEffect(() => {
    if (!clave) return;
    const ctrl = new AbortController();
    if (ultimaClave.current !== clave) {
      // Cambió el spot o el perfil: no mostramos datos de otra consulta.
      if (ultimaClave.current?.split('?')[0] !== clave.split('?')[0]) setDatos(null);
      ultimaClave.current = clave;
    }
    setCargando(true);
    pedir<T>(clave, ctrl.signal)
      .then((d) => {
        setDatos(d);
        setError(null);
      })
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setError(e.message);
      })
      .finally(() => !ctrl.signal.aborted && setCargando(false));
    return () => ctrl.abort();
  }, [clave, vuelta]);

  useEffect(() => {
    const t = setInterval(() => setVuelta((v) => v + 1), cadaMin * 60_000);
    return () => clearInterval(t);
  }, [cadaMin]);

  const recargar = useCallback(() => setVuelta((v) => v + 1), []);
  return { datos, error, cargando, recargar };
}

export function useResumen(perfil: PerfilUsuario): Estado<RespuestaResumen> {
  return useDatos<RespuestaResumen>(`/api/resumen?${qPerfil(perfil)}`);
}

export function usePrevision(id: string, perfil: PerfilUsuario): Estado<RespuestaPrevision> {
  return useDatos<RespuestaPrevision>(`/api/spots/${encodeURIComponent(id)}/prevision?${qPerfil(perfil)}`);
}

export function useBoya(id: string | null): Estado<{ observacion: ObservacionBoya | null; motivo?: string }> {
  return useDatos(id ? `/api/boyas/${encodeURIComponent(id)}` : null, 30);
}

// --- Fiabilidad y sesiones (fase 3) ---------------------------------------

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
  return useDatos<RespuestaFiabilidad>('/api/fiabilidad?dias=60', 60);
}

export interface VarianteWeb {
  pesos: Record<string, number>;
  mae: number;
  sesgo: number;
}
export interface RespuestaCalibracion {
  pesos: Array<{ region: string; nAjuste: number; nEvaluacion: number; actual: VarianteWeb; ponderado: VarianteWeb; conEcmwf: VarianteWeb; mejora: number; mejoraConEcmwf: number }>;
  sesiones: { factorRompiente: number | null; faltan: number; texto: string };
  nombres: Record<string, string>;
}

export function useCalibracion(perfil: PerfilUsuario): Estado<RespuestaCalibracion> {
  return useDatos<RespuestaCalibracion>(`/api/calibracion?${qPerfil(perfil)}`, 60);
}
