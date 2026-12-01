import { describe, expect, it } from 'vitest';
import { distanciaKm } from '../src/core/angulos.ts';
import { MODELOS_OLEAJE } from '../src/core/openmeteo/modelos.ts';
import { actualizar } from '../src/server/actualizar.ts';
import { BaseDeDatos } from '../src/server/db.ts';
import { ClienteOpenMeteo, construirUrl, estimarLlamadas } from '../src/server/openmeteo-cliente.ts';
import { SPOT_PRUEBA, apiFalsa } from './ayudas.ts';

const sinEspera = async () => {};

describe('cliente Open-Meteo', () => {
  it('construye la URL con UTC, celdas de mar y km/h', () => {
    const u = new URL(construirUrl({ url: 'https://x/v1/marine', puntos: [{ lat: 43.1, lon: -2 }, { lat: 36, lon: -6.5 }], modelos: ['a'], variables: ['wave_height'] }));
    expect(u.searchParams.get('latitude')).toBe('43.1000,36.0000');
    expect(u.searchParams.get('timezone')).toBe('GMT');
    expect(u.searchParams.get('cell_selection')).toBe('sea');
    expect(u.searchParams.get('forecast_days')).toBe('8');
  });

  it('estima llamadas: >10 variables cuentan como varias, una por punto', () => {
    expect(estimarLlamadas({ url: '', puntos: [{ lat: 0, lon: 0 }], modelos: ['a'], variables: Array(12).fill('v') })).toBeCloseTo(1.2);
    expect(estimarLlamadas({ url: '', puntos: Array(10).fill({ lat: 0, lon: 0 }), modelos: ['a', 'b', 'c'], variables: ['x', 'y', 'z'] })).toBe(10);
  });

  it('reintenta ante 429 y acaba devolviendo datos', async () => {
    const api = apiFalsa({ fallos: 2 });
    const c = new ClienteOpenMeteo({ fetchImpl: api.impl, esperar: sinEspera });
    const r = await c.pedir({ url: 'https://x/v1/marine', puntos: [{ lat: 43, lon: -2 }], modelos: ['m'], variables: ['wave_height'] });
    expect(r.ubicaciones[0]!.get('m')).toBeDefined();
    expect(c.peticiones).toBe(3);
  });

  it('se rinde tras agotar los reintentos', async () => {
    const api = apiFalsa({ fallos: 10 });
    const c = new ClienteOpenMeteo({ fetchImpl: api.impl, esperar: sinEspera, reintentos: 2 });
    await expect(c.pedir({ url: 'https://x/v1/marine', puntos: [{ lat: 43, lon: -2 }], modelos: ['m'], variables: ['v'] })).rejects.toThrow(/3 intentos/);
  });
});

describe('base de datos', () => {
  it('guarda y recupera series de la última ejecución', () => {
    const db = new BaseDeDatos(':memory:');
    const id = db.crearEjecucion(new Date('2026-12-01T06:00Z'));
    db.guardarSerie(id, 'prueba', 'oleaje', { lat: 43, lon: -2 }, { modelo: 'meteofrance_wave', celda: { lat: 43.04, lon: -2 }, tiempos: ['2026-12-01T00:00Z'], valores: { wave_height: [1.2] } });
    db.cerrarEjecucion(id, { fin: new Date('2026-12-01T06:01Z'), estado: 'ok', spots: 1, peticiones: 1, llamadasEstimadas: 1, resumen: '' });
    const r = db.datosSpot('prueba')!;
    expect(r.ejecucion.id).toBe(id);
    expect(r.datos.oleaje.get('meteofrance_wave')!.valores['wave_height']).toEqual([1.2]);
    expect(db.datosSpot('otro')).toBeNull();
  });

  it('poda: guarda las últimas 48 h y nunca borra la última descarga correcta', () => {
    const db = new BaseDeDatos(':memory:');
    const crear = (iso: string, estado: 'ok' | 'error' = 'ok') => {
      const id = db.crearEjecucion(new Date(iso));
      db.cerrarEjecucion(id, { fin: new Date(iso), estado, spots: 0, peticiones: 0, llamadasEstimadas: 0, resumen: '' });
    };
    ['2026-11-25T00:00Z', '2026-11-25T06:00Z', '2026-11-30T00:00Z', '2026-11-30T06:00Z'].forEach((t) => crear(t));
    expect(db.podar(new Date('2026-12-01T12:00Z'))).toBe(2);
    expect(db.ejecuciones().map((e) => e.inicio.slice(0, 13))).toEqual(['2026-11-30T06', '2026-11-30T00']);
    // Job parado una semana: se conserva la última correcta aunque tenga más de 48 h.
    expect(db.podar(new Date('2026-12-09T12:00Z'))).toBe(1);
    expect(db.ejecuciones().map((e) => e.inicio.slice(0, 13))).toEqual(['2026-11-30T06']);
  });

  it('poda la verificación de más de 90 días', () => {
    const db = new BaseDeDatos(':memory:');
    const fila = (valido: string) => ({ boyaId: 'b', modelo: 'm', diaPrevio: 1, valido, hs: 1, tm: null, dir: null, vientoV: null, vientoD: null });
    db.guardarPrevisionesBoya([fila('2026-08-01T00:00Z'), fila('2026-11-30T00:00Z')]);
    db.podar(new Date('2026-12-01T12:00Z'));
    db.compactar();
    const n = (db.db.prepare('SELECT COUNT(*) AS n FROM prevision_boya').get() as { n: number }).n;
    expect(n).toBe(1);
  });
});

describe('job de actualización', () => {
  it('descarga todo, agrupa puntos repetidos y guarda', async () => {
    const api = apiFalsa();
    const db = new BaseDeDatos(':memory:');
    const gemelo = { ...SPOT_PRUEBA, id: 'gemelo' };
    const r = await actualizar({ spots: [SPOT_PRUEBA, gemelo], db, cliente: new ClienteOpenMeteo({ fetchImpl: api.impl, esperar: sinEspera, pausaMs: 0 }) });
    expect(r.estado).toBe('ok');
    expect(api.urls).toHaveLength(MODELOS_OLEAJE.length + 2); // 4 oleaje + mar + viento
    expect(new URL(api.urls[0]!).searchParams.get('latitude')!.split(',')).toHaveLength(1); // punto deduplicado
    const d = db.datosSpot('gemelo')!.datos;
    expect(d.oleaje.size).toBe(4);
    expect(d.mar).not.toBeNull();
    expect(d.viento.size).toBe(7);
  });

  it('si un modelo no tiene datos en el punto, lo desplaza mar adentro y lo registra', async () => {
    // GFS-Wave sin datos a menos de 43,37 N; el punto de consulta está en 43,353 → +3 km al norte ≈ 43,380.
    const api = apiFalsa({ nulosSiLatMenorQue: { ncep_gfswave016: 43.37 } });
    const db = new BaseDeDatos(':memory:');
    const r = await actualizar({ spots: [SPOT_PRUEBA], db, cliente: new ClienteOpenMeteo({ fetchImpl: api.impl, esperar: sinEspera, pausaMs: 0 }) });
    expect(r.estado).toBe('ok');
    expect(r.desplazados).toEqual(['prueba']);
    const inc = db.incidencias(r.ejecucionId, 'prueba');
    expect(inc.some((i) => i.tipo === 'punto-desplazado' && i.modelo === 'ncep_gfswave016')).toBe(true);
    const fila = db.db.prepare(`SELECT consulta_lat, consulta_lon FROM series WHERE modelo = 'ncep_gfswave016'`).get() as { consulta_lat: number; consulta_lon: number };
    expect(distanciaKm(SPOT_PRUEBA.consulta, { lat: fila.consulta_lat, lon: fila.consulta_lon })).toBeCloseTo(3, 1);
  });

  it('sin oleaje en ningún punto → estado error', async () => {
    const todos = Object.fromEntries(MODELOS_OLEAJE.map((m) => [m.id, 90]));
    const api = apiFalsa({ nulosSiLatMenorQue: todos });
    const db = new BaseDeDatos(':memory:');
    const r = await actualizar({ spots: [SPOT_PRUEBA], db, cliente: new ClienteOpenMeteo({ fetchImpl: api.impl, esperar: sinEspera, pausaMs: 0 }) });
    expect(r.estado).toBe('error');
    expect(r.sinOleaje).toEqual(['prueba']);
  });
});
