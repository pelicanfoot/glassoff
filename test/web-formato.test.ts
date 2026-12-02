import { describe, expect, it } from 'vitest';
import { diaCorto, diaLargo, hh, horaLocal, nudos, num, rangoAltura, referenciaCorporal, textoRango } from '../web/src/formato.ts';
import { fila } from '../web/src/paginas/Inicio.tsx';
import type { ResumenSpotWeb } from '../src/core/web.ts';

describe('formato de la web', () => {
  it('números con coma decimal y guion si no hay dato', () => {
    expect(num(1.25)).toBe('1,3');
    expect(num(12, 0)).toBe('12');
    expect(num(null)).toBe('–');
    expect(num(Number.NaN)).toBe('–');
    expect(nudos(18.52)).toBe(10);
  });

  it('referencia corporal por tramos', () => {
    expect(referenciaCorporal(0.1)).toBe('Plato');
    expect(referenciaCorporal(0.6)).toBe('Rodillas a cintura');
    expect(referenciaCorporal(0.9)).toBe('Cintura a pecho');
    expect(referenciaCorporal(1.4)).toBe('A la cabeza');
    expect(referenciaCorporal(3)).toBe('Doble o más');
  });

  it('rango: media −10 % a series +20 %, redondeado', () => {
    expect(rangoAltura(1)).toEqual([0.9, 1.2]);
    expect(textoRango(1, 1)).toBe('0,9–1,2');
    expect(textoRango(0.8, 1.5)).toBe('0,7–1,8');
    expect(textoRango(0, 0)).toBe('0,0');
  });

  it('fechas y horas en español y en la zona del spot', () => {
    expect(diaCorto('2026-12-01')).toBe('Mar 1');
    expect(diaLargo('2026-12-06')).toBe('domingo 6 dic');
    expect(hh(8)).toBe('08:00');
    expect(horaLocal('2026-12-01T13:00Z', 'Europe/Madrid')).toBe('14:00');
    expect(horaLocal('2026-12-01T13:00Z', 'Atlantic/Canary')).toBe('13:00');
  });
});

describe('filas de la lista de spots', () => {
  const m = (nota: number, h: number) => ({ tiempo: '2026-12-01T10:00Z', fecha: '2026-12-01', horaLocal: 11, deDia: true, nota, alturaRompiente: h, viento: null, confianza: 'alta' as const, limitante: null, grande: false });
  const s: ResumenSpotWeb = {
    id: 'x', nombre: 'X', localidad: 'X', region: 'cantabrico', lat: 43, lon: -2, verificado: false, confianzaSpot: 'media',
    ahora: m(2, 1), proximas: m(3, 1.1), zonaHoraria: 'Europe/Madrid', agua: 15, proximaMarea: null, dias: [], horas: [], mareas: [],
    hoy: { fecha: '2026-12-01', mejor: m(3.5, 1.2), alturaMin: 0.9, alturaMax: 1.3 },
    manana: null,
  };
  it('ahora usa las próximas horas; hoy y mañana su mejor hora y rango', () => {
    expect(fila(s, 'proximas')).toMatchObject({ m: { nota: 3 }, alturaMin: 1.1, alturaMax: 1.1 });
    expect(fila(s, 'hoy')).toMatchObject({ m: { nota: 3.5 }, alturaMin: 0.9, alturaMax: 1.3 });
    expect(fila(s, 'manana')).toMatchObject({ m: null, alturaMin: null });
  });
});
