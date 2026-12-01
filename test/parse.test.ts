import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODELOS_OLEAJE, MODELO_MAR, VARIABLES_VIENTO } from '../src/core/openmeteo/modelos.ts';
import { ErrorOpenMeteo, horaUtc, parsearRespuesta } from '../src/core/openmeteo/parse.ts';

const fixture = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8'));
const MF = MODELOS_OLEAJE.find((m) => m.id === 'meteofrance_wave')!;

describe('parseo Open-Meteo', () => {
  it('marine, un modelo, dos puntos (variables sin sufijo, respuesta en lista)', () => {
    const r = parsearRespuesta(fixture('marine-meteofrance-2puntos.json'), [MF.id], MF.variables);
    expect(r.ubicaciones).toHaveLength(2);
    const s = r.ubicaciones[0]!.get('meteofrance_wave')!;
    expect(s.tiempos[0]).toBe('2026-12-01T00:00Z');
    expect(s.tiempos).toHaveLength(24);
    expect(s.valores['swell_wave_height']!.every((v) => v === null || v >= 0)).toBe(true);
    expect(s.celda.lat).toBeCloseTo(43.35, 0);
    expect(r.anomalias.filter((a) => a.tipo !== 'sin-datos')).toEqual([]);
  });

  it('marine con un solo punto (respuesta objeto, no lista)', () => {
    const r = parsearRespuesta(fixture('marine-currents-1punto.json'), [MODELO_MAR.id], MODELO_MAR.variables);
    expect(r.ubicaciones).toHaveLength(1);
    const s = r.ubicaciones[0]!.get(MODELO_MAR.id)!;
    expect(s.tiempos).toHaveLength(48);
    expect(s.valores['sea_level_height_msl']!.some((v) => v !== null)).toBe(true);
  });

  it('forecast multi-modelo: sufijos y modelos fuera de dominio', () => {
    const modelos = ['meteofrance_arome_france_hd', 'meteofrance_arome_france', 'icon_eu', 'ecmwf_ifs'];
    const r = parsearRespuesta(fixture('forecast-viento-2puntos.json'), modelos, VARIABLES_VIENTO);
    // Zurriola: AROME cubre. Cádiz (36.2 N, -6.1): AROME no cubre → no aparece, y se registra.
    expect(r.ubicaciones[0]!.has('meteofrance_arome_france_hd')).toBe(true);
    expect(r.ubicaciones[1]!.has('meteofrance_arome_france_hd')).toBe(false);
    expect(r.ubicaciones[1]!.has('icon_eu')).toBe(true);
    expect(r.anomalias.some((a) => a.ubicacion === 1 && a.modelo === 'meteofrance_arome_france_hd')).toBe(true);
  });

  it('descarta valores fuera de rango físico y lo registra', () => {
    const json = {
      latitude: 43, longitude: -2, utc_offset_seconds: 0,
      hourly: { time: ['2026-12-01T00:00', '2026-12-01T01:00'], wave_height: [1.2, 99], wave_direction: [400, 300] },
    };
    const r = parsearRespuesta(json, ['x'], ['wave_height', 'wave_direction']);
    const s = r.ubicaciones[0]!.get('x')!;
    expect(s.valores['wave_height']).toEqual([1.2, null]);
    expect(s.valores['wave_direction']).toEqual([null, 300]);
    expect(r.anomalias.filter((a) => a.tipo === 'fuera-de-rango')).toHaveLength(2);
  });

  it('modelo con todo a null no se incluye', () => {
    const json = { latitude: 43, longitude: -2, hourly: { time: ['2026-12-01T00:00'], wave_height: [null] } };
    const r = parsearRespuesta(json, ['x'], ['wave_height']);
    expect(r.ubicaciones[0]!.size).toBe(0);
    expect(r.anomalias[0]!.tipo).toBe('sin-datos');
  });

  it('errores de la API y respuestas raras', () => {
    expect(() => parsearRespuesta({ error: true, reason: 'Cannot initialize' }, ['x'], [])).toThrow(ErrorOpenMeteo);
    expect(() => parsearRespuesta({ foo: 1 }, ['x'], [])).toThrow(ErrorOpenMeteo);
    expect(() =>
      parsearRespuesta({ latitude: 1, longitude: 1, utc_offset_seconds: 3600, hourly: { time: [] } }, ['x'], []),
    ).toThrow(/UTC/);
  });

  it('normaliza horas a UTC con Z', () => {
    expect(horaUtc('2026-12-01T05:00')).toBe('2026-12-01T05:00Z');
    expect(horaUtc('2026-12-01T05:00Z')).toBe('2026-12-01T05:00Z');
  });
});
