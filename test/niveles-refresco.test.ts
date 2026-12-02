import { describe, expect, it } from 'vitest';
import { NIVELES, nivel, nivelMasCercano } from '../src/core/niveles.ts';
import { refrescarResumen, type MomentoWeb, type ResumenSpotWeb } from '../src/core/web.ts';

describe('niveles de "Tus olas"', () => {
  it('cinco niveles con rangos crecientes', () => {
    expect(NIVELES.map((n) => n.id)).toEqual(['iniciacion', 'principiante', 'intermedio', 'avanzado', 'experto']);
    expect(nivel('nada').id).toBe('principiante');
  });
  it('migra un rango libre al nivel más parecido', () => {
    expect(nivelMasCercano({ alturaMin: 0.3, alturaMax: 0.9 })).toBe('iniciacion');
    expect(nivelMasCercano({ alturaMin: 1, alturaMax: 2 })).toBe('intermedio');
    expect(nivelMasCercano({ alturaMin: 2, alturaMax: 5 })).toBe('experto');
  });
});

describe('refresco del resumen en el móvil', () => {
  const m = (iso: string, fecha: string, hora: number, nota: number, deDia = true): MomentoWeb => ({
    tiempo: iso, fecha, horaLocal: hora, deDia, nota, alturaRompiente: 1, viento: null, confianza: 'alta', limitante: null, grande: false,
  });
  const horas = [
    m('2026-12-01T09:00Z', '2026-12-01', 10, 2),
    m('2026-12-01T12:00Z', '2026-12-01', 13, 4),
    m('2026-12-01T15:00Z', '2026-12-01', 16, 3),
    m('2026-12-01T21:00Z', '2026-12-01', 22, 1, false),
    m('2026-12-02T09:00Z', '2026-12-02', 10, 5),
  ];
  const base: ResumenSpotWeb = {
    id: 'x', nombre: 'X', localidad: '', region: 'cantabrico', lat: 0, lon: 0, verificado: false, confianzaSpot: 'media',
    ahora: horas[0]!, proximas: horas[1]!, zonaHoraria: 'Europe/Madrid', agua: 15,
    hoy: { fecha: '2026-12-01', mejor: horas[1]!, alturaMin: 1, alturaMax: 1 },
    manana: { fecha: '2026-12-02', mejor: horas[4]!, alturaMin: 1, alturaMax: 1 },
    proximaMarea: { tipo: 'pleamar', tiempo: '2026-12-01T10:00Z' },
    mareas: [{ tipo: 'pleamar', tiempo: '2026-12-01T10:00Z' }, { tipo: 'bajamar', tiempo: '2026-12-01T16:20Z' }],
    dias: [
      { fecha: '2026-12-01', alturaMin: 1, alturaMax: 1, nota: 4, tramos: [{ nota: 2, vientoDireccion: null, vientoTipo: null }, { nota: 4, vientoDireccion: null, vientoTipo: null }, { nota: 3, vientoDireccion: null, vientoTipo: null }] },
      { fecha: '2026-12-02', alturaMin: 1, alturaMax: 1, nota: 5, tramos: [{ nota: 5, vientoDireccion: null, vientoTipo: null }, { nota: 5, vientoDireccion: null, vientoTipo: null }, { nota: 5, vientoDireccion: null, vientoTipo: null }] },
    ],
    horas,
  };

  it('a las 15:30 UTC: hora actual, próximas horas, marea y mejor de hoy sin horas pasadas', () => {
    const r = refrescarResumen(base, new Date('2026-12-01T15:30Z'), '2026-12-01');
    expect(r.ahora!.tiempo).toBe('2026-12-01T15:00Z');
    expect(r.proximas!.nota).toBe(3);
    expect(r.proximaMarea!.tipo).toBe('bajamar');
    expect(r.hoy!.mejor!.tiempo).toBe('2026-12-01T15:00Z');
  });

  it('pasada la medianoche, mañana pasa a ser hoy y la tira empieza en el nuevo día', () => {
    const r = refrescarResumen(base, new Date('2026-12-02T07:00Z'), '2026-12-02');
    expect(r.hoy!.fecha).toBe('2026-12-02');
    expect(r.manana).toBeNull();
    expect(r.dias[0]!.fecha).toBe('2026-12-02');
  });
});
