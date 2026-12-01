import { describe, expect, it } from 'vitest';
import { proponerPesos, proponerPorSesiones } from '../src/core/calibracion.ts';
import type { ParVerificacion } from '../src/core/verificacion.ts';
import type { ResumenSesiones } from '../src/core/sesiones.ts';

/** 60 días cada 3 h en una boya: MFWAM casi perfecto, GFS-Wave −30 %, GWAM +40 %, ECMWF exacto. */
function pares(): ParVerificacion[] {
  const out: ParVerificacion[] = [];
  for (let i = 0; i < 60 * 8; i++) {
    const valido = new Date(Date.UTC(2026, 9, 1, i * 3)).toISOString().slice(0, 16) + 'Z';
    const obs = 1 + 0.5 * Math.sin(i / 7);
    const base = { boyaId: 'b', diaPrevio: 1, valido, tm: null, dir: null, vientoV: null, vientoD: null, obsHs: obs, obsTm: null, obsDir: null, obsVientoV: null, obsVientoD: null };
    out.push({ ...base, modelo: 'meteofrance_wave', hs: obs * 1.03 });
    out.push({ ...base, modelo: 'ncep_gfswave016', hs: obs * 0.7 });
    out.push({ ...base, modelo: 'dwd_gwam', hs: obs * 1.4 });
    out.push({ ...base, modelo: 'ecmwf_wam', hs: obs });
  }
  return out;
}

describe('calibración de pesos', () => {
  const props = proponerPesos(pares(), () => 'galicia');
  const g = props.find((p) => p.region === 'galicia')!;

  it('da más peso al que más acierta y lo evalúa fuera de la muestra de ajuste', () => {
    expect(g.ponderado.pesos['meteofrance_wave']!).toBeGreaterThan(g.ponderado.pesos['ncep_gfswave016']!);
    expect(g.ponderado.pesos['meteofrance_wave']!).toBeGreaterThan(g.ponderado.pesos['dwd_gwam']!);
    expect(g.nAjuste).toBeGreaterThan(g.nEvaluacion);
    expect(g.ponderado.mae).toBeLessThan(g.actual.mae);
    expect(g.mejora).toBeGreaterThan(0);
    expect(g.conEcmwf.mae).toBeLessThanOrEqual(g.ponderado.mae);
  });

  it('incluye el total "todas" y no propone nada sin datos', () => {
    expect(props.some((p) => p.region === 'todas')).toBe(true);
    expect(proponerPesos([], () => 'galicia')).toEqual([]);
  });
});

describe('calibración por sesiones', () => {
  const r = (comparables: number, ratioAltura: number | null): ResumenSesiones => ({
    n: comparables, comparables, sesgoNota: 0, maeNota: 0, ratioAltura, aciertoViento: null, porSpot: [],
  });
  it('pide más sesiones si hay pocas', () => {
    expect(proponerPorSesiones(r(3, 1.3))).toMatchObject({ factorRompiente: null, faltan: 7 });
  });
  it('propone un factor solo si la diferencia es apreciable', () => {
    expect(proponerPorSesiones(r(12, 1.3)).factorRompiente).toBe(1.3);
    expect(proponerPorSesiones(r(12, 1.05)).factorRompiente).toBeNull();
  });
});
