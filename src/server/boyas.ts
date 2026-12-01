/**
 * Observaciones de boyas de Puertos del Estado vía Copernicus Marine In Situ TAC
 * (producto INSITU_IBI_PHYBGCWAV_DISCRETE_MYNRT_013_033).
 *
 * · Ficheros NetCDF-4 diarios en un almacenamiento S3 público (sin cuenta):
 *     <BASE>/latest/AAAAMMDD/IR_TS_MO_<código>_AAAAMMDD.nc   (~200 kB)
 * · Se actualizan cada hora con ~1,5–2 h de retraso.
 * · Variables usadas: TIME (días desde 1950-01-01), VHM0 (Hm0, m), VTPK (Tp, s),
 *   VMDR (dirección media de procedencia, °), WSPD (m/s), WDIR (°) y sus *_QC.
 *   Tienen dimensión (TIME, DEPTH): el viento va a −3 m (sobre el mar) y el oleaje a 0 m.
 * · Solo se aceptan datos con QC 1 (bueno) o 2 (probablemente bueno).
 *
 * Licencia: uso y redistribución libres citando "E.U. Copernicus Marine Service Information"
 * (DOI 10.48670/moi-00043); los datos los produce Puertos del Estado.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import h5wasm from 'h5wasm/node';
import type { BoyaRef } from '../core/web.ts';

export const BASE_COPERNICUS =
  'https://s3.waw3-1.cloudferro.com/mdl-native-03/native/INSITU_IBI_PHYBGCWAV_DISCRETE_MYNRT_013_033/cmems_obs-ins_ibi_phybgcwav_mynrt_na_irr_202311/latest';

export const FUENTE_BOYAS = 'Puertos del Estado · Copernicus Marine Service';

export interface FilaObservacion {
  boyaId: string;
  /** ISO UTC (minutos). */
  tiempo: string;
  alturaSignificativa: number | null;
  periodoPico: number | null;
  /** Periodo medio Tm02 (s): el comparable con el periodo medio de los modelos. */
  periodoMedio: number | null;
  direccionMedia: number | null;
  /** km/h */
  vientoVelocidad: number | null;
  vientoDireccion: number | null;
}

const RELLENO = 9e36;
const redondear = (x: number | null, d: number) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);
const QC_VALIDO = new Set([1, 2]);
const EPOCA_1950 = Date.UTC(1950, 0, 1);

let listo: ReturnType<() => typeof h5wasm.ready> | null = null;
let contador = 0;
let dirTemporal: string | null = null;

/** Lee un fichero NetCDF-4 de boya y devuelve una fila por instante con algún dato válido. */
export async function parsearNetcdfBoya(bytes: Uint8Array, boyaId: string): Promise<FilaObservacion[]> {
  listo ??= h5wasm.ready;
  await listo;
  // La versión de Node de h5wasm lee del disco real: fichero temporal y fuera.
  dirTemporal ??= mkdtempSync(join(tmpdir(), 'glassoff-boyas-'));
  const nombre = join(dirTemporal, `boya-${contador++}.nc`);
  writeFileSync(nombre, bytes);
  const f = new h5wasm.File(nombre, 'r');
  try {
    const leer = (v: string) => {
      const d = f.get(v) as { value: ArrayLike<number> | null; shape: number[] } | null;
      return d && d.value ? { valores: Array.from(d.value as ArrayLike<number>), forma: d.shape } : null;
    };
    const tiempo = leer('TIME');
    if (!tiempo) throw new Error('el fichero no tiene TIME');
    const n = tiempo.valores.length;

    /** Primer valor válido (con QC bueno) en el instante i, recorriendo las profundidades. */
    const variable = (nombreVar: string) => {
      const v = leer(nombreVar);
      const qc = leer(`${nombreVar}_QC`);
      if (!v) return () => null;
      const prof = v.forma[1] ?? 1;
      return (i: number): number | null => {
        for (let k = 0; k < prof; k++) {
          const x = v.valores[i * prof + k]!;
          const q = qc ? qc.valores[i * prof + k]! : 1;
          if (Number.isFinite(x) && Math.abs(x) < RELLENO && QC_VALIDO.has(q)) return x;
        }
        return null;
      };
    };
    const hs = variable('VHM0');
    const tp = variable('VTPK');
    const tm = variable('VTM02');
    const dir = variable('VMDR');
    const ws = variable('WSPD');
    const wd = variable('WDIR');

    const filas: FilaObservacion[] = [];
    for (let i = 0; i < n; i++) {
      const fila: FilaObservacion = {
        boyaId,
        tiempo: new Date(EPOCA_1950 + tiempo.valores[i]! * 86400_000).toISOString().slice(0, 16) + 'Z',
        alturaSignificativa: redondear(hs(i), 2),
        periodoPico: redondear(tp(i), 1),
        periodoMedio: redondear(tm(i), 1),
        direccionMedia: redondear(dir(i), 0),
        vientoVelocidad: redondear(ws(i) === null ? null : ws(i)! * 3.6, 1),
        vientoDireccion: redondear(wd(i), 0),
      };
      if (fila.alturaSignificativa !== null || fila.vientoVelocidad !== null) filas.push(fila);
    }
    // Varias filas por hora (oleaje y viento en instantes distintos): se fusionan por minuto.
    const porTiempo = new Map<string, FilaObservacion>();
    for (const fl of filas) {
      const previa = porTiempo.get(fl.tiempo);
      if (!previa) porTiempo.set(fl.tiempo, fl);
      else
        for (const k of ['alturaSignificativa', 'periodoPico', 'periodoMedio', 'direccionMedia', 'vientoVelocidad', 'vientoDireccion'] as const) {
          previa[k] ??= fl[k];
        }
    }
    return [...porTiempo.values()].sort((a, b) => a.tiempo.localeCompare(b.tiempo));
  } finally {
    f.close();
    rmSync(nombre, { force: true });
  }
}

const aaaammdd = (d: Date) => d.toISOString().slice(0, 10).replaceAll('-', '');

export function urlFicheroBoya(cmems: string, dia: Date): string {
  const f = aaaammdd(dia);
  return `${BASE_COPERNICUS}/${f}/IR_TS_MO_${cmems}_${f}.nc`;
}

/** Fichero mensual (para meses anteriores: la carpeta "latest" solo guarda ~30 días). */
export function urlMensualBoya(cmems: string, mes: Date): string {
  const m = mes.toISOString().slice(0, 7).replace('-', '');
  return `${BASE_COPERNICUS.replace(/\/latest$/, '')}/monthly/MO/${m}/IR_TS_MO_${cmems}_${m}.nc`;
}

/**
 * Descarga los ficheros de hoy y de ayer (UTC) de cada boya y devuelve todas las observaciones.
 * Una boya sin fichero (fuera de servicio) no es un error: se informa en `sinDatos`.
 */
export async function descargarBoyas(
  boyas: BoyaRef[],
  opciones: { ahora?: Date; fetchImpl?: typeof fetch; registro?: (m: string) => void; dias?: number } = {},
): Promise<{ filas: FilaObservacion[]; sinDatos: string[]; errores: string[] }> {
  const ahora = opciones.ahora ?? new Date();
  const fetchImpl = opciones.fetchImpl ?? fetch;
  const nDias = opciones.dias ?? 2;
  // Ficheros diarios de los últimos días (máx. ~30, lo que guarda "latest") y mensuales para lo anterior.
  const urls = (b: BoyaRef) => {
    const lista = Array.from({ length: Math.min(nDias, 30) }, (_, i) => urlFicheroBoya(b.cmems, new Date(ahora.getTime() - i * 86400_000)));
    if (nDias > 30) {
      const meses = new Set<string>();
      for (let i = 30; i < nDias; i++) meses.add(new Date(ahora.getTime() - i * 86400_000).toISOString().slice(0, 7));
      for (const m of meses) lista.push(urlMensualBoya(b.cmems, new Date(`${m}-01T00:00Z`)));
    }
    return lista;
  };
  const filas: FilaObservacion[] = [];
  const sinDatos: string[] = [];
  const errores: string[] = [];
  for (const b of boyas) {
    let alguna = false;
    for (const url of urls(b)) {
      try {
        const r = await fetchImpl(url, { signal: AbortSignal.timeout(30_000) });
        if (r.status === 404 || r.status === 403) continue;
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const obs = await parsearNetcdfBoya(new Uint8Array(await r.arrayBuffer()), b.id);
        filas.push(...obs);
        alguna ||= obs.length > 0;
      } catch (e) {
        errores.push(`${b.id}: ${(e as Error).message}`);
      }
    }
    if (!alguna) sinDatos.push(b.id);
    opciones.registro?.(`  ${alguna ? '✓' : '·'} boya ${b.nombre}`);
  }
  return { filas, sinDatos, errores };
}

/** Descarga y guarda las observaciones de todas las boyas. */
export async function actualizarBoyas(
  db: { guardarObservaciones: (f: FilaObservacion[], fuente: string, ahora: Date) => number },
  boyas: BoyaRef[],
  opciones: { ahora?: Date; fetchImpl?: typeof fetch; registro?: (m: string) => void; dias?: number } = {},
): Promise<{ guardadas: number; sinDatos: string[]; errores: string[] }> {
  const r = await descargarBoyas(boyas, opciones);
  const guardadas = db.guardarObservaciones(r.filas, FUENTE_BOYAS, opciones.ahora ?? new Date());
  return { guardadas, sinDatos: r.sinDatos, errores: r.errores };
}
