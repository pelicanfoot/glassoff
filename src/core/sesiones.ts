/**
 * Tus sesiones reales ("cómo estuvo de verdad") frente a lo que preveía Glassoff.
 *
 * Cada sesión se compara con la previsión que estaba publicada ANTES de que empezara
 * (la última descarga anterior), nunca con una posterior: así se mide lo que habrías
 * visto al decidir ir.
 */
import { z } from 'zod';
import type { NombreFactor, TipoViento } from './valoracion/valoracion.ts';

/** Referencia corporal → altura en rompiente representativa (m), para comparar con la prevista. */
export const REFERENCIAS_TAMANO = [
  { id: 'plato', texto: 'Plato', metros: 0.15 },
  { id: 'tobillos-rodillas', texto: 'Tobillos a rodillas', metros: 0.35 },
  { id: 'rodillas-cintura', texto: 'Rodillas a cintura', metros: 0.6 },
  { id: 'cintura-pecho', texto: 'Cintura a pecho', metros: 0.85 },
  { id: 'pecho-hombros', texto: 'Pecho a hombros', metros: 1.1 },
  { id: 'cabeza', texto: 'A la cabeza', metros: 1.4 },
  { id: 'por-encima', texto: 'Por encima de la cabeza', metros: 1.85 },
  { id: 'mas-de-una-cabeza', texto: 'Más de una cabeza por encima', metros: 2.4 },
  { id: 'doble', texto: 'Doble o más', metros: 3.2 },
] as const;

export const VIENTOS_SENTIDOS = ['calma', 'terral', 'cruzado', 'de-mar'] as const;

export const esquemaNuevaSesion = z.object({
  spotId: z.string().min(1),
  /** Inicio en ISO 8601 (UTC). */
  inicio: z.string().datetime({ offset: true }),
  duracionMin: z.number().int().min(15).max(600),
  notaReal: z.number().min(0).max(5),
  tamano: z.enum(REFERENCIAS_TAMANO.map((r) => r.id) as [string, ...string[]]),
  viento: z.enum(VIENTOS_SENTIDOS).nullable(),
  comentario: z.string().max(1000).default(''),
});
export type NuevaSesion = z.infer<typeof esquemaNuevaSesion>;

export interface Sesion extends NuevaSesion {
  id: number;
  creada: string;
}

export interface PrevistoSesion {
  /** Cuándo se emitió la previsión usada. */
  emitida: string;
  /** Media de la nota prevista durante la sesión. */
  nota: number;
  notaMax: number;
  alturaRompiente: number;
  vientoTipo: TipoViento | null;
  limitante: NombreFactor | null;
}

export interface SesionComparada extends Sesion {
  /** null si no había ninguna previsión guardada anterior a la sesión. */
  previsto: PrevistoSesion | null;
}

export const metrosDeTamano = (id: string) => REFERENCIAS_TAMANO.find((r) => r.id === id)?.metros ?? null;

const VIENTO_DE_TIPO: Record<TipoViento, (typeof VIENTOS_SENTIDOS)[number]> = { calma: 'calma', offshore: 'terral', cruzado: 'cruzado', onshore: 'de-mar' };

export interface ResumenSesiones {
  n: number;
  /** Con previsión disponible. */
  comparables: number;
  /** Media de (nota prevista − nota real). Positivo = Glassoff es optimista. */
  sesgoNota: number | null;
  maeNota: number | null;
  /** Mediana de altura real / altura prevista en rompiente (1 = acierta). */
  ratioAltura: number | null;
  /** Porcentaje de sesiones en que el tipo de viento previsto coincidió con el que notaste. */
  aciertoViento: number | null;
  porSpot: Array<{ spotId: string; n: number; sesgoNota: number }>;
}

const mediana = (xs: number[]) => {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
};
const r2 = (x: number) => Math.round(x * 100) / 100;

export function resumirSesiones(ss: SesionComparada[]): ResumenSesiones {
  const cs = ss.filter((s) => s.previsto);
  const errores = cs.map((s) => s.previsto!.nota - s.notaReal);
  const ratios = cs
    .map((s) => ({ real: metrosDeTamano(s.tamano), prev: s.previsto!.alturaRompiente }))
    .filter((x) => x.real !== null && x.prev >= 0.2)
    .map((x) => x.real! / x.prev);
  const conViento = cs.filter((s) => s.viento && s.previsto!.vientoTipo);
  const porSpot = new Map<string, number[]>();
  for (const s of cs) porSpot.set(s.spotId, [...(porSpot.get(s.spotId) ?? []), s.previsto!.nota - s.notaReal]);
  return {
    n: ss.length,
    comparables: cs.length,
    sesgoNota: errores.length ? r2(errores.reduce((a, b) => a + b, 0) / errores.length) : null,
    maeNota: errores.length ? r2(errores.reduce((a, b) => a + Math.abs(b), 0) / errores.length) : null,
    ratioAltura: ratios.length ? r2(mediana(ratios)!) : null,
    aciertoViento: conViento.length
      ? r2(conViento.filter((s) => VIENTO_DE_TIPO[s.previsto!.vientoTipo!] === s.viento).length / conViento.length)
      : null,
    porSpot: [...porSpot.entries()]
      .map(([spotId, es]) => ({ spotId, n: es.length, sesgoNota: r2(es.reduce((a, b) => a + b, 0) / es.length) }))
      .sort((a, b) => b.n - a.n),
  };
}
