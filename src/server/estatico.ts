/**
 * Publicación estática (fase 4): genera los ficheros JSON que lee la web, para servirla
 * desde un alojamiento estático (GitHub Pages) sin servidor propio.
 *
 *   datos/estado.json                 cuándo se generó y con qué descarga
 *   datos/resumen/<nivel>.json        resumen de los 100 spots para cada nivel de "Tus olas"
 *   datos/series/<spot>.json          series de todos los modelos de un spot (la página de spot
 *                                     calcula la previsión en el móvil, con la hora real)
 *   datos/boyas.json                  último dato de cada boya
 *   datos/boyas/<boya>.json           serie de las últimas 48 h de cada boya
 *   datos/oleaje.json                 campo de oleaje (rejilla frente a la costa) para la capa del mapa
 *   datos/fiabilidad.json             métricas de acierto frente a boyas
 *   datos/calibracion.json            propuestas de calibración (no se aplican)
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NIVELES } from '../core/niveles.ts';
import { construirPrevision } from '../core/prevision.ts';
import type { Spot } from '../core/spots.ts';
import { boyaMasCercana, resumenSpot, type BoyaRef, type ResumenSpotWeb } from '../core/web.ts';
import type { BaseDeDatos } from './db.ts';
import { informeCalibracion, informeFiabilidad } from './informes.ts';

export interface SeriesSpotEstatico {
  spot: Spot;
  emitida: string;
  oleaje: Record<string, { modelo: string; celda: { lat: number; lon: number }; tiempos: string[]; valores: Record<string, (number | null)[]> }>;
  mar: SeriesSpotEstatico['oleaje'][string] | null;
  viento: SeriesSpotEstatico['oleaje'];
  boya: (BoyaRef & { distanciaKm: number }) | null;
}

function escribir(dir: string, ruta: string, datos: unknown): number {
  const f = join(dir, ruta);
  mkdirSync(join(f, '..'), { recursive: true });
  const texto = JSON.stringify(datos);
  writeFileSync(f, texto);
  return texto.length;
}

export function generarEstatico(o: { db: BaseDeDatos; spots: Spot[]; boyas: BoyaRef[]; salida: string; ahora?: Date }): {
  ficheros: number;
  bytes: number;
  spots: number;
  emitida: string | null;
} {
  const ahora = o.ahora ?? new Date();
  const dir = o.salida;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  let ficheros = 0;
  let bytes = 0;
  const w = (ruta: string, datos: unknown) => {
    bytes += escribir(dir, ruta, datos);
    ficheros++;
  };

  const porNivel = new Map<string, ResumenSpotWeb[]>(NIVELES.map((n) => [n.id, []]));
  let emitida: string | null = null;
  let conDatos = 0;
  for (const spot of o.spots) {
    const g = o.db.datosSpot(spot.id);
    if (!g) continue;
    conDatos++;
    emitida = g.ejecucion.fin ?? g.ejecucion.inicio;
    for (const n of NIVELES) {
      porNivel.get(n.id)!.push(resumenSpot(spot, construirPrevision(spot, g.datos, n.perfil, ahora), ahora));
    }
    const serie: SeriesSpotEstatico = {
      spot,
      emitida,
      oleaje: Object.fromEntries(g.datos.oleaje),
      mar: g.datos.mar,
      viento: Object.fromEntries(g.datos.viento),
      boya: boyaMasCercana(spot.playa, o.boyas),
    };
    w(`series/${spot.id}.json`, serie);
  }
  for (const n of NIVELES) w(`resumen/${n.id}.json`, { generado: ahora.toISOString(), emitida, nivel: n.id, resumen: porNivel.get(n.id) });

  const desde = new Date(ahora.getTime() - 36 * 3600_000);
  w('boyas.json', {
    generado: ahora.toISOString(),
    observaciones: Object.fromEntries(o.boyas.map((b) => [b.id, o.db.ultimaObservacion(b.id, desde)])),
  });
  // Serie de las últimas 48 h de cada boya: gráfico "¿está entrando el swell?" en la web.
  const desde48 = new Date(ahora.getTime() - 48 * 3600_000);
  for (const b of o.boyas) w(`boyas/${b.id}.json`, { generado: ahora.toISOString(), serie: o.db.observacionesRecientes(b.id, desde48) });
  // Capa de oleaje del mapa (generada aparte, como mucho cada 11 h, y guardada en la base de datos).
  const oleaje = o.db.meta('oleajeMapa');
  if (oleaje) w('oleaje.json', JSON.parse(oleaje));
  w('fiabilidad.json', informeFiabilidad(o.db, o.boyas, ahora));
  w('calibracion.json', informeCalibracion(o.db, o.boyas, ahora));
  w('estado.json', { generado: ahora.toISOString(), emitida, spots: conDatos, niveles: NIVELES.map((n) => n.id) });
  return { ficheros, bytes, spots: conDatos, emitida };
}
