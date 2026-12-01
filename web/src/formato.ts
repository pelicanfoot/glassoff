import { cardinal } from '@core/angulos.ts';
import { MODELOS_OLEAJE, MODELOS_VIENTO } from '@core/openmeteo/modelos.ts';
import type { TipoViento } from '@core/valoracion/valoracion.ts';
import { NOMBRE_REGION, type Region } from '@core/spots.ts';

export { cardinal, NOMBRE_REGION, type Region };

export function num(x: number | null | undefined, dec = 1): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  return x.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

export const nudos = (kmh: number) => Math.round(kmh / 1.852);

export const TEXTO_VIENTO: Record<TipoViento, string> = {
  calma: 'Calma',
  offshore: 'Terral',
  cruzado: 'Cruzado',
  onshore: 'De mar',
};

/** Clase de color de estado para el tipo de viento (siempre acompañado de texto). */
export const COLOR_VIENTO: Record<TipoViento, string> = {
  calma: 'text-bien',
  offshore: 'text-bien',
  cruzado: 'text-medio',
  onshore: 'text-mal',
};

export function nombreModelo(id: string): string {
  return MODELOS_OLEAJE.find((m) => m.id === id)?.nombre ?? MODELOS_VIENTO.find((m) => m.id === id)?.nombre ?? id;
}

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function partes(fecha: string) {
  const [a, m, d] = fecha.split('-').map(Number) as [number, number, number];
  return { dow: new Date(Date.UTC(a, m - 1, d)).getUTCDay(), d, m };
}
export const diaCorto = (fecha: string) => `${DIAS[partes(fecha).dow]} ${partes(fecha).d}`;
export const diaLargo = (fecha: string) => {
  const p = partes(fecha);
  return `${DIAS_LARGOS[p.dow]} ${p.d} ${MESES[p.m - 1]}`;
};
export const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

export function horaLocal(iso: string, zona: string): string {
  return new Intl.DateTimeFormat('es-ES', { timeZone: zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

/**
 * Referencia corporal de la altura en rompiente (de pie en la tabla, ola de cara).
 * Orientativa: ayuda a imaginar la ola mejor que los metros.
 */
export function referenciaCorporal(m: number): string {
  if (m < 0.25) return 'Plato';
  if (m < 0.45) return 'Tobillos a rodillas';
  if (m < 0.7) return 'Rodillas a cintura';
  if (m < 0.95) return 'Cintura a pecho';
  if (m < 1.25) return 'Pecho a hombros';
  if (m < 1.6) return 'A la cabeza';
  if (m < 2.1) return 'Por encima de la cabeza';
  if (m < 2.8) return 'Más de una cabeza por encima';
  return 'Doble o más';
}

/** Rango orientativo de altura: de la ola media (−10 %) a las series (+20 %), redondeado a 0,1 m. */
export function rangoAltura(m: number): [number, number] {
  const r = (x: number) => Math.round(x * 10) / 10;
  return [r(Math.max(0, m * 0.9)), r(m * 1.2)];
}

export function textoRango(min: number, max: number): string {
  const [a] = rangoAltura(min);
  const [, b] = rangoAltura(max);
  return a === b ? num(a) : `${num(a)}–${num(b)}`;
}

/**
 * Enlace "Cómo llegar": Apple Maps en iPhone, iPad y Mac (abre la app con la ruta en coche);
 * Google Maps en el resto.
 */
export function urlComoLlegar(lat: number, lon: number, nombre: string): string {
  const apple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const destino = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  return apple
    ? `https://maps.apple.com/?daddr=${destino}&dirflg=d&q=${encodeURIComponent(nombre)}`
    : `https://www.google.com/maps/dir/?api=1&destination=${destino}&travelmode=driving`;
}
