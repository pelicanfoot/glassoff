import { beforeAll, describe, expect, it } from 'vitest';
import { crearApi, leerPerfil } from '../src/server/api.ts';
import { actualizar } from '../src/server/actualizar.ts';
import { BaseDeDatos } from '../src/server/db.ts';
import { ClienteOpenMeteo } from '../src/server/openmeteo-cliente.ts';
import type { PrevisionSpotWeb, ResumenSpotWeb } from '../src/core/web.ts';
import { SPOT_PRUEBA, apiFalsa } from './ayudas.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();

const BOYAS = [{ id: 'bilbao-vizcaya', nombre: 'Bilbao-Vizcaya', region: 'cantabrico' as const, red: 'REDEXT', portusId: 2136, cmems: '6200024', lat: 43.63, lon: -3.03 }];
const AHORA = () => new Date('2026-12-01T10:00Z');
const SEGUNDO = { ...SPOT_PRUEBA, id: 'segundo', nombre: 'Segundo', consulta: { lat: 43.36, lon: -1.9 } };

let db: BaseDeDatos;
beforeAll(async () => {
  db = new BaseDeDatos(':memory:');
  const api = apiFalsa();
  await actualizar({ spots: [SPOT_PRUEBA, SEGUNDO], db, cliente: new ClienteOpenMeteo({ fetchImpl: api.impl, esperar: async () => {}, pausaMs: 0 }) });
});

const app = () => crearApi({ db, spots: [SPOT_PRUEBA, SEGUNDO], boyas: BOYAS, ahora: AHORA });

describe('perfil en la query', () => {
  it('por defecto, con coma decimal y errores', () => {
    expect(leerPerfil(undefined, undefined)).toEqual({ alturaMin: 0.5, alturaMax: 1.3 });
    expect(leerPerfil('1', '2,5')).toEqual({ alturaMin: 1, alturaMax: 2.5 });
    expect(() => leerPerfil('2', '1')).toThrow();
    expect(() => leerPerfil('x', '1')).toThrow();
  });
});

describe('API', () => {
  it('GET /api/estado', async () => {
    const r = await app().request('/api/estado');
    expect(r.status).toBe(200);
    const j = await json(r);
    expect(j.spots).toBe(2);
    expect(j.ultimaDescarga.estado).toBe('ok');
    expect(j.creditos[0]).toMatch(/Open-Meteo/);
  });

  it('GET /api/spots', async () => {
    const j = (await (await app().request('/api/spots')).json()) as Array<{ id: string }>;
    expect(j.map((s) => s.id)).toEqual(['prueba', 'segundo']);
  });

  it('GET /api/resumen devuelve un resumen por spot', async () => {
    const r = await app().request('/api/resumen');
    expect(r.status).toBe(200);
    const j = (await r.json()) as { resumen: ResumenSpotWeb[]; perfil: unknown; generado: string };
    expect(j.resumen).toHaveLength(2);
    expect(j.perfil).toEqual({ alturaMin: 0.5, alturaMax: 1.3 });
    expect(j.generado).toBe('2026-12-01T10:00:00.000Z');
    const s = j.resumen[0]!;
    expect(s.ahora).not.toBeNull();
    expect(s.hoy?.fecha).toBe('2026-12-01');
  });

  it('el perfil cambia la nota', async () => {
    const pequeno = (await (await app().request('/api/resumen?min=0.3&max=0.6')).json()) as { resumen: ResumenSpotWeb[] };
    const grande = (await (await app().request('/api/resumen?min=2&max=4')).json()) as { resumen: ResumenSpotWeb[] };
    expect(pequeno.resumen[0]!.ahora!.nota).not.toBe(grande.resumen[0]!.ahora!.nota);
  });

  it('perfil no válido → 400', async () => {
    const r = await app().request('/api/resumen?min=3&max=1');
    expect(r.status).toBe(400);
    expect((await json(r)).error).toMatch(/Perfil/);
  });

  it('GET /api/spots/:id/prevision', async () => {
    const r = await app().request('/api/spots/prueba/prevision?min=0.5&max=1.3');
    expect(r.status).toBe(200);
    const j = (await r.json()) as PrevisionSpotWeb & { perfil: unknown };
    expect(j.spot.id).toBe('prueba');
    expect(j.horas.length).toBeGreaterThan(0);
    expect(j.horas[0]!.modelosOleaje.length).toBe(4);
    expect(j.boya?.id).toBe('bilbao-vizcaya');
  });

  it('spot inexistente → 404', async () => {
    expect((await app().request('/api/spots/nada/prevision')).status).toBe(404);
  });

  it('sin datos → 503 con mensaje', async () => {
    const vacia = crearApi({ db: new BaseDeDatos(':memory:'), spots: [SPOT_PRUEBA], boyas: [], ahora: AHORA });
    const r = await vacia.request('/api/resumen');
    expect(r.status).toBe(503);
    expect((await json(r)).error).toMatch(/actualizar/);
  });

  it('boyas: sin fuente configurada devuelve null y el motivo', async () => {
    const j = await json(await app().request('/api/boyas/bilbao-vizcaya'));
    expect(j.observacion).toBeNull();
    expect(j.motivo).toMatch(/no configurada/);
    expect((await app().request('/api/boyas/nada')).status).toBe(404);
  });
});
