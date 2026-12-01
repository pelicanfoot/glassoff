/**
 * Previsiones en la posición de cada boya, para medir el acierto de cada modelo.
 *
 * Open-Meteo guarda las ejecuciones anteriores de cada modelo: la variable
 * `wave_height_previous_day3` es lo que ese modelo prevía para esa hora en su ejecución
 * de hace 3 días (horizonte ≈ 3 días). Con `past_days` se recuperan hasta ~60 días atrás,
 * así que la verificación puede rellenarse sin esperar a acumular datos propios.
 *
 * Se guarda una muestra cada 3 h (00, 03, … 21 UTC): suficiente para las estadísticas
 * y ocho veces menos filas que hora a hora con 8 horizontes.
 */
import type { LatLon } from '../core/angulos.ts';
import { MODELOS_OLEAJE, MODELOS_VIENTO, URL_MARINE } from '../core/openmeteo/modelos.ts';
import type { Serie } from '../core/openmeteo/parse.ts';
import type { BoyaRef } from '../core/web.ts';
import type { BaseDeDatos } from './db.ts';
import type { ClienteOpenMeteo } from './openmeteo-cliente.ts';

export const URL_EJECUCIONES_ANTERIORES = 'https://previous-runs-api.open-meteo.com/v1/forecast';
/** Horizontes: 0 = ejecución más reciente; N = la de hace N días. */
export const DIAS_PREVIOS = [0, 1, 2, 3, 4, 5, 6, 7] as const;

export interface FilaPrevisionBoya {
  boyaId: string;
  modelo: string;
  diaPrevio: number;
  /** ISO UTC "AAAA-MM-DDTHH:00Z". */
  valido: string;
  hs: number | null;
  tm: number | null;
  dir: number | null;
  vientoV: number | null;
  vientoD: number | null;
}

const conSufijo = (v: string, d: number) => (d === 0 ? v : `${v}_previous_day${d}`);

/** Descarga las previsiones pasadas de todos los modelos en los puntos de las boyas. */
export async function descargarPrevisionesBoyas(
  cliente: ClienteOpenMeteo,
  boyas: BoyaRef[],
  opciones: { diasPasados: number; ahora?: Date; registro?: (m: string) => void },
): Promise<{ filas: FilaPrevisionBoya[]; errores: string[] }> {
  const ahora = (opciones.ahora ?? new Date()).getTime();
  const puntos: LatLon[] = boyas.map((b) => ({ lat: b.lat, lon: b.lon }));
  const filas = new Map<string, FilaPrevisionBoya>();
  const errores: string[] = [];

  const fila = (boyaId: string, modelo: string, diaPrevio: number, valido: string) => {
    const k = `${boyaId}|${modelo}|${diaPrevio}|${valido}`;
    let f = filas.get(k);
    if (!f) {
      f = { boyaId, modelo, diaPrevio, valido, hs: null, tm: null, dir: null, vientoV: null, vientoD: null };
      filas.set(k, f);
    }
    return f;
  };

  const grupos = [
    ...MODELOS_OLEAJE.map((m) => ({
      url: URL_MARINE,
      modelo: m.id,
      base: { hs: 'wave_height', tm: 'wave_period', dir: 'wave_direction' } as Record<string, string>,
    })),
    ...MODELOS_VIENTO.map((m) => ({
      url: URL_EJECUCIONES_ANTERIORES,
      modelo: m.id,
      base: { vientoV: 'wind_speed_10m', vientoD: 'wind_direction_10m' } as Record<string, string>,
    })),
  ];

  for (const g of grupos) {
    const variables = DIAS_PREVIOS.flatMap((d) => Object.values(g.base).map((v) => conSufijo(v, d)));
    const pedir = (ps: LatLon[]) => cliente.pedir({ url: g.url, puntos: ps, modelos: [g.modelo], variables, dias: 1, diasPasados: opciones.diasPasados });
    try {
      let porBoya: Array<{ boya: BoyaRef; serie: Serie | undefined }>;
      try {
        const r = await pedir(puntos);
        porBoya = r.ubicaciones.map((u, i) => ({ boya: boyas[i]!, serie: u.get(g.modelo) }));
      } catch (e) {
        // Los modelos regionales (AROME, HARMONIE) rechazan la petición entera si algún punto
        // queda fuera de su dominio: se pide boya a boya y se descartan las que no cubren.
        if (!/No data is available/i.test((e as Error).message)) throw e;
        porBoya = [];
        for (const [i, p] of puntos.entries()) {
          try {
            porBoya.push({ boya: boyas[i]!, serie: (await pedir([p])).ubicaciones[0]!.get(g.modelo) });
          } catch (e2) {
            if (!/No data is available/i.test((e2 as Error).message)) throw e2;
          }
        }
        if (porBoya.length === 0) throw new Error('el modelo no cubre ninguna boya');
      }
      porBoya.forEach(({ boya, serie: s }) => {
        if (!s) return;
        s.tiempos.forEach((t, k) => {
          if (Date.parse(t) > ahora || Number(t.slice(11, 13)) % 3 !== 0) return;
          for (const d of DIAS_PREVIOS) {
            const valores = Object.entries(g.base).map(([campo, v]) => [campo, s.valores[conSufijo(v, d)]?.[k] ?? null] as const);
            if (valores.every(([, x]) => x === null)) continue;
            const f = fila(boya.id, g.modelo, d, t);
            for (const [campo, x] of valores) (f as unknown as Record<string, number | null>)[campo] = x;
          }
        });
      });
      opciones.registro?.(`  ✓ ${g.modelo}`);
    } catch (e) {
      errores.push(`${g.modelo}: ${(e as Error).message}`);
      opciones.registro?.(`  ✗ ${g.modelo}: ${(e as Error).message}`);
    }
  }
  return { filas: [...filas.values()], errores };
}

export async function actualizarVerificacion(
  db: BaseDeDatos,
  cliente: ClienteOpenMeteo,
  boyas: BoyaRef[],
  opciones: { diasPasados: number; ahora?: Date; registro?: (m: string) => void },
): Promise<{ guardadas: number; errores: string[] }> {
  const r = await descargarPrevisionesBoyas(cliente, boyas, opciones);
  return { guardadas: db.guardarPrevisionesBoya(r.filas), errores: r.errores };
}
