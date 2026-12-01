import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PERFIL_POR_DEFECTO, validarPerfil, type Perfil } from '../core/perfil.ts';
import { parsearSpots, type Spot } from '../core/spots.ts';
import type { BoyaRef } from '../core/web.ts';

/** Raíz del proyecto (dos niveles por encima de src/server). */
export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RUTA_SPOTS = process.env.GLASSOFF_SPOTS ?? join(RAIZ, 'data', 'spots.json');
export const RUTA_DB = process.env.GLASSOFF_DB ?? join(RAIZ, 'data', 'glassoff.sqlite');
export const RUTA_PERFIL = process.env.GLASSOFF_PERFIL ?? join(RAIZ, 'data', 'perfil.json');
export const RUTA_SALIDA = join(RAIZ, 'salida');

export function cargarSpots(ruta = RUTA_SPOTS): Spot[] {
  if (!existsSync(ruta)) throw new Error(`No encuentro ${ruta}. ¿Has ejecutado "npm run spots:unir"?`);
  return parsearSpots(JSON.parse(readFileSync(ruta, 'utf8')));
}

export function cargarPerfil(ruta = RUTA_PERFIL): Perfil {
  if (!existsSync(ruta)) return PERFIL_POR_DEFECTO;
  return validarPerfil({ ...PERFIL_POR_DEFECTO, ...JSON.parse(readFileSync(ruta, 'utf8')) });
}

export const RUTA_BOYAS = join(RAIZ, 'data', 'boyas.json');

export function cargarBoyas(ruta = RUTA_BOYAS): BoyaRef[] {
  return (JSON.parse(readFileSync(ruta, 'utf8')) as { boyas: BoyaRef[] }).boyas;
}
