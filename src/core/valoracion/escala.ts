/**
 * Escala propia de Glassoff (0–5). Nombres y colores originales.
 * Los colores son provisionales; la paleta definitiva se cierra en la fase 2.
 */
export interface Nivel {
  valor: 0 | 1 | 2 | 3 | 4 | 5;
  etiqueta: string;
  descripcion: string;
  color: string;
}

export const ESCALA: readonly Nivel[] = [
  { valor: 0, etiqueta: 'Plato', descripcion: 'No hay nada que surfear', color: '#9AA3AD' },
  { valor: 1, etiqueta: 'Chapuzón', descripcion: 'Más baño que surf', color: '#A9CBE8' },
  { valor: 2, etiqueta: 'Surfeable', descripcion: 'Se puede coger alguna', color: '#3FB8C4' },
  { valor: 3, etiqueta: 'Merece la pena', descripcion: 'Buena sesión', color: '#3DBA6F' },
  { valor: 4, etiqueta: 'Sesionazo', descripcion: 'Condiciones muy buenas', color: '#F2A93B' },
  { valor: 5, etiqueta: 'De recuerdo', descripcion: 'De las que se cuentan', color: '#EF6A5B' },
];

/** Nivel de la escala para una nota continua 0–5 (redondeo al entero más próximo). */
export function nivelDeNota(nota: number): Nivel {
  const i = Math.min(5, Math.max(0, Math.round(nota)));
  return ESCALA[i]!;
}
