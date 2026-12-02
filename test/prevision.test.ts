import { describe, expect, it } from 'vitest';
import type { Serie } from '../src/core/openmeteo/parse.ts';
import { PERFIL_POR_DEFECTO } from '../src/core/perfil.ts';
import { consensoComponentes, consensoViento, construirPrevision, type DatosSpot } from '../src/core/prevision.ts';
import { SPOT_PRUEBA, horasApi } from './ayudas.ts';

const N = 48;
const tiempos = horasApi(N).map((t) => `${t}Z`);
const cte = (v: number | null) => Array.from({ length: N }, () => v);

function oleaje(modelo: string, h: number, t: number, dir: number, extra: Record<string, (number | null)[]> = {}): Serie {
  return {
    modelo,
    celda: { lat: 43.37, lon: -1.96 },
    tiempos,
    valores: {
      wave_height: cte(h), wave_period: cte(t - 2), wave_direction: cte(dir),
      swell_wave_height: cte(h), swell_wave_period: cte(t), swell_wave_direction: cte(dir),
      ...extra,
    },
  };
}
function viento(modelo: string, v: number, dir: number, n = N): Serie {
  return {
    modelo,
    celda: { lat: 43.35, lon: -1.97 },
    tiempos,
    valores: {
      wind_speed_10m: Array.from({ length: N }, (_, i) => (i < n ? v : null)),
      wind_direction_10m: Array.from({ length: N }, (_, i) => (i < n ? dir : null)),
      wind_gusts_10m: Array.from({ length: N }, (_, i) => (i < n ? v * 1.4 : null)),
    },
  };
}
const mar: Serie = {
  modelo: 'meteofrance_currents',
  celda: { lat: 43.37, lon: -1.96 },
  tiempos,
  valores: {
    sea_level_height_msl: tiempos.map((_, i) => 1.4 * Math.cos((2 * Math.PI * i) / 12.42)),
    sea_surface_temperature: cte(15.5),
  },
};

const datosBase = (): DatosSpot => ({
  oleaje: new Map([
    ['meteofrance_wave', oleaje('meteofrance_wave', 1.0, 12, 320)],
    ['ncep_gfswave016', oleaje('ncep_gfswave016', 1.1, 12, 315)],
    ['dwd_gwam', oleaje('dwd_gwam', 0.95, 11, 325)],
    ['ecmwf_wam', { ...oleaje('ecmwf_wam', 1.05, 12, 320), valores: { wave_height: cte(1.05), wave_period: cte(9), wave_direction: cte(320) } }],
  ]),
  mar,
  viento: new Map([
    ['meteofrance_arome_france_hd', viento('meteofrance_arome_france_hd', 10, 180, 30)],
    ['icon_eu', viento('icon_eu', 12, 190)],
    ['ecmwf_ifs', viento('ecmwf_ifs', 9, 170)],
  ]),
});

const AHORA = new Date('2026-12-01T00:00Z');

describe('consenso', () => {
  it('componentes: media energética; un modelo con H = 0 reduce la altura pero no arrastra el periodo', () => {
    const r = consensoComponentes([
      { peso: 1, componentes: [{ tipo: 'swell-2', altura: 0.4, periodo: 8, direccion: 300 }] },
      { peso: 1, componentes: [{ tipo: 'swell-2', altura: 0, periodo: 1, direccion: 90 }] },
    ]);
    expect(r[0]!.altura).toBeCloseTo(Math.sqrt(0.16 / 2), 6);
    expect(r[0]!.periodo).toBe(8);
    expect(r[0]!.direccion).toBeCloseTo(300, 6);
  });

  it('componentes insignificantes se descartan', () => {
    expect(consensoComponentes([{ peso: 1, componentes: [{ tipo: 'swell-2', altura: 0.05, periodo: 6, direccion: 0 }] }])).toEqual([]);
  });

  it('viento: media vectorial de la dirección a través del norte', () => {
    const v = consensoViento([
      { peso: 1, viento: { velocidad: 10, direccion: 350, rachas: 15 } },
      { peso: 1, viento: { velocidad: 10, direccion: 10, rachas: null } },
    ])!;
    expect(Math.min(v.direccion, 360 - v.direccion)).toBeLessThan(1e-6);
    expect(v.velocidad).toBe(10);
    expect(v.rachas).toBe(15);
  });
});

describe('construirPrevision', () => {
  it('genera horas, días, mareas y notas por modelo', () => {
    const p = construirPrevision(SPOT_PRUEBA, datosBase(), PERFIL_POR_DEFECTO, AHORA);
    expect(p.horas).toHaveLength(N);
    expect(p.avisos).toEqual([]);
    const h = p.horas[10]!;
    expect(h.local.hora).toBe(11); // UTC+1
    expect(h.porModeloOleaje.map((x) => x.modelo)).toEqual(['meteofrance_wave', 'ncep_gfswave016', 'dwd_gwam', 'ecmwf_wam']);
    expect(h.porModeloOleaje.find((x) => x.modelo === 'ecmwf_wam')!.separaSwell).toBe(false);
    expect(h.porModeloViento).toHaveLength(3);
    expect(h.viento!.velocidad).toBeGreaterThan(9);
    expect(h.valoracion.viento!.tipo).toBe('offshore');
    expect(h.confianza.nivel).toBe('alta');
    expect(h.temperaturaAgua).toBe(15.5);
    expect(p.mareas.length).toBeGreaterThanOrEqual(6);
    expect(p.dias[0]!.mejor!.esDeDia).toBe(true);
    expect(p.dias[0]!.mejor!.valoracion.nota).toBeGreaterThan(3);
  });

  it('el resumen del día ignora las horas que ya han pasado', () => {
    const d = datosBase();
    // Viento onshore fuerte a partir de las 12:00 UTC del día 1: la mañana es buena, la tarde mala.
    const v = d.viento.get('icon_eu')!;
    v.valores['wind_direction_10m'] = v.valores['wind_direction_10m']!.map((x, i) => (i >= 12 ? 0 : x));
    v.valores['wind_speed_10m'] = v.valores['wind_speed_10m']!.map((x, i) => (i >= 12 ? 40 : x));
    d.viento = new Map([['icon_eu', v]]);
    const manana = construirPrevision(SPOT_PRUEBA, d, PERFIL_POR_DEFECTO, AHORA).dias[0]!;
    const tarde = construirPrevision(SPOT_PRUEBA, d, PERFIL_POR_DEFECTO, new Date('2026-12-01T14:30Z')).dias[0]!;
    expect(Date.parse(manana.mejor!.tiempo)).toBeLessThan(Date.parse('2026-12-01T12:00Z'));
    expect(Date.parse(tarde.mejor!.tiempo)).toBeGreaterThanOrEqual(Date.parse('2026-12-01T13:30Z'));
    expect(tarde.mejor!.valoracion.nota).toBeLessThan(manana.mejor!.valoracion.nota);
  });

  it('cuando AROME deja de tener datos, el consenso sigue con el resto', () => {
    const p = construirPrevision(SPOT_PRUEBA, datosBase(), PERFIL_POR_DEFECTO, AHORA);
    expect(p.horas[20]!.porModeloViento).toHaveLength(3);
    expect(p.horas[40]!.porModeloViento).toHaveLength(2);
    expect(p.horas[40]!.viento).not.toBeNull();
  });

  it('modelos que discrepan → confianza baja', () => {
    const d = datosBase();
    d.oleaje.set('ncep_gfswave016', oleaje('ncep_gfswave016', 2.6, 14, 300));
    const p = construirPrevision(SPOT_PRUEBA, d, PERFIL_POR_DEFECTO, AHORA);
    expect(p.horas[10]!.confianza.nivel).toBe('baja');
  });

  it('avisa si la celda del modelo está lejos y si no hay viento', () => {
    const d = datosBase();
    d.oleaje.get('dwd_gwam')!.celda = { lat: 43.6, lon: -1.9 };
    d.viento.clear();
    const p = construirPrevision(SPOT_PRUEBA, d, PERFIL_POR_DEFECTO, AHORA);
    expect(p.avisos.some((a) => a.includes('dwd_gwam'))).toBe(true);
    expect(p.avisos).toContain('sin datos de viento');
    expect(p.horas[10]!.valoracion.motivo).toContain('sin dato de viento');
  });

  it('Canarias: horas locales en Atlantic/Canary', () => {
    const p = construirPrevision({ ...SPOT_PRUEBA, zonaHoraria: 'Atlantic/Canary' }, datosBase(), PERFIL_POR_DEFECTO, AHORA);
    expect(p.horas[10]!.local.hora).toBe(10);
  });

  it('sin oleaje → previsión vacía con aviso', () => {
    const p = construirPrevision(SPOT_PRUEBA, { oleaje: new Map(), mar: null, viento: new Map() }, PERFIL_POR_DEFECTO, AHORA);
    expect(p.horas).toEqual([]);
    expect(p.avisos).toContain('sin datos de oleaje');
  });
});

describe('calibración aplicada', () => {
  it('la altura total del consenso es la media ponderada de los cuatro modelos de la región', async () => {
    const { CALIBRACION } = await import('../src/core/calibracion-aplicada.ts');
    const d = datosBase();
    // ECMWF WAM bastante más alto que el resto: la calibración debe subir la altura.
    d.oleaje.set('ecmwf_wam', { ...oleaje('ecmwf_wam', 2.0, 12, 320), valores: { wave_height: cte(2.0), wave_period: cte(9), wave_direction: cte(320) } });
    const p = construirPrevision(SPOT_PRUEBA, d, PERFIL_POR_DEFECTO, AHORA);
    const w = CALIBRACION[SPOT_PRUEBA.region].pesosAltura;
    const esperado = (w.meteofrance_wave! * 1.0 + w.ncep_gfswave016! * 1.1 + w.dwd_gwam! * 0.95 + w.ecmwf_wam! * 2.0) / (w.meteofrance_wave! + w.ncep_gfswave016! + w.dwd_gwam! + w.ecmwf_wam!);
    const total = Math.sqrt(p.horas[0]!.componentes.reduce((s, c) => s + c.altura ** 2, 0));
    expect(total).toBeCloseTo(esperado, 2);
  });
});
