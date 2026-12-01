/**
 * Niveles de "Tus olas": rangos fijos de altura en rompiente. Con la publicación estática
 * (fase 4) el resumen se precalcula para cada nivel, por eso el rango no es libre.
 */
import type { Perfil } from './perfil.ts';

export const NIVELES = [
  { id: 'iniciacion', nombre: 'Iniciación', perfil: { alturaMin: 0.3, alturaMax: 0.9 } },
  { id: 'principiante', nombre: 'Principiante-intermedio', perfil: { alturaMin: 0.5, alturaMax: 1.3 } },
  { id: 'intermedio', nombre: 'Intermedio', perfil: { alturaMin: 0.8, alturaMax: 1.8 } },
  { id: 'avanzado', nombre: 'Avanzado', perfil: { alturaMin: 1.2, alturaMax: 2.5 } },
  { id: 'experto', nombre: 'Experto', perfil: { alturaMin: 1.8, alturaMax: 4 } },
] as const satisfies ReadonlyArray<{ id: string; nombre: string; perfil: Perfil }>;

export type IdNivel = (typeof NIVELES)[number]['id'];
export const NIVEL_POR_DEFECTO: IdNivel = 'principiante';

export function nivel(id: string): (typeof NIVELES)[number] {
  return NIVELES.find((n) => n.id === id) ?? NIVELES.find((n) => n.id === NIVEL_POR_DEFECTO)!;
}

/** Nivel más parecido a un rango libre (para migrar perfiles guardados antes). */
export function nivelMasCercano(p: Perfil): IdNivel {
  let mejor: IdNivel = NIVEL_POR_DEFECTO;
  let d = Infinity;
  for (const n of NIVELES) {
    const dist = Math.abs(n.perfil.alturaMin - p.alturaMin) + Math.abs(n.perfil.alturaMax - p.alturaMax);
    if (dist < d) {
      d = dist;
      mejor = n.id;
    }
  }
  return mejor;
}
