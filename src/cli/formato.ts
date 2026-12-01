/** Formato de la salida por consola (tablas alineadas, colores ANSI si es una terminal). */
import { cardinal, normalizar } from '../core/angulos.ts';
import { ESCALA, nivelDeNota } from '../core/valoracion/escala.ts';

export const usarColor = process.stdout.isTTY && !process.env.NO_COLOR;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function colorFondo(texto: string, hex: string): string {
  if (!usarColor) return texto;
  const [r, g, b] = rgb(hex);
  return `\x1b[48;2;${r};${g};${b}m\x1b[38;2;20;20;20m${texto}\x1b[0m`;
}
export const negrita = (t: string) => (usarColor ? `\x1b[1m${t}\x1b[0m` : t);
export const tenue = (t: string) => (usarColor ? `\x1b[2m${t}\x1b[0m` : t);
export const amarillo = (t: string) => (usarColor ? `\x1b[33m${t}\x1b[0m` : t);
export const rojo = (t: string) => (usarColor ? `\x1b[31m${t}\x1b[0m` : t);
export const verde = (t: string) => (usarColor ? `\x1b[32m${t}\x1b[0m` : t);

/** Número con coma decimal. */
export function num(x: number | null | undefined, dec = 1): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  return x.toFixed(dec).replace('.', ',');
}

const FLECHAS = ['↓', '↙', '←', '↖', '↑', '↗', '→', '↘'];
/** Flecha que indica hacia dónde VA (la dirección de origen + 180°). */
export function flecha(desde: number | null): string {
  if (desde === null) return ' ';
  return FLECHAS[Math.round(normalizar(desde) / 45) % 8]!;
}

export function direccion(d: number | null): string {
  return d === null ? '–' : `${flecha(d)}${cardinal(d)}`;
}

export const nudos = (kmh: number) => kmh / 1.852;

export function notaColor(nota: number, ancho = 3): string {
  return colorFondo(` ${num(nota).padStart(ancho)} `, nivelDeNota(nota).color);
}

/** Longitud visible (sin secuencias ANSI). */
export function visible(s: string): number {
  // eslint-disable-next-line no-control-regex
  return [...s.replace(/\x1b\[[0-9;]*m/g, '')].length;
}
export function pad(s: string, n: number, derecha = false): string {
  const relleno = ' '.repeat(Math.max(0, n - visible(s)));
  return derecha ? relleno + s : s + relleno;
}

export function tabla(cabecera: string[], filas: string[][], alinearDerecha: boolean[] = []): string {
  const anchos = cabecera.map((c, i) => Math.max(visible(c), ...filas.map((f) => visible(f[i] ?? ''))));
  const linea = (cs: string[]) => cs.map((c, i) => pad(c, anchos[i]!, alinearDerecha[i])).join('  ');
  return [negrita(linea(cabecera)), ...filas.map(linea)].join('\n');
}

export function leyenda(): string {
  return ESCALA.map((n) => `${colorFondo(` ${n.valor} `, n.color)} ${n.etiqueta}`).join('  ');
}
