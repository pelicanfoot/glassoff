import { describe, expect, it } from 'vitest';
import { crearApi } from '../src/server/api.ts';
import { BaseDeDatos } from '../src/server/db.ts';
import { ClienteOpenMeteo } from '../src/server/openmeteo-cliente.ts';
import { actualizarVerificacion, descargarPrevisionesBoyas } from '../src/server/verificacion.ts';
import { SPOT_PRUEBA } from './ayudas.ts';

const BOYAS = [
  { id: 'norte', nombre: 'Norte', region: 'galicia' as const, red: 'REDEXT', portusId: 1, cmems: '1', lat: 43.5, lon: -9.2 },
  { id: 'canaria', nombre: 'Canaria', region: 'canarias' as const, red: 'REDEXT', portusId: 2, cmems: '2', lat: 28.2, lon: -15.8 },
];
const AHORA = new Date('2026-11-03T00:00Z');

/** Open-Meteo falso: 2 días pasados, valores = 1 + díaPrevio/10; AROME no cubre Canarias. */
function apiFalsa() {
  const urls: string[] = [];
  const impl = (async (entrada: string | URL | Request) => {
    const url = new URL(String(entrada));
    urls.push(url.toString());
    const lats = url.searchParams.get('latitude')!.split(',').map(Number);
    const modelo = url.searchParams.get('models')!;
    if (modelo.startsWith('meteofrance_arome') && lats.some((l) => l < 36)) {
      return new Response(JSON.stringify({ error: true, reason: 'No data is available for this location' }), { status: 400 });
    }
    const vars = url.searchParams.get('hourly')!.split(',');
    const time = Array.from({ length: 72 }, (_, i) => new Date(Date.UTC(2026, 10, 1, i)).toISOString().slice(0, 16));
    const ubic = lats.map((lat) => {
      const hourly: Record<string, unknown> = { time };
      for (const v of vars) {
        const d = Number(/previous_day(\d)/.exec(v)?.[1] ?? 0);
        hourly[v] = time.map(() => (v.includes('direction') ? 300 : 1 + d / 10));
      }
      return { latitude: lat, longitude: 0, utc_offset_seconds: 0, hourly };
    });
    return new Response(JSON.stringify(ubic.length === 1 ? ubic[0] : ubic), { status: 200 });
  }) as typeof fetch;
  return { impl, urls };
}

describe('previsiones en puntos de boya', () => {
  it('descarga todos los horizontes cada 3 h y solo hasta ahora', async () => {
    const api = apiFalsa();
    const cliente = new ClienteOpenMeteo({ fetchImpl: api.impl, esperar: async () => {}, pausaMs: 0 });
    const r = await descargarPrevisionesBoyas(cliente, BOYAS, { diasPasados: 2, ahora: AHORA });
    expect(r.errores).toEqual([]);
    const mf = r.filas.filter((f) => f.modelo === 'meteofrance_wave' && f.boyaId === 'norte');
    expect(new Set(mf.map((f) => f.diaPrevio))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]));
    expect(mf.every((f) => Number(f.valido.slice(11, 13)) % 3 === 0 && f.valido <= '2026-11-03T00:00Z')).toBe(true);
    expect(mf.find((f) => f.diaPrevio === 3)!.hs).toBeCloseTo(1.3);
    expect(new URL(api.urls[0]!).searchParams.get('past_days')).toBe('2');
  });

  it('modelos regionales: si la petición conjunta falla, pide boya a boya y omite las que no cubre', async () => {
    const api = apiFalsa();
    const cliente = new ClienteOpenMeteo({ fetchImpl: api.impl, esperar: async () => {}, pausaMs: 0 });
    const r = await descargarPrevisionesBoyas(cliente, BOYAS, { diasPasados: 2, ahora: AHORA });
    const arome = r.filas.filter((f) => f.modelo === 'meteofrance_arome_france_hd');
    expect(arome.length).toBeGreaterThan(0);
    expect(arome.every((f) => f.boyaId === 'norte')).toBe(true);
    expect(r.filas.some((f) => f.modelo === 'icon_eu' && f.boyaId === 'canaria')).toBe(true);
  });

  it('se guarda sin duplicar y /api/fiabilidad devuelve métricas y conclusiones', async () => {
    const db = new BaseDeDatos(':memory:');
    const cliente = () => new ClienteOpenMeteo({ fetchImpl: apiFalsa().impl, esperar: async () => {}, pausaMs: 0 });
    const a = await actualizarVerificacion(db, cliente(), BOYAS, { diasPasados: 2, ahora: AHORA });
    await actualizarVerificacion(db, cliente(), BOYAS, { diasPasados: 2, ahora: AHORA });
    const n = (db.db.prepare('SELECT COUNT(*) AS n FROM prevision_boya').get() as { n: number }).n;
    expect(n).toBe(a.guardadas);

    // Observaciones: altura 1,0 m cada 3 h → el horizonte 0 tiene sesgo +0,0 y el 5, +0,5
    const obs = Array.from({ length: 16 }, (_, i) => ({
      boyaId: 'norte', tiempo: new Date(Date.UTC(2026, 10, 1, i * 3)).toISOString().slice(0, 16) + 'Z',
      alturaSignificativa: 1, periodoPico: 10, periodoMedio: 1, direccionMedia: 300, vientoVelocidad: 10, vientoDireccion: 300,
    }));
    db.guardarObservaciones(obs, 'prueba', AHORA);
    const app = crearApi({ db, spots: [SPOT_PRUEBA], boyas: BOYAS, ahora: () => AHORA });
    const j = (await (await app.request('/api/fiabilidad?dias=5')).json()) as {
      boyas: number; metricas: Array<{ variable: string; modelo: string; diaPrevio: number; region: string; sesgo: number; n: number }>;
    };
    expect(j.boyas).toBe(1);
    const m = (dia: number) => j.metricas.find((x) => x.variable === 'altura' && x.modelo === 'meteofrance_wave' && x.diaPrevio === dia && x.region === 'galicia')!;
    expect(m(0).sesgo).toBeCloseTo(0);
    expect(m(5).sesgo).toBeCloseTo(0.5);
    expect(m(5).n).toBe(16);
    expect(j.metricas.some((x) => x.modelo === 'consenso')).toBe(true);
  });
});
