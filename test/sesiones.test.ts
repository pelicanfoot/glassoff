import { beforeAll, describe, expect, it } from 'vitest';
import { resumirSesiones, type SesionComparada } from '../src/core/sesiones.ts';
import { actualizar } from '../src/server/actualizar.ts';
import { crearApi } from '../src/server/api.ts';
import { BaseDeDatos } from '../src/server/db.ts';
import { ClienteOpenMeteo } from '../src/server/openmeteo-cliente.ts';
import { SPOT_PRUEBA, apiFalsa } from './ayudas.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();

describe('resumen de sesiones', () => {
  const s = (notaReal: number, tamano: string, prev: { nota: number; altura: number; viento: 'offshore' | 'onshore' } | null, viento: 'terral' | 'de-mar' | null = null): SesionComparada => ({
    id: 1, spotId: 'a', inicio: '2026-12-01T10:00:00.000Z', duracionMin: 90, notaReal, tamano, viento, comentario: '', creada: '',
    previsto: prev ? { emitida: '', nota: prev.nota, notaMax: prev.nota, alturaRompiente: prev.altura, vientoTipo: prev.viento, limitante: null } : null,
  });
  it('sesgo y error de la nota, relación de altura y acierto del viento', () => {
    const r = resumirSesiones([
      s(3, 'cintura-pecho', { nota: 4, altura: 0.85, viento: 'offshore' }, 'terral'),
      s(2, 'cabeza', { nota: 2, altura: 1.0, viento: 'offshore' }, 'de-mar'),
      s(4, 'cintura-pecho', null),
    ]);
    expect(r).toMatchObject({ n: 3, comparables: 2, sesgoNota: 0.5, maeNota: 0.5, aciertoViento: 0.5 });
    expect(r.ratioAltura).toBeCloseTo((1 + 1.4) / 2, 2);
    expect(r.porSpot[0]).toMatchObject({ spotId: 'a', n: 2, sesgoNota: 0.5 });
  });
  it('sin sesiones comparables no inventa cifras', () => {
    expect(resumirSesiones([s(3, 'cabeza', null)])).toMatchObject({ comparables: 0, sesgoNota: null, ratioAltura: null });
  });
});

describe('API de sesiones', () => {
  let db: BaseDeDatos;
  const AHORA = () => new Date('2026-12-01T18:00Z');
  beforeAll(async () => {
    db = new BaseDeDatos(':memory:');
    const api = apiFalsa();
    // Descarga "emitida" a las 06:00 UTC del 1 de diciembre
    await actualizar({ spots: [SPOT_PRUEBA], db, cliente: new ClienteOpenMeteo({ fetchImpl: api.impl, esperar: async () => {}, pausaMs: 0 }), ahora: () => new Date('2026-12-01T06:00Z') });
  });
  const app = () => crearApi({ db, spots: [SPOT_PRUEBA], boyas: [], ahora: AHORA });
  const nueva = (o: object = {}) => ({ spotId: 'prueba', inicio: '2026-12-01T10:15:00Z', duracionMin: 90, notaReal: 3, tamano: 'cintura-pecho', viento: 'terral', comentario: 'bien', ...o });
  const post = (cuerpo: object) => app().request('/api/sesiones', { method: 'POST', body: JSON.stringify(cuerpo), headers: { 'content-type': 'application/json' } });

  it('crea una sesión y la compara con la previsión emitida antes', async () => {
    const r = await post(nueva());
    expect(r.status).toBe(201);
    const j = await json(r);
    expect(j.id).toBeGreaterThan(0);
    expect(j.previsto.emitida).toBe('2026-12-01T06:00:00.000Z');
    expect(j.previsto.nota).toBeGreaterThanOrEqual(0);
  });

  it('sin previsión anterior a la sesión → previsto null', async () => {
    const j = await json(await post(nueva({ inicio: '2026-11-30T10:00:00Z' })));
    expect(j.previsto).toBeNull();
  });

  it('valida los datos', async () => {
    expect((await post(nueva({ notaReal: 7 }))).status).toBe(400);
    expect((await post(nueva({ tamano: 'enorme' }))).status).toBe(400);
    expect((await post(nueva({ spotId: 'nada' }))).status).toBe(404);
    expect((await post(nueva({ inicio: '2026-12-03T10:00:00Z' }))).status).toBe(400);
  });

  it('lista con resumen y borra', async () => {
    const j = await json(await app().request('/api/sesiones'));
    expect(j.sesiones.length).toBe(2);
    expect(j.resumen).toMatchObject({ n: 2, comparables: 1 });
    expect((await app().request(`/api/sesiones/${j.sesiones[0].id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await app().request('/api/sesiones/9999', { method: 'DELETE' })).status).toBe(404);
  });
});
