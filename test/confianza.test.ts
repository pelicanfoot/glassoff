import { describe, expect, it } from 'vitest';
import { calcularConfianza } from '../src/core/confianza.ts';

describe('confianza', () => {
  it('modelos de acuerdo y horizonte corto → alta', () => {
    const c = calcularConfianza({ alturasTotales: [1.2, 1.25, 1.18, 1.22], notasPorModeloOleaje: [3.4, 3.5, 3.3], notasPorModeloViento: [3.4, 3.2, 3.5], horizonteHoras: 6 });
    expect(c.nivel).toBe('alta');
    expect(c.motivo).toBe('los modelos coinciden');
  });

  it('modelos de oleaje muy dispares → baja, y se explica', () => {
    const c = calcularConfianza({ alturasTotales: [0.6, 1.8, 1.1, 2.2], notasPorModeloOleaje: [1, 4, 2.5], notasPorModeloViento: [3, 3.1], horizonteHoras: 24 });
    expect(c.nivel).toBe('baja');
    expect(c.motivo).toMatch(/discrepan/);
  });

  it('discrepancia de viento se detecta aunque el oleaje coincida', () => {
    const c = calcularConfianza({ alturasTotales: [1, 1, 1.02], notasPorModeloOleaje: [3, 3, 3], notasPorModeloViento: [4.5, 1, 3], horizonteHoras: 12 });
    expect(c.nivel).not.toBe('alta');
    expect(c.motivo).toBe('los modelos de viento discrepan');
  });

  it('la confianza baja con el horizonte', () => {
    const e = { alturasTotales: [1, 1.05, 1.1], notasPorModeloOleaje: [3, 3.1, 3.2], notasPorModeloViento: [3, 3.1] };
    const cerca = calcularConfianza({ ...e, horizonteHoras: 3 });
    const lejos = calcularConfianza({ ...e, horizonteHoras: 160 });
    expect(lejos.valor).toBeLessThan(cerca.valor);
  });

  it('con un solo modelo nunca es alta', () => {
    const c = calcularConfianza({ alturasTotales: [1], notasPorModeloOleaje: [3], notasPorModeloViento: [], horizonteHoras: 1 });
    expect(c.nivel).not.toBe('alta');
    expect(c.motivo).toMatch(/solo hay un modelo/);
  });
});
