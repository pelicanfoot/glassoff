/**
 * Escala propia de Glassoff (0–5). Nombres y colores originales.
 * Estos colores solo los usa la consola (CLI); la web usa la escala de web/src/estilos.css.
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
  { valor: 4, etiqueta: 'Top', descripcion: 'Condiciones muy buenas', color: '#F2A93B' },
  { valor: 5, etiqueta: 'De recuerdo', descripcion: 'De las que se cuentan', color: '#EF6A5B' },
];

/** Nivel de la escala para una nota continua 0–5 (redondeo al entero más próximo). */
export function nivelDeNota(nota: number): Nivel {
  const i = Math.min(5, Math.max(0, Math.round(nota)));
  return ESCALA[i]!;
}

/**
 * Etiqueta para mostrar: la de la escala, salvo cuando la nota es ~0 pero SÍ hay olas.
 * Ahí "Plato" engañaría: se dice el motivo (demasiado grande para tu perfil, viento, etc.).
 */
export function etiquetaNota(nota: number, limitante: string | null | undefined, alturaRompiente: number, grande?: boolean): string {
  if (nota >= 0.5 || alturaRompiente < 0.25) return nivelDeNota(nota).etiqueta;
  switch (limitante) {
    case 'tamano':
      // Sin el dato (resúmenes antiguos en caché), se supone grande a partir de 1 m.
      return (grande ?? alturaRompiente >= 1) ? 'Grande para tu nivel' : 'Pequeño para tu nivel';
    case 'viento':
      return 'Revuelto';
    case 'direccion':
      return 'Dirección desfavorable';
    case 'periodo':
      return 'Mar de viento';
    case 'marea':
      return 'Marea desfavorable';
    default:
      return nivelDeNota(nota).etiqueta;
  }
}
