/**
 * Parseo de respuestas de Open-Meteo (Marine y Forecast).
 *
 * Particularidades comprobadas con respuestas reales:
 * - Con UNA coordenada la respuesta es un objeto; con varias, una lista (mismo orden que la petición).
 * - Con UN modelo, las variables no llevan sufijo (`wave_height`); con varios, llevan `_<modelo>`
 *   (`wind_speed_10m_icon_eu`).
 * - Con `timezone=GMT` las horas vienen como "2026-12-01T00:00" (UTC, sin "Z").
 * - Si un modelo no cubre el punto, la variable falta o viene toda a null.
 * - `latitude`/`longitude` de la respuesta son la celda del modelo realmente usada
 *   (puede estar a kilómetros del punto pedido).
 */
import { z } from 'zod';
import { RANGOS_VALIDOS } from './modelos.ts';

const esquemaUbicacion = z.object({
  latitude: z.number(),
  longitude: z.number(),
  utc_offset_seconds: z.number().optional(),
  hourly: z.object({ time: z.array(z.string()) }).catchall(z.array(z.number().nullable())),
});

const esquemaError = z.object({ error: z.literal(true), reason: z.string() });

export interface Serie {
  modelo: string;
  /** Celda del modelo devuelta por la API. */
  celda: { lat: number; lon: number };
  /** Horas en UTC, ISO 8601 con "Z". */
  tiempos: string[];
  /** variable → valores (null = sin dato o descartado). */
  valores: Record<string, (number | null)[]>;
}

export interface Anomalia {
  ubicacion: number;
  modelo: string;
  variable: string;
  tipo: 'fuera-de-rango' | 'sin-datos' | 'falta-variable';
  detalle: string;
}

export interface ResultadoParseo {
  /** Por ubicación (mismo orden que la petición): modelo → serie. Solo modelos con algún dato. */
  ubicaciones: Map<string, Serie>[];
  anomalias: Anomalia[];
}

export class ErrorOpenMeteo extends Error {}

/** Normaliza "2026-12-01T00:00" (UTC) a "2026-12-01T00:00Z". */
export function horaUtc(t: string): string {
  return /Z$|[+-]\d\d:\d\d$/.test(t) ? new Date(t).toISOString().slice(0, 16) + 'Z' : `${t}Z`;
}

export function parsearRespuesta(json: unknown, modelos: readonly string[], variables: readonly string[]): ResultadoParseo {
  const err = esquemaError.safeParse(json);
  if (err.success) throw new ErrorOpenMeteo(`Open-Meteo devolvió un error: ${err.data.reason}`);

  const lista = Array.isArray(json) ? json : [json];
  const anomalias: Anomalia[] = [];
  const ubicaciones = lista.map((bruto, i) => {
    const r = esquemaUbicacion.safeParse(bruto);
    if (!r.success) throw new ErrorOpenMeteo(`Respuesta inesperada en la ubicación ${i}: ${r.error.issues[0]?.message}`);
    const u = r.data;
    if (u.utc_offset_seconds !== undefined && u.utc_offset_seconds !== 0) {
      throw new ErrorOpenMeteo('Se esperaban horas en UTC (timezone=GMT)');
    }
    const tiempos = u.hourly.time.map(horaUtc);
    const porModelo = new Map<string, Serie>();

    for (const modelo of modelos) {
      const valores: Record<string, (number | null)[]> = {};
      let algunDato = false;
      for (const variable of variables) {
        const clave = modelos.length === 1 ? variable : `${variable}_${modelo}`;
        const serie = u.hourly[clave];
        if (!serie) {
          anomalias.push({ ubicacion: i, modelo, variable, tipo: 'falta-variable', detalle: `no viene ${clave}` });
          continue;
        }
        const [min, max] = RANGOS_VALIDOS[variable.replace(/_previous_day\d+$/, '')] ?? [-Infinity, Infinity];
        valores[variable] = serie.map((v, k) => {
          if (v === null) return null;
          if (v < min || v > max) {
            anomalias.push({ ubicacion: i, modelo, variable, tipo: 'fuera-de-rango', detalle: `${v} en ${tiempos[k]}` });
            return null;
          }
          algunDato = true;
          return v;
        });
      }
      if (!algunDato) {
        anomalias.push({ ubicacion: i, modelo, variable: '*', tipo: 'sin-datos', detalle: 'todas las variables a null o ausentes' });
        continue;
      }
      porModelo.set(modelo, { modelo, celda: { lat: u.latitude, lon: u.longitude }, tiempos, valores });
    }
    return porModelo;
  });
  return { ubicaciones, anomalias };
}

/** Valor de una variable en un índice horario (null si no existe). */
export function valor(serie: Serie | undefined, variable: string, i: number): number | null {
  return serie?.valores[variable]?.[i] ?? null;
}
