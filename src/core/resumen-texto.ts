/**
 * Frase de resumen para un grupo de spots (una región o tus favoritos), al estilo de un
 * parte escrito: qué tal el resto del día y hacia dónde va mañana. Generada a partir de
 * las notas, sin plantillas de terceros.
 */
import type { ResumenSpotWeb } from './web.ts';

export interface TextoResumen {
  titular: string;
  detalle: string;
}

function categoria(nota: number): string {
  if (nota < 0.5) return 'Plato';
  if (nota < 1.5) return 'Poca cosa';
  if (nota < 2.5) return 'Surfeable';
  if (nota < 3.5) return 'Buenas condiciones';
  return 'Muy buenas condiciones';
}

const num = (x: number) => x.toFixed(1).replace('.', ',');
const rango = (a: number, b: number) => (Math.abs(b - a) < 0.1 ? `${num(a)} m` : `${num(a)}–${num(b)} m`);

/** @param ambito por ejemplo "en el Cantábrico" o "en tus favoritos" */
export function resumenTexto(spots: ResumenSpotWeb[], ambito: string): TextoResumen | null {
  const conHoy = spots.filter((s) => s.hoy?.mejor);
  const conManana = spots.filter((s) => s.manana?.mejor);
  if (!conHoy.length && !conManana.length) return null;

  const mejorHoy = conHoy.reduce<ResumenSpotWeb | null>((m, s) => (!m || s.hoy!.mejor!.nota > m.hoy!.mejor!.nota ? s : m), null);
  const mejorManana = conManana.reduce<ResumenSpotWeb | null>((m, s) => (!m || s.manana!.mejor!.nota > m.manana!.mejor!.nota ? s : m), null);

  let titular: string;
  if (!mejorHoy) titular = `Se acabó la luz por hoy ${ambito}.`;
  else {
    const n = mejorHoy.hoy!.mejor!.nota;
    const c = categoria(n);
    titular =
      n < 0.5
        ? `${c} el resto del día ${ambito}.`
        : `${c} el resto del día: lo mejor, ${mejorHoy.nombre} a las ${mejorHoy.hoy!.mejor!.horaLocal} h.`;
  }

  let detalle = '';
  if (mejorManana) {
    const nM = mejorManana.manana!.mejor!.nota;
    const nH = mejorHoy?.hoy?.mejor?.nota ?? 0;
    const d = mejorManana.manana!;
    const tendencia = nM - nH >= 0.7 ? 'Mañana mejora' : nH - nM >= 0.7 ? 'Mañana empeora' : 'Mañana, parecido';
    detalle =
      nM < 0.5
        ? `${tendencia}: plato.`
        : `${tendencia}: ${mejorManana.nombre}, ${rango(d.alturaMin ?? d.mejor!.alturaRompiente, d.alturaMax ?? d.mejor!.alturaRompiente)} a las ${d.mejor!.horaLocal} h${d.mejor!.viento?.tipo === 'offshore' ? ' con terral' : ''}.`;
  }
  return { titular, detalle };
}
