import { describe, expect, it } from 'vitest';
import { distanciaKm } from '../src/core/angulos.ts';
import { MODELOS_OLEAJE } from '../src/core/openmeteo/modelos.ts';
import { actualizar } from '../src/server/actualizar.ts';
import { BaseDeDatos } from '../src/server/db.ts';
import { ClienteOpenMeteo, construirUrl, estimarLlamadas } from '../src/server/openmeteo-cliente.ts';
import { SPOT_PRUEBA, horasApi } from './ayudas.ts';

const sinEspera = async () => {};

/** Simula Open-Meteo: devuelve datos para todos los puntos y variables pedidos. */
function apiFalsa(opts: { nulosSiLatMenorQue?: Record<string, number>; fallos?: number } = {}) {
  let fallos = opts.fallos ?? 0;
  const urls: string[] = [];
  const impl = (async (entrada: string | URL | Request) => {
    const url = new URL(String(entrada));
    urls.push(url.toString());
    if (fallos > 0) {
      fallos--;
      return new Response('Too many requests', { status: 429 });
    }
    const lats = url.searchParams.get('latitude')!.split(',').map(Number);
    const lons = url.searchParams.get('longitude')!.split(',').map(Number);
    const vars = url.searchParams.get('hourly')!.split(',');
    const modelos = url.searchParams.get('models')!.split(',');
    const time = horasApi(24);
    const ubic = lats.map((lat, i) => {
      const hourly: Record<string, unknown> = { time };
      for (const m of modelos) {
        const nulo = opts.nulosSiLatMenorQue?.[m] !== undefined && lat < opts.nulosSiLatMenorQue[m]!;
        for (const v of vars) {
          const k = modelos.length === 1 ? v : `${v}_${m}`;
          hourly[k] = time.map(() => (nulo ? null : v.includes('direction') ? 320 : v.includes('period') ? 11 : 1));
        }
      }
      return { latitude: lat, longitude: lons[i], utc_offset_seconds: 0, hourly };
    });
    return new Response(JSON.stringify(ubic.length === 1 ? ubic[0] : ubic), { status: 200 });
  }) as typeof fetch;
  return { impl, urls };
}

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

  it('poda: guarda las últimas 48 h y una ejecución por día antes', () => {
    const db = new BaseDeDatos(':memory:');
    const crear = (iso: string) => {
      const id = db.crearEjecucion(new Date(iso));
      db.cerrarEjecucion(id, { fin: new Date(iso), estado: 'ok', spots: 0, peticiones: 0, llamadasEstimadas: 0, resumen: '' });
    };
    ['2026-11-25T00:00Z', '2026-11-25T06:00Z', '2026-11-25T12:00Z', '2026-11-30T00:00Z', '2026-11-30T06:00Z'].forEach(crear);
    expect(db.podar(new Date('2026-12-01T12:00Z'))).toBe(2);
    expect(db.ejecuciones().map((e) => e.inicio.slice(0, 13))).toEqual(['2026-11-30T06', '2026-11-30T00', '2026-11-25T00']);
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
