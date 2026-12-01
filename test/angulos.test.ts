import { describe, expect, it } from 'vitest';
import {
  cardinal, centroDeArco, dentroDeArco, destino, diferencia, distanciaAlArco, distanciaKm, mediaDirecciones, normalizar, rumbo,
} from '../src/core/angulos.ts';

describe('ángulos', () => {
  it('normaliza y calcula diferencias mínimas', () => {
    expect(normalizar(-10)).toBe(350);
    expect(normalizar(720)).toBe(0);
    expect(diferencia(350, 10)).toBe(20);
    expect(diferencia(0, 180)).toBe(180);
  });

  it('arcos que cruzan el norte', () => {
    expect(dentroDeArco(0, 290, 20)).toBe(true);
    expect(dentroDeArco(300, 290, 20)).toBe(true);
    expect(dentroDeArco(30, 290, 20)).toBe(false);
    expect(distanciaAlArco(30, 290, 20)).toBe(10);
    expect(distanciaAlArco(270, 290, 20)).toBe(20);
    expect(centroDeArco(290, 20)).toBe(335);
  });

  it('geodesia básica', () => {
    const a = { lat: 43.3, lon: -2 };
    const b = destino(a, 0, 3);
    expect(distanciaKm(a, b)).toBeCloseTo(3, 3);
    expect(rumbo(a, b)).toBeCloseTo(0, 3);
    const c = destino(a, 135, 5);
    expect(rumbo(a, c)).toBeCloseTo(135, 0);
  });

  it('media vectorial de direcciones', () => {
    const m = mediaDirecciones([350, 10])!;
    expect(diferencia(m.media, 0)).toBeLessThan(1e-9);
    expect(m.R).toBeCloseTo(Math.cos((10 * Math.PI) / 180), 6);
    expect(mediaDirecciones([0, 180])!.R).toBeCloseTo(0, 9);
  });

  it('puntos cardinales en español', () => {
    expect(cardinal(0)).toBe('N');
    expect(cardinal(225)).toBe('SO');
    expect(cardinal(292)).toBe('ONO');
  });
});
