import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { actualizarBoyas, descargarBoyas, parsearNetcdfBoya, urlFicheroBoya } from '../src/server/boyas.ts';
import { crearApi } from '../src/server/api.ts';
import { BaseDeDatos } from '../src/server/db.ts';
import { SPOT_PRUEBA } from './ayudas.ts';

/** Fichero real de Copernicus (boya Villano-Sisargas, 1 dic 2026). */
const NC = new Uint8Array(readFileSync(new URL('./fixtures/boya-villano-6200083.nc', import.meta.url)));
const VILLANO = { id: 'villano-sisargas', nombre: 'Villano-Sisargas', region: 'galicia' as const, red: 'REDEXT', portusId: 2246, cmems: '6200083', lat: 43.5, lon: -9.21 };
const SILLEIRO = { ...VILLANO, id: 'cabo-silleiro', nombre: 'Cabo Silleiro', cmems: '6200084' };

describe('NetCDF de boyas (Copernicus In Situ)', () => {
  it('lee la serie horaria con QC bueno y unidades métricas', async () => {
    const filas = await parsearNetcdfBoya(NC, 'villano-sisargas');
    expect(filas.length).toBeGreaterThan(10);
    const ultima = filas.at(-1)!;
    expect(ultima.tiempo).toBe('2026-12-01T13:00Z');
    expect(ultima.alturaSignificativa).toBe(3.28);
    expect(ultima.periodoPico).toBe(12.5);
    expect(ultima.direccionMedia).toBe(278);
    // 9,38 m/s → 33,8 km/h; viento a −3 m fusionado en el mismo instante
    expect(ultima.vientoVelocidad).toBeCloseTo(33.8, 1);
    expect(filas.every((f) => f.alturaSignificativa === null || f.alturaSignificativa < 20)).toBe(true);
    // ordenadas y sin instantes repetidos
    expect(new Set(filas.map((f) => f.tiempo)).size).toBe(filas.length);
  });

  it('construye la URL diaria', () => {
    expect(urlFicheroBoya('6200083', new Date('2026-12-01T10:00Z'))).toMatch(/latest\/20261201\/IR_TS_MO_6200083_20261201\.nc$/);
  });

  it('descarga: una boya sin fichero no es un error', async () => {
    const fetchFalso = (async (url: string | URL | Request) =>
      String(url).includes('6200083') ? new Response(NC, { status: 200 }) : new Response('', { status: 404 })) as typeof fetch;
    const r = await descargarBoyas([VILLANO, SILLEIRO], { fetchImpl: fetchFalso, ahora: new Date('2026-12-01T15:00Z') });
    expect(r.sinDatos).toEqual(['cabo-silleiro']);
    expect(r.errores).toEqual([]);
    expect(r.filas.length).toBeGreaterThan(10);
  });

  it('guarda en SQLite sin duplicar y la API devuelve la última observación', async () => {
    const db = new BaseDeDatos(':memory:');
    const fetchFalso = (async () => new Response(NC, { status: 200 })) as typeof fetch;
    const ahora = new Date('2026-12-01T15:00Z');
    const a = await actualizarBoyas(db, [VILLANO], { fetchImpl: fetchFalso, ahora });
    await actualizarBoyas(db, [VILLANO], { fetchImpl: fetchFalso, ahora }); // misma descarga dos veces
    const n = (db.db.prepare('SELECT COUNT(*) AS n FROM observaciones_boya').get() as { n: number }).n;
    expect(n).toBe(a.guardadas / 2); // hoy y ayer devuelven el mismo fichero en el falso: se fusionan
    expect(db.ultimaObservacion('villano-sisargas')!.tiempo).toBe('2026-12-01T13:00Z');
    expect(db.ultimaObservacion('villano-sisargas', new Date('2026-12-02T00:00Z'))).toBeNull();

    const api = crearApi({
      db,
      spots: [SPOT_PRUEBA],
      boyas: [VILLANO],
      ultimaObservacion: async (b) => db.ultimaObservacion(b.id),
    });
    const j = (await (await api.request('/api/boyas/villano-sisargas')).json()) as { observacion: { alturaSignificativa: number; fuente: string } };
    expect(j.observacion.alturaSignificativa).toBe(3.28);
    expect(j.observacion.fuente).toMatch(/Puertos del Estado/);
  });
});
