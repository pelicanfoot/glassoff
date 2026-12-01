/**
 * Une los borradores de data/spots-borrador/*.json en data/spots.json,
 * ordenados por región (de norte a sur y de oeste a este) y luego por longitud.
 * Valida el esquema antes de escribir.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REGIONES, parsearSpots } from '../src/core/spots.ts';
import { RAIZ, RUTA_SPOTS } from '../src/server/rutas.ts';

const dir = join(RAIZ, 'data', 'spots-borrador');
const todos = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as unknown[]);
const spots = parsearSpots(todos).sort(
  (a, b) => REGIONES.indexOf(a.region) - REGIONES.indexOf(b.region) || a.playa.lon - b.playa.lon,
);
writeFileSync(RUTA_SPOTS, JSON.stringify(spots, null, 2) + '\n');
const porRegion = REGIONES.map((r) => `${r}: ${spots.filter((s) => s.region === r).length}`).join(', ');
console.log(`${spots.length} spots → ${RUTA_SPOTS}\n${porRegion}`);
