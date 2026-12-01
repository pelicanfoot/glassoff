/**
 * Verificación: cuánto acierta cada modelo frente a lo medido por las boyas.
 *
 * Se compara lo mismo con lo mismo, en la posición de cada boya y en mar abierto:
 *   · altura      — altura significativa del modelo frente a Hm0 de la boya (m)
 *   · periodo     — periodo medio del modelo frente a Tm02 de la boya (s)
 *   · direccion   — dirección media del oleaje (°, error circular; solo con Hm0 ≥ 0,5 m)
 *   · viento      — viento a 10 m frente al medido a ~3 m corregido a 10 m (km/h)
 *   · direccionViento — (°, error circular; solo con viento ≥ 10 km/h)
 *
 * El viento de la boya se mide a unos 3 m sobre el mar; los modelos dan 10 m. Se corrige con
 * el perfil logarítmico neutro sobre el mar (rugosidad z0 ≈ 0,0002 m):
 *   u10 = u3 · ln(10/z0) / ln(3/z0) ≈ u3 · 1,12
 *
 * "Consenso" es la combinación que usa la app: media de MFWAM, GFS-Wave y GWAM para el
 * oleaje y media ponderada de los modelos de viento disponibles.
 */
import { mediaDirecciones, normalizar } from './angulos.ts';
import { MODELOS_OLEAJE, MODELOS_VIENTO } from './openmeteo/modelos.ts';
import type { Region } from './spots.ts';

export interface ParVerificacion {
  boyaId: string;
  modelo: string;
  diaPrevio: number;
  valido: string;
  hs: number | null;
  tm: number | null;
  dir: number | null;
  vientoV: number | null;
  vientoD: number | null;
  obsHs: number | null;
  obsTm: number | null;
  obsDir: number | null;
  obsVientoV: number | null;
  obsVientoD: number | null;
}

export type VariableVerificacion = 'altura' | 'periodo' | 'direccion' | 'viento' | 'direccionViento';

export interface Comparacion {
  variable: VariableVerificacion;
  modelo: string;
  diaPrevio: number;
  region: Region;
  boyaId: string;
  previsto: number;
  observado: number;
}

export const FACTOR_VIENTO_3M_A_10M = 1.12;
export const ALTURA_MIN_DIRECCION = 0.5;
export const VIENTO_MIN_DIRECCION = 10;
/** Con menos pares que esto, la cifra no se considera fiable. */
export const MIN_PARES = 30;
export const CONSENSO = 'consenso';

const esDireccion = (v: VariableVerificacion) => v === 'direccion' || v === 'direccionViento';

/** Error con signo; para direcciones, el error circular en [−180, 180]. */
export function errorCon(v: VariableVerificacion, previsto: number, observado: number): number {
  if (!esDireccion(v)) return previsto - observado;
  const d = normalizar(previsto - observado);
  return d > 180 ? d - 360 : d;
}

const MODELOS_CONSENSO_OLEAJE = new Set(MODELOS_OLEAJE.filter((m) => m.separaSwell).map((m) => m.id));
const PESO_VIENTO = new Map(MODELOS_VIENTO.map((m) => [m.id, m.peso]));

/** Convierte los pares en comparaciones por variable (y añade el consenso). */
export function comparaciones(pares: ParVerificacion[], regionDe: (boyaId: string) => Region | undefined): Comparacion[] {
  const out: Comparacion[] = [];
  const grupos = new Map<string, ParVerificacion[]>();

  for (const p of pares) {
    const region = regionDe(p.boyaId);
    if (!region) continue;
    const base = { modelo: p.modelo, diaPrevio: p.diaPrevio, region, boyaId: p.boyaId };
    if (p.hs !== null && p.obsHs !== null) out.push({ ...base, variable: 'altura', previsto: p.hs, observado: p.obsHs });
    if (p.tm !== null && p.obsTm !== null) out.push({ ...base, variable: 'periodo', previsto: p.tm, observado: p.obsTm });
    if (p.dir !== null && p.obsDir !== null && (p.obsHs ?? 0) >= ALTURA_MIN_DIRECCION)
      out.push({ ...base, variable: 'direccion', previsto: p.dir, observado: p.obsDir });
    const v10 = p.obsVientoV === null ? null : p.obsVientoV * FACTOR_VIENTO_3M_A_10M;
    if (p.vientoV !== null && v10 !== null) out.push({ ...base, variable: 'viento', previsto: p.vientoV, observado: v10 });
    if (p.vientoD !== null && p.obsVientoD !== null && (v10 ?? 0) >= VIENTO_MIN_DIRECCION)
      out.push({ ...base, variable: 'direccionViento', previsto: p.vientoD, observado: p.obsVientoD });

    // Un par por modelo en cada grupo (la clave de la tabla ya lo garantiza; esto lo blinda).
    const k = `${p.boyaId}|${p.diaPrevio}|${p.valido}`;
    const g = grupos.get(k) ?? [];
    if (!g.some((x) => x.modelo === p.modelo)) g.push(p);
    grupos.set(k, g);
  }

  // Consenso por boya, horizonte e instante.
  for (const ps of grupos.values()) {
    const p0 = ps[0]!;
    const region = regionDe(p0.boyaId)!;
    const base = { modelo: CONSENSO, diaPrevio: p0.diaPrevio, region, boyaId: p0.boyaId };
    const ol = ps.filter((p) => MODELOS_CONSENSO_OLEAJE.has(p.modelo));
    const media = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    const hs = ol.map((p) => p.hs).filter((x): x is number => x !== null);
    if (hs.length >= 2 && p0.obsHs !== null) out.push({ ...base, variable: 'altura', previsto: media(hs), observado: p0.obsHs });
    const tm = ol.map((p) => p.tm).filter((x): x is number => x !== null);
    if (tm.length >= 2 && p0.obsTm !== null) out.push({ ...base, variable: 'periodo', previsto: media(tm), observado: p0.obsTm });
    const dirs = ol.filter((p) => p.dir !== null && p.hs !== null);
    if (dirs.length >= 2 && p0.obsDir !== null && (p0.obsHs ?? 0) >= ALTURA_MIN_DIRECCION) {
      const m = mediaDirecciones(dirs.map((p) => p.dir!), dirs.map((p) => p.hs! ** 2));
      if (m) out.push({ ...base, variable: 'direccion', previsto: m.media, observado: p0.obsDir });
    }
    const vi = ps.filter((p) => PESO_VIENTO.has(p.modelo) && p.vientoV !== null && p.vientoD !== null);
    const v10 = p0.obsVientoV === null ? null : p0.obsVientoV * FACTOR_VIENTO_3M_A_10M;
    if (vi.length >= 2 && v10 !== null) {
      const w = vi.map((p) => PESO_VIENTO.get(p.modelo)!);
      const vel = vi.reduce((s, p, i) => s + p.vientoV! * w[i]!, 0) / w.reduce((s, x) => s + x, 0);
      out.push({ ...base, variable: 'viento', previsto: vel, observado: v10 });
      const m = mediaDirecciones(vi.map((p) => p.vientoD!), vi.map((p, i) => w[i]! * Math.max(p.vientoV!, 0.1)));
      if (m && p0.obsVientoD !== null && v10 >= VIENTO_MIN_DIRECCION) out.push({ ...base, variable: 'direccionViento', previsto: m.media, observado: p0.obsVientoD });
    }
  }
  return out;
}

export interface Metrica {
  variable: VariableVerificacion;
  modelo: string;
  diaPrevio: number;
  region: Region | 'todas';
  n: number;
  /** Media de (previsto − observado). Positivo = el modelo se pasa. */
  sesgo: number;
  /** Error medio absoluto. */
  mae: number;
  rmse: number;
  /** Correlación de Pearson (null en direcciones o con poca variación). */
  r: number | null;
  mediaObservada: number;
  /** Sesgo relativo a la media observada (null en direcciones). */
  sesgoRelativo: number | null;
  suficiente: boolean;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

function metrica(clave: Omit<Metrica, 'n' | 'sesgo' | 'mae' | 'rmse' | 'r' | 'mediaObservada' | 'sesgoRelativo' | 'suficiente'>, cs: Comparacion[]): Metrica {
  const n = cs.length;
  const errores = cs.map((c) => errorCon(c.variable, c.previsto, c.observado));
  const sesgo = errores.reduce((s, e) => s + e, 0) / n;
  const mae = errores.reduce((s, e) => s + Math.abs(e), 0) / n;
  const rmse = Math.sqrt(errores.reduce((s, e) => s + e * e, 0) / n);
  const dir = esDireccion(clave.variable);
  const obs = cs.map((c) => c.observado);
  const prev = cs.map((c) => c.previsto);
  const mo = dir ? mediaDirecciones(obs)?.media ?? 0 : obs.reduce((s, x) => s + x, 0) / n;
  let r: number | null = null;
  if (!dir && n >= 3) {
    const mp = prev.reduce((s, x) => s + x, 0) / n;
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = 0; i < n; i++) {
      sxy += (prev[i]! - mp) * (obs[i]! - mo);
      sxx += (prev[i]! - mp) ** 2;
      syy += (obs[i]! - mo) ** 2;
    }
    r = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
  }
  return {
    ...clave,
    n,
    sesgo: r3(sesgo),
    mae: r3(mae),
    rmse: r3(rmse),
    r: r === null ? null : r3(r),
    mediaObservada: r3(mo),
    sesgoRelativo: dir || mo === 0 ? null : r3(sesgo / mo),
    suficiente: n >= MIN_PARES,
  };
}

/** Métricas por variable, modelo, horizonte y región (y "todas" las regiones). */
export function calcularMetricas(cs: Comparacion[]): Metrica[] {
  const grupos = new Map<string, Comparacion[]>();
  for (const c of cs) {
    for (const region of [c.region, 'todas'] as const) {
      const k = `${c.variable}|${c.modelo}|${c.diaPrevio}|${region}`;
      const g = grupos.get(k) ?? [];
      g.push(c);
      grupos.set(k, g);
    }
  }
  return [...grupos.entries()].map(([k, g]) => {
    const [variable, modelo, dia, region] = k.split('|') as [VariableVerificacion, string, string, Region | 'todas'];
    return metrica({ variable, modelo, diaPrevio: Number(dia), region }, g);
  });
}

export interface Conclusion {
  region: Region | 'todas';
  texto: string;
}

/**
 * Frases claras a partir de las métricas: qué modelo acierta más la altura a 1 día en cada
 * región y qué sesgos notables hay (|sesgo| ≥ 10 % con datos suficientes).
 */
export function conclusiones(ms: Metrica[], nombre: (modelo: string) => string): Conclusion[] {
  const out: Conclusion[] = [];
  const inicio = (id: string) => {
    const n = nombre(id);
    return n.charAt(0).toUpperCase() + n.slice(1);
  };
  const regiones = [...new Set(ms.map((m) => m.region))];
  for (const region of regiones) {
    const altura1 = ms.filter((m) => m.region === region && m.variable === 'altura' && m.diaPrevio === 1 && m.suficiente);
    if (altura1.length >= 2) {
      const mejor = [...altura1].sort((a, b) => a.mae - b.mae)[0]!;
      out.push({
        region,
        texto: `${inicio(mejor.modelo)} es el que mejor acierta la altura a 1 día (error medio ±${mejor.mae.toFixed(2).replace('.', ',')} m).`,
      });
    }
    for (const m of altura1) {
      if (m.sesgoRelativo !== null && Math.abs(m.sesgoRelativo) >= 0.1) {
        out.push({
          region,
          texto: `${inicio(m.modelo)} ${m.sesgoRelativo > 0 ? 'sobrestima' : 'subestima'} la altura un ${Math.round(Math.abs(m.sesgoRelativo) * 100)}\u00a0%.`, // espacio fijo: «11 %» no se parte
        });
      }
    }
    const viento1 = ms.filter((m) => m.region === region && m.variable === 'viento' && m.diaPrevio === 1 && m.suficiente);
    if (viento1.length >= 2) {
      const mejor = [...viento1].sort((a, b) => a.mae - b.mae)[0]!;
      out.push({ region, texto: `En viento, el que más acierta a 1 día es ${nombre(mejor.modelo)} (±${Math.round(mejor.mae)} km/h).` });
    }
  }
  return out;
}

