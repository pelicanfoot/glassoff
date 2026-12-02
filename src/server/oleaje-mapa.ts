/**
 * Campo de oleaje para la capa del mapa: una rejilla de puntos en el mar frente a la costa
 * española con la altura, dirección y periodo de Météo-France MFWAM cada 3 h (72 h).
 *
 * · Solo puntos a menos de 140 km de algún spot (no se gastan llamadas en el interior ni en
 *   alta mar).
 * · Los puntos de tierra se descartan: con cell_selection=sea la API devuelve la celda de mar
 *   más cercana; si está lejos del punto pedido, el punto era de tierra.
 * · ~370 puntos ≈ 370 llamadas: se regenera como mucho cada 11 h (el oleaje cambia despacio).
 */
import { distanciaKm, type LatLon } from '../core/angulos.ts';
import { URL_MARINE } from '../core/openmeteo/modelos.ts';
import type { Spot } from '../core/spots.ts';
import { MAX_PUNTOS_POR_PETICION, trocear, type ClienteOpenMeteo } from './openmeteo-cliente.ts';

export interface OleajeMapa {
  generado: string;
  modelo: string;
  /** Instantes (UTC) de cada fotograma, cada 3 h. */
  tiempos: string[];
  /** [lon, lat] de cada punto. */
  puntos: Array<[number, number]>;
  /** Por fotograma, por punto: altura (m, 1 decimal), dirección de procedencia (°), periodo (s). */
  altura: Array<Array<number | null>>;
  direccion: Array<Array<number | null>>;
  periodo: Array<Array<number | null>>;
}

const ZONAS = [
  { lon: [-10.5, 4.5], lat: [35.25, 44.25], paso: 0.5 },
  { lon: [-18.5, -13], lat: [27.25, 29.75], paso: 0.5 },
] as const;

export function rejilla(spots: Spot[], maxKm = 140): LatLon[] {
  const out: LatLon[] = [];
  for (const z of ZONAS) {
    for (let lat = z.lat[0]; lat <= z.lat[1] + 1e-9; lat += z.paso) {
      for (let lon = z.lon[0]; lon <= z.lon[1] + 1e-9; lon += z.paso) {
        const p = { lat: +lat.toFixed(3), lon: +lon.toFixed(3) };
        if (spots.some((s) => distanciaKm(p, s.consulta) <= maxKm)) out.push(p);
      }
    }
  }
  return out;
}

export async function generarOleajeMapa(cliente: ClienteOpenMeteo, spots: Spot[], ahora = new Date()): Promise<OleajeMapa> {
  const modelo = 'meteofrance_wave';
  const puntos = rejilla(spots);
  const tiempos: string[] = [];
  const desde = Math.floor(ahora.getTime() / (3 * 3600_000)) * 3 * 3600_000;
  for (let t = desde; t <= desde + 72 * 3600_000; t += 3 * 3600_000) tiempos.push(new Date(t).toISOString().slice(0, 16) + 'Z');

  const validos: Array<[number, number]> = [];
  const altura: Array<Array<number | null>> = tiempos.map(() => []);
  const direccion: Array<Array<number | null>> = tiempos.map(() => []);
  const periodo: Array<Array<number | null>> = tiempos.map(() => []);

  for (const lote of trocear(puntos, MAX_PUNTOS_POR_PETICION)) {
    const r = await cliente.pedir({ url: URL_MARINE, puntos: lote, modelos: [modelo], variables: ['wave_height', 'wave_direction', 'wave_period'], dias: 4 });
    lote.forEach((p, i) => {
      const s = r.ubicaciones[i]?.get(modelo);
      if (!s || distanciaKm(p, s.celda) > 15) return; // tierra (la API devolvió una celda de mar lejana)
      const idx = new Map(s.tiempos.map((t, k) => [t, k]));
      const valor = (v: string, t: string) => {
        const k = idx.get(t);
        return k === undefined ? null : (s.valores[v]?.[k] ?? null);
      };
      if (tiempos.every((t) => valor('wave_height', t) === null)) return;
      validos.push([+p.lon.toFixed(3), +p.lat.toFixed(3)]);
      tiempos.forEach((t, f) => {
        const h = valor('wave_height', t);
        const d = valor('wave_direction', t);
        const per = valor('wave_period', t);
        altura[f]!.push(h === null ? null : Math.round(h * 10) / 10);
        direccion[f]!.push(d === null ? null : Math.round(d));
        periodo[f]!.push(per === null ? null : Math.round(per));
      });
    });
  }
  return { generado: ahora.toISOString(), modelo, tiempos, puntos: validos, altura, direccion, periodo };
}
