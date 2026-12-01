import { describe, expect, it } from 'vitest';
import {
  CONSENSO, FACTOR_VIENTO_3M_A_10M, MIN_PARES, calcularMetricas, comparaciones, conclusiones, errorCon, type ParVerificacion,
} from '../src/core/verificacion.ts';

const par = (o: Partial<ParVerificacion>): ParVerificacion => ({
  boyaId: 'b1', modelo: 'meteofrance_wave', diaPrevio: 1, valido: '2026-11-01T00:00Z',
  hs: null, tm: null, dir: null, vientoV: null, vientoD: null,
  obsHs: null, obsTm: null, obsDir: null, obsVientoV: null, obsVientoD: null,
  ...o,
});
const region = (id: string) => (id === 'b1' ? ('galicia' as const) : id === 'b2' ? ('canarias' as const) : undefined);

describe('errores', () => {
  it('lineal con signo y circular para direcciones', () => {
    expect(errorCon('altura', 1.2, 1)).toBeCloseTo(0.2);
    expect(errorCon('direccion', 350, 10)).toBe(-20);
    expect(errorCon('direccion', 10, 350)).toBe(20);
    expect(errorCon('direccionViento', 180, 0)).toBe(180);
  });
});

describe('comparaciones', () => {
  it('expande por variable, corrige el viento a 10 m y filtra direcciones sin señal', () => {
    const cs = comparaciones(
      [
        par({ hs: 1.1, tm: 8, dir: 300, obsHs: 1, obsTm: 7.5, obsDir: 290 }),
        par({ valido: '2026-11-01T03:00Z', hs: 0.3, dir: 90, obsHs: 0.3, obsDir: 180 }), // dirección con Hm0 < 0,5 m: no cuenta
        par({ modelo: 'icon_eu', vientoV: 20, vientoD: 200, obsVientoV: 10, obsVientoD: 190 }),
        par({ boyaId: 'desconocida', hs: 1, obsHs: 1 }),
      ],
      region,
    );
    expect(cs.filter((c) => c.variable === 'altura')).toHaveLength(2);
    expect(cs.filter((c) => c.variable === 'direccion')).toHaveLength(1);
    const v = cs.find((c) => c.variable === 'viento')!;
    expect(v.observado).toBeCloseTo(10 * FACTOR_VIENTO_3M_A_10M);
    expect(cs.some((c) => c.boyaId === 'desconocida')).toBe(false);
  });

  it('el consenso solo aparece con al menos dos modelos', () => {
    const t = '2026-11-01T03:00Z';
    const cs = comparaciones(
      [
        par({ valido: t, modelo: 'meteofrance_wave', hs: 1.0, obsHs: 1.2 }),
        par({ valido: t, modelo: 'ncep_gfswave016', hs: 1.4, obsHs: 1.2 }),
        par({ valido: t, modelo: 'ecmwf_wam', hs: 3, obsHs: 1.2 }), // ECMWF no entra en el consenso
        par({ valido: '2026-11-01T06:00Z', modelo: 'meteofrance_wave', hs: 1, obsHs: 1 }),
      ],
      region,
    );
    const consenso = cs.filter((c) => c.modelo === CONSENSO && c.variable === 'altura');
    expect(consenso).toHaveLength(1);
    expect(consenso[0]!.previsto).toBeCloseTo(1.2);
  });
});

describe('métricas', () => {
  // Modelo A: +0,2 m constante. Modelo B: error alterno ±0,3 m (sin sesgo).
  const pares: ParVerificacion[] = [];
  for (let i = 0; i < 40; i++) {
    const obs = 1 + (i % 5) * 0.2;
    const valido = new Date(Date.UTC(2026, 10, 1, i * 3)).toISOString().slice(0, 16) + 'Z';
    pares.push(par({ valido, modelo: 'meteofrance_wave', hs: obs + 0.2, obsHs: obs }));
    pares.push(par({ valido, modelo: 'ncep_gfswave016', hs: obs + (i % 2 ? 0.3 : -0.3), obsHs: obs }));
  }
  const ms = calcularMetricas(comparaciones(pares, region));
  const m = (modelo: string) => ms.find((x) => x.variable === 'altura' && x.modelo === modelo && x.region === 'galicia' && x.diaPrevio === 1)!;

  it('sesgo, MAE, RMSE y correlación', () => {
    expect(m('meteofrance_wave')).toMatchObject({ n: 40, sesgo: 0.2, mae: 0.2, rmse: 0.2, suficiente: true });
    expect(m('meteofrance_wave').r).toBeCloseTo(1, 5);
    expect(m('ncep_gfswave016').sesgo).toBeCloseTo(0, 5);
    expect(m('ncep_gfswave016').mae).toBeCloseTo(0.3, 5);
    expect(m('meteofrance_wave').sesgoRelativo).toBeCloseTo(0.2 / 1.4, 2);
  });

  it('agrega también "todas" las regiones y marca los grupos con pocos pares', () => {
    expect(ms.some((x) => x.region === 'todas' && x.modelo === 'meteofrance_wave')).toBe(true);
    const pocos = calcularMetricas(comparaciones(pares.slice(0, 10), region));
    expect(pocos.every((x) => x.n < MIN_PARES && !x.suficiente)).toBe(true);
  });

  it('conclusiones legibles', () => {
    const c = conclusiones(ms, (id) => ({ meteofrance_wave: 'MFWAM', ncep_gfswave016: 'GFS-Wave', consenso: 'Consenso' })[id] ?? id);
    const textos = c.filter((x) => x.region === 'galicia').map((x) => x.texto);
    expect(textos.some((t) => t.startsWith('MFWAM es el que mejor') || t.startsWith('Consenso es el que mejor'))).toBe(true);
    expect(textos).toContain('MFWAM sobrestima la altura un 14\u00a0%.');
  });
});
