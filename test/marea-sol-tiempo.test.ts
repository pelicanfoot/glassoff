import { describe, expect, it } from 'vitest';
import { estadoMarea, extremosMarea } from '../src/core/marea.ts';
import { salidaPuestaSol } from '../src/core/sol.ts';
import { aLocal, etiquetaDia } from '../src/core/tiempo.ts';

/** Marea semidiurna sintética: amplitud 1,5 m, periodo 12,42 h. */
const tiempos = Array.from({ length: 48 }, (_, i) => new Date(Date.UTC(2026, 11, 1, i)).toISOString().slice(0, 16) + 'Z');
const niveles = tiempos.map((_, i) => 1.5 * Math.cos((2 * Math.PI * i) / 12.42));

describe('marea', () => {
  it('marea relativa: 1 en pleamar, 0 en bajamar', () => {
    expect(estadoMarea(niveles, 12)!.relativa).toBeGreaterThan(0.95); // ~pleamar
    expect(estadoMarea(niveles, 6)!.relativa).toBeLessThan(0.05); // ~bajamar
    expect(estadoMarea(niveles, 3)!.tendencia).toBe('bajando');
    expect(estadoMarea(niveles, 9)!.tendencia).toBe('subiendo');
  });

  it('Mediterráneo: sin marea significativa → null', () => {
    const plano = niveles.map((n) => n * 0.08);
    expect(estadoMarea(plano, 10)).toBeNull();
  });

  it('extremos interpolados a la hora correcta', () => {
    const ex = extremosMarea(tiempos, niveles);
    const pleamar = ex.find((e) => e.tipo === 'pleamar')!;
    // Primera pleamar interior en t = 12,42 h → 12:25 UTC
    expect(pleamar.tiempo).toBe('2026-12-01T12:25Z');
    expect(pleamar.nivel).toBeCloseTo(1.5, 1);
    expect(ex.filter((e) => e.tipo === 'bajamar').length).toBeGreaterThanOrEqual(3);
  });
});

describe('sol', () => {
  it('Donostia, 1 de diciembre: sale ~08:20 y se pone ~17:35 hora local (referencia: tablas del IGN/AEMET)', () => {
    const s = salidaPuestaSol(new Date('2026-12-01T12:00Z'), 43.32, -1.98)!;
    const salida = aLocal(s.salida, 'Europe/Madrid');
    const puesta = aLocal(s.puesta, 'Europe/Madrid');
    expect(salida.hora * 60 + salida.minuto).toBeGreaterThan(8 * 60 + 10);
    expect(salida.hora * 60 + salida.minuto).toBeLessThan(8 * 60 + 30);
    expect(puesta.hora * 60 + puesta.minuto).toBeGreaterThan(17 * 60 + 25);
    expect(puesta.hora * 60 + puesta.minuto).toBeLessThan(17 * 60 + 45);
  });
});

describe('zonas horarias', () => {
  it('península UTC+1 y Canarias UTC+0 en invierno; +2/+1 en verano', () => {
    expect(aLocal('2026-12-01T10:00Z', 'Europe/Madrid').hora).toBe(11);
    expect(aLocal('2026-12-01T10:00Z', 'Atlantic/Canary').hora).toBe(10);
    expect(aLocal('2026-07-01T10:00Z', 'Europe/Madrid').hora).toBe(12);
    expect(aLocal('2026-07-01T10:00Z', 'Atlantic/Canary').hora).toBe(11);
  });

  it('cambio de hora de octubre (25 oct 2026) sin horas duplicadas en la fecha', () => {
    expect(aLocal('2026-10-25T00:30Z', 'Europe/Madrid')).toMatchObject({ fecha: '2026-10-25', hora: 2 });
    expect(aLocal('2026-10-25T01:30Z', 'Europe/Madrid')).toMatchObject({ fecha: '2026-10-25', hora: 2 });
  });

  it('etiquetas de día en español', () => {
    expect(etiquetaDia('2026-12-01')).toBe('mar 1');
  });
});
