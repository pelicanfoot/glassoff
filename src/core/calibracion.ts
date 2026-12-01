/**
 * Propuestas de calibración a partir de la verificación y de tus sesiones.
 *
 * NUNCA se aplican solas: se calculan, se muestran con su "antes y después" y decides tú.
 *
 * Pesos de los modelos de oleaje por región
 * -----------------------------------------
 * · Se ajustan con la parte ANTIGUA de los datos (2/3 primeros días) y se evalúan con la
 *   parte RECIENTE (1/3 final), que el ajuste no ha visto: así el "después" es honesto.
 * · Peso de cada modelo ∝ 1 / error cuadrático medio de la altura (horizontes 1–3 días).
 * · Se comparan tres variantes del consenso de altura:
 *     actual      — media de MFWAM, GFS-Wave y GWAM (lo que usa hoy la nota)
 *     ponderado   — esos tres con los pesos propuestos
 *     con ECMWF   — los cuatro ponderados; ECMWF WAM no separa el swell, así que se usaría
 *                   para corregir la escala de la altura (cambio de diseño: requiere tu OK)
 */
import { MODELOS_OLEAJE } from './openmeteo/modelos.ts';
import type { ResumenSesiones } from './sesiones.ts';
import type { Region } from './spots.ts';
import type { ParVerificacion } from './verificacion.ts';

const PARTICIONADOS = MODELOS_OLEAJE.filter((m) => m.separaSwell).map((m) => m.id);
const TODOS = MODELOS_OLEAJE.map((m) => m.id);
const HORIZONTES = new Set([1, 2, 3]);
const MIN_INSTANTES = 50;
const MIN_SESIONES = 10;

export interface VarianteConsenso {
  pesos: Record<string, number>;
  /** Error medio absoluto de la altura en la parte de evaluación (m). */
  mae: number;
  sesgo: number;
}

export interface PropuestaRegion {
  region: Region | 'todas';
  /** Instantes (boya × hora × horizonte) en ajuste / evaluación. */
  nAjuste: number;
  nEvaluacion: number;
  actual: VarianteConsenso;
  ponderado: VarianteConsenso;
  conEcmwf: VarianteConsenso;
  /** Mejora relativa del error al pasar de "actual" a "ponderado" (0,1 = 10 % menos error). */
  mejora: number;
  mejoraConEcmwf: number;
}

interface Instante {
  t: string;
  region: Region;
  obs: number;
  hs: Record<string, number>;
}

function instantes(pares: ParVerificacion[], regionDe: (id: string) => Region | undefined): Instante[] {
  const m = new Map<string, Instante>();
  for (const p of pares) {
    if (!HORIZONTES.has(p.diaPrevio) || p.hs === null || p.obsHs === null || !TODOS.includes(p.modelo)) continue;
    const region = regionDe(p.boyaId);
    if (!region) continue;
    const k = `${p.boyaId}|${p.diaPrevio}|${p.valido}`;
    const i = m.get(k) ?? { t: p.valido, region, obs: p.obsHs, hs: {} };
    i.hs[p.modelo] = p.hs;
    m.set(k, i);
  }
  // Solo instantes con todos los modelos: compara variantes sobre exactamente los mismos casos.
  return [...m.values()].filter((i) => TODOS.every((id) => i.hs[id] !== undefined));
}

function pesosInversoMse(is: Instante[], modelos: string[]): Record<string, number> {
  const inv = modelos.map((id) => {
    const mse = is.reduce((s, i) => s + (i.hs[id]! - i.obs) ** 2, 0) / is.length;
    return 1 / Math.max(mse, 1e-6);
  });
  const total = inv.reduce((a, b) => a + b, 0);
  return Object.fromEntries(modelos.map((id, k) => [id, Math.round((inv[k]! / total) * 100) / 100]));
}

function evaluar(is: Instante[], pesos: Record<string, number>): VarianteConsenso {
  const ids = Object.keys(pesos);
  const w = ids.reduce((s, id) => s + pesos[id]!, 0);
  const errores = is.map((i) => ids.reduce((s, id) => s + pesos[id]! * i.hs[id]!, 0) / w - i.obs);
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  return {
    pesos,
    mae: r3(errores.reduce((s, e) => s + Math.abs(e), 0) / errores.length),
    sesgo: r3(errores.reduce((s, e) => s + e, 0) / errores.length),
  };
}

export function proponerPesos(pares: ParVerificacion[], regionDe: (id: string) => Region | undefined): PropuestaRegion[] {
  const todos = instantes(pares, regionDe);
  if (todos.length === 0) return [];
  const tiempos = [...new Set(todos.map((i) => i.t))].sort();
  const corte = tiempos[Math.floor(tiempos.length * (2 / 3))]!;
  const out: PropuestaRegion[] = [];
  const regiones = ['todas', ...new Set(todos.map((i) => i.region))] as Array<Region | 'todas'>;
  for (const region of regiones) {
    const is = region === 'todas' ? todos : todos.filter((i) => i.region === region);
    const ajuste = is.filter((i) => i.t < corte);
    const evaluacion = is.filter((i) => i.t >= corte);
    if (ajuste.length < MIN_INSTANTES || evaluacion.length < MIN_INSTANTES) continue;
    const iguales = Object.fromEntries(PARTICIONADOS.map((id) => [id, Math.round(100 / PARTICIONADOS.length) / 100]));
    const actual = evaluar(evaluacion, iguales);
    const ponderado = evaluar(evaluacion, pesosInversoMse(ajuste, PARTICIONADOS));
    const conEcmwf = evaluar(evaluacion, pesosInversoMse(ajuste, TODOS));
    out.push({
      region,
      nAjuste: ajuste.length,
      nEvaluacion: evaluacion.length,
      actual,
      ponderado,
      conEcmwf,
      mejora: Math.round((1 - ponderado.mae / actual.mae) * 100) / 100,
      mejoraConEcmwf: Math.round((1 - conEcmwf.mae / actual.mae) * 100) / 100,
    });
  }
  return out;
}

export interface PropuestaSesiones {
  /** Factor propuesto para la altura en rompiente (1 = sin cambio), o null si faltan sesiones. */
  factorRompiente: number | null;
  faltan: number;
  texto: string;
}

export function proponerPorSesiones(r: ResumenSesiones): PropuestaSesiones {
  if (r.comparables < MIN_SESIONES || r.ratioAltura === null) {
    const faltan = MIN_SESIONES - r.comparables;
    return { factorRompiente: null, faltan, texto: `Registra ${faltan} ${faltan === 1 ? 'sesión más' : 'sesiones más'} para proponer ajustes con tus datos.` };
  }
  const f = r.ratioAltura;
  const texto =
    Math.abs(f - 1) < 0.1
      ? 'La altura en rompiente prevista coincide con lo que ves: no hace falta tocarla.'
      : `Multiplicar la altura en rompiente por ${f.toFixed(2).replace('.', ',')} (ves olas un ${Math.round(Math.abs(f - 1) * 100)} % ${f > 1 ? 'más grandes' : 'más pequeñas'} de lo previsto).`;
  return { factorRompiente: Math.abs(f - 1) < 0.1 ? null : f, faltan: 0, texto };
}
