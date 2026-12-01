/**
 * Marea a partir de `sea_level_height_msl` (Météo-France SMOC vía Open-Meteo).
 *
 * Limitaciones conocidas (documentadas por Open-Meteo):
 * - Resolución ~8 km: precisión limitada en costa; mejor en costa abierta que en rías y bahías.
 * - Referencia: nivel medio del mar, no bajamar. Por eso usamos la marea RELATIVA
 *   (posición entre la bajamar y la pleamar cercanas) y no la altura absoluta.
 * - Incluye el efecto de la presión atmosférica, además de la marea astronómica.
 */

/** Rango mínimo (m) en ±12 h para considerar que hay marea significativa (el Mediterráneo apenas tiene). */
export const RANGO_MAREA_MINIMO = 0.3;
const VENTANA_H = 12;

export interface EstadoMarea {
  nivel: number;
  /** 0 = bajamar, 1 = pleamar (respecto a los extremos de ±12 h). */
  relativa: number;
  tendencia: 'subiendo' | 'bajando' | 'estoa';
  rango: number;
}

export interface ExtremoMarea {
  tipo: 'pleamar' | 'bajamar';
  /** ISO UTC (interpolado a minutos). */
  tiempo: string;
  nivel: number;
}

/** Estado de la marea en el índice `i` de una serie horaria. null si no hay dato o la marea no es significativa. */
export function estadoMarea(niveles: (number | null)[], i: number): EstadoMarea | null {
  const h = niveles[i];
  if (h === null || h === undefined) return null;
  let min = Infinity;
  let max = -Infinity;
  for (let k = Math.max(0, i - VENTANA_H); k <= Math.min(niveles.length - 1, i + VENTANA_H); k++) {
    const v = niveles[k];
    if (v === null || v === undefined) continue;
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  const rango = max - min;
  if (!(rango >= RANGO_MAREA_MINIMO)) return null;
  const sig = niveles[i + 1];
  const ant = niveles[i - 1];
  const pendiente = sig != null ? sig - h : ant != null ? h - ant : 0;
  const tendencia = Math.abs(pendiente) < 0.03 ? 'estoa' : pendiente > 0 ? 'subiendo' : 'bajando';
  return { nivel: h, relativa: (h - min) / rango, tendencia, rango };
}

/** Pleamares y bajamares de una serie horaria, con interpolación parabólica de hora y nivel. */
export function extremosMarea(tiempos: string[], niveles: (number | null)[]): ExtremoMarea[] {
  const out: ExtremoMarea[] = [];
  for (let i = 1; i < niveles.length - 1; i++) {
    const a = niveles[i - 1];
    const b = niveles[i];
    const c = niveles[i + 1];
    if (a == null || b == null || c == null) continue;
    const esMax = b >= a && b > c;
    const esMin = b <= a && b < c;
    if (!esMax && !esMin) continue;
    // Vértice de la parábola por los tres puntos (desplazamiento en horas respecto a i).
    const den = a - 2 * b + c;
    const dx = den === 0 ? 0 : (0.5 * (a - c)) / den;
    const nivel = b - 0.25 * (a - c) * dx;
    const t = new Date(Date.parse(tiempos[i]!) + dx * 3600_000);
    out.push({ tipo: esMax ? 'pleamar' : 'bajamar', tiempo: t.toISOString().slice(0, 16) + 'Z', nivel });
  }
  // Descarta extremos espurios (oscilaciones < 10 cm por ruido o por la presión).
  return out.filter((e, k) => {
    const vecino = out[k + 1] ?? out[k - 1];
    return !vecino || Math.abs(vecino.nivel - e.nivel) >= 0.1;
  });
}
