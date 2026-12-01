import { describe, expect, it } from 'vitest';
import { resumenTexto } from '../src/core/resumen-texto.ts';
import type { MomentoWeb, ResumenSpotWeb } from '../src/core/web.ts';

const m = (nota: number, hora = 10, terral = false): MomentoWeb => ({
  tiempo: '', horaLocal: hora, nota, alturaRompiente: 1, confianza: 'alta', limitante: null,
  viento: terral ? { velocidad: 10, direccion: 180, tipo: 'offshore' } : null,
});
const spot = (nombre: string, hoy: number | null, manana: number | null, terral = false): ResumenSpotWeb => ({
  id: nombre, nombre, localidad: '', region: 'cantabrico', lat: 0, lon: 0, verificado: false, confianzaSpot: 'media',
  ahora: null, proximas: null, zonaHoraria: 'Europe/Madrid', agua: null, proximaMarea: null, dias: [],
  hoy: hoy === null ? null : { fecha: '2026-12-01', mejor: m(hoy), alturaMin: 0.8, alturaMax: 1.2 },
  manana: manana === null ? null : { fecha: '2026-12-02', mejor: m(manana, 9, terral), alturaMin: 1.0, alturaMax: 1.4 },
});

describe('frase de resumen', () => {
  it('plato hoy y mañana', () => {
    expect(resumenTexto([spot('A', 0.2, 0.1)], 'en Baleares')).toEqual({ titular: 'Plato el resto del día en Baleares.', detalle: 'Mañana, parecido: plato.' });
  });
  it('señala el mejor spot y la tendencia', () => {
    const r = resumenTexto([spot('Somo', 1.8, 3.9, true), spot('Laredo', 1.2, 2.0)], 'en el Cantábrico')!;
    expect(r.titular).toBe('Surfeable el resto del día: lo mejor, Somo a las 10 h.');
    expect(r.detalle).toBe('Mañana mejora: Somo, 1,0–1,4 m a las 9 h con terral.');
  });
  it('sin horas de luz hoy', () => {
    expect(resumenTexto([spot('A', null, 2)], 'en Canarias')!.titular).toBe('Se acabó la luz por hoy en Canarias.');
    expect(resumenTexto([], 'x')).toBeNull();
  });
});
