/**
 * Job de actualización: descarga oleaje, nivel del mar y viento para todos los
 * spots y lo guarda en SQLite.
 *
 * · Agrupa hasta 50 puntos por petición y elimina puntos de consulta repetidos.
 * · Pide cada modelo de oleaje por separado (cada uno ofrece variables distintas) y todos
 *   los de viento juntos.
 * · Si un modelo de oleaje no devuelve datos en un punto (celda costera enmascarada),
 *   reintenta desplazando el punto mar adentro +3 km y +6 km según la orientación de la
 *   playa, y lo registra como incidencia.
 */
import { destino, type LatLon } from '../core/angulos.ts';
import {
  MODELOS_OLEAJE, MODELOS_VIENTO, MODELO_MAR, URL_FORECAST, URL_MARINE, VARIABLES_VIENTO, type Fuente,
} from '../core/openmeteo/modelos.ts';
import type { Serie } from '../core/openmeteo/parse.ts';
import type { Spot } from '../core/spots.ts';
import type { BaseDeDatos } from './db.ts';
import { MAX_PUNTOS_POR_PETICION, trocear, type ClienteOpenMeteo } from './openmeteo-cliente.ts';

export interface ResultadoActualizacion {
  ejecucionId: number;
  estado: 'ok' | 'parcial' | 'error';
  spots: number;
  peticiones: number;
  llamadasEstimadas: number;
  incidencias: number;
  desplazados: string[];
  sinOleaje: string[];
  duracionMs: number;
}

interface Grupo {
  fuente: Fuente;
  url: string;
  modelos: readonly string[];
  variables: readonly string[];
}

const GRUPOS: Grupo[] = [
  ...MODELOS_OLEAJE.map((m) => ({ fuente: 'oleaje' as const, url: URL_MARINE, modelos: [m.id], variables: m.variables })),
  { fuente: 'mar', url: URL_MARINE, modelos: [MODELO_MAR.id], variables: MODELO_MAR.variables },
  { fuente: 'viento', url: URL_FORECAST, modelos: MODELOS_VIENTO.map((m) => m.id), variables: VARIABLES_VIENTO },
];

const clave = (p: LatLon) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;

export async function actualizar(opciones: {
  spots: Spot[];
  db: BaseDeDatos;
  cliente: ClienteOpenMeteo;
  ahora?: () => Date;
  registro?: (msg: string) => void;
}): Promise<ResultadoActualizacion> {
  const { spots, db, cliente } = opciones;
  const ahora = opciones.ahora ?? (() => new Date());
  const log = opciones.registro ?? (() => {});
  const inicio = ahora();
  const ejecucionId = db.crearEjecucion(inicio);
  let incidencias = 0;
  const incidencia = (spotId: string | null, fuente: Fuente | null, modelo: string | null, tipo: string, detalle: string) => {
    incidencias++;
    db.guardarIncidencia(ejecucionId, { spotId, fuente, modelo, tipo, detalle });
  };

  // Puntos únicos → spots que los usan.
  const puntos = new Map<string, { punto: LatLon; spots: Spot[] }>();
  for (const s of spots) {
    const k = clave(s.consulta);
    const e = puntos.get(k) ?? { punto: s.consulta, spots: [] };
    e.spots.push(s);
    puntos.set(k, e);
  }
  const unicos = [...puntos.values()];
  log(`${spots.length} spots → ${unicos.length} puntos de consulta, ${Math.ceil(unicos.length / MAX_PUNTOS_POR_PETICION)} lote(s)`);

  /** spotId → modelo de oleaje → serie (para saber qué falta). */
  const oleajeOk = new Map<string, Set<string>>();
  const guardar = (spot: Spot, fuente: Fuente, consulta: LatLon, s: Serie) => {
    db.guardarSerie(ejecucionId, spot.id, fuente, consulta, s);
    if (fuente === 'oleaje') {
      const set = oleajeOk.get(spot.id) ?? new Set();
      set.add(s.modelo);
      oleajeOk.set(spot.id, set);
    }
  };

  let errores = 0;
  for (const grupo of GRUPOS) {
    for (const lote of trocear(unicos, MAX_PUNTOS_POR_PETICION)) {
      try {
        const r = await cliente.pedir({ url: grupo.url, puntos: lote.map((l) => l.punto), modelos: grupo.modelos, variables: grupo.variables });
        lote.forEach((l, i) => {
          const porModelo = r.ubicaciones[i]!;
          for (const s of porModelo.values()) for (const spot of l.spots) guardar(spot, grupo.fuente, l.punto, s);
        });
        for (const a of r.anomalias) {
          if (a.tipo === 'fuera-de-rango') {
            for (const spot of lote[a.ubicacion]!.spots) incidencia(spot.id, grupo.fuente, a.modelo, a.tipo, `${a.variable}: ${a.detalle}`);
          }
        }
        log(`  ✓ ${grupo.fuente} ${grupo.modelos.length > 1 ? `${grupo.modelos.length} modelos` : grupo.modelos[0]} (${lote.length} puntos)`);
      } catch (e) {
        errores++;
        incidencia(null, grupo.fuente, grupo.modelos.join(','), 'error-peticion', (e as Error).message);
        log(`  ✗ ${grupo.fuente} ${grupo.modelos.join(',')}: ${(e as Error).message}`);
      }
    }
  }

  // Reintentos mar adentro para los modelos de oleaje sin datos.
  const desplazados = new Set<string>();
  for (const modelo of MODELOS_OLEAJE) {
    let pendientes = spots.filter((s) => !oleajeOk.get(s.id)?.has(modelo.id));
    for (const extraKm of [3, 6]) {
      if (pendientes.length === 0) break;
      const movidos = pendientes.map((s) => ({ spot: s, punto: destino(s.consulta, s.orientacion, extraKm) }));
      const siguen: Spot[] = [];
      for (const lote of trocear(movidos, MAX_PUNTOS_POR_PETICION)) {
        try {
          const r = await cliente.pedir({ url: URL_MARINE, puntos: lote.map((l) => l.punto), modelos: [modelo.id], variables: modelo.variables });
          lote.forEach((l, i) => {
            const s = r.ubicaciones[i]!.get(modelo.id);
            if (s) {
              guardar(l.spot, 'oleaje', l.punto, s);
              desplazados.add(l.spot.id);
              incidencia(l.spot.id, 'oleaje', modelo.id, 'punto-desplazado', `sin datos en el punto de consulta; usado +${extraKm} km mar adentro`);
            } else siguen.push(l.spot);
          });
        } catch (e) {
          errores++;
          siguen.push(...lote.map((l) => l.spot));
          incidencia(null, 'oleaje', modelo.id, 'error-peticion', (e as Error).message);
        }
      }
      pendientes = siguen;
    }
    for (const s of pendientes) incidencia(s.id, 'oleaje', modelo.id, 'sin-datos', 'sin datos ni desplazando el punto 6 km');
  }

  const sinOleaje = spots.filter((s) => !MODELOS_OLEAJE.some((m) => m.separaSwell && oleajeOk.get(s.id)?.has(m.id))).map((s) => s.id);
  const estado = errores === 0 && sinOleaje.length === 0 ? 'ok' : sinOleaje.length === spots.length ? 'error' : 'parcial';
  const fin = ahora();
  const resultado: ResultadoActualizacion = {
    ejecucionId,
    estado,
    spots: spots.length,
    peticiones: cliente.peticiones,
    llamadasEstimadas: Math.round(cliente.llamadasEstimadas),
    incidencias,
    desplazados: [...desplazados],
    sinOleaje,
    duracionMs: fin.getTime() - inicio.getTime(),
  };
  db.cerrarEjecucion(ejecucionId, {
    fin,
    estado,
    spots: spots.length,
    peticiones: cliente.peticiones,
    llamadasEstimadas: cliente.llamadasEstimadas,
    resumen: JSON.stringify({ incidencias, desplazados: resultado.desplazados, sinOleaje }),
  });
  const podadas = db.podar(fin);
  if (podadas) log(`  podadas ${podadas} ejecuciones antiguas`);
  return resultado;
}
