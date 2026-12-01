import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { NIVELES } from '../src/core/niveles.ts';
import type { Serie } from '../src/core/openmeteo/parse.ts';
import { construirPrevision } from '../src/core/prevision.ts';
import { actualizar } from '../src/server/actualizar.ts';
import { BaseDeDatos } from '../src/server/db.ts';
import { generarEstatico } from '../src/server/estatico.ts';
import { ClienteOpenMeteo } from '../src/server/openmeteo-cliente.ts';
import { SPOT_PRUEBA, apiFalsa } from './ayudas.ts';

const BOYAS = [{ id: 'b', nombre: 'B', region: 'cantabrico' as const, red: 'REDEXT', portusId: 1, cmems: '1', lat: 43.6, lon: -2 }];
const AHORA = new Date('2026-12-01T10:00Z');
const leer = (dir: string, f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));

describe('publicación estática', () => {
  let db: BaseDeDatos;
  let dir: string;
  beforeAll(async () => {
    db = new BaseDeDatos(':memory:');
    await actualizar({ spots: [SPOT_PRUEBA], db, cliente: new ClienteOpenMeteo({ fetchImpl: apiFalsa().impl, esperar: async () => {}, pausaMs: 0 }), ahora: () => new Date('2026-12-01T06:00Z') });
    dir = mkdtempSync(join(tmpdir(), 'glassoff-estatico-'));
    generarEstatico({ db, spots: [SPOT_PRUEBA], boyas: BOYAS, salida: dir, ahora: AHORA });
  });

  it('genera todos los ficheros que lee la web', () => {
    for (const f of ['estado.json', 'boyas.json', 'fiabilidad.json', 'calibracion.json', 'series/prueba.json']) expect(existsSync(join(dir, f))).toBe(true);
    for (const n of NIVELES) expect(existsSync(join(dir, `resumen/${n.id}.json`))).toBe(true);
    expect(leer(dir, 'estado.json')).toMatchObject({ spots: 1, emitida: '2026-12-01T06:00:00.000Z' });
  });

  it('el resumen depende del nivel y trae las horas para refrescarse en el móvil', () => {
    const ini = leer(dir, 'resumen/iniciacion.json').resumen[0];
    const exp = leer(dir, 'resumen/experto.json').resumen[0];
    expect(ini.horas.length).toBeGreaterThan(10);
    expect(ini.ahora.nota).not.toBe(exp.ahora.nota);
  });

  it('las series publicadas reproducen la misma previsión que el servidor', () => {
    const s = leer(dir, 'series/prueba.json') as { oleaje: Record<string, Serie>; mar: Serie | null; viento: Record<string, Serie>; boya: { id: string } };
    const perfil = NIVELES[1].perfil;
    const enMovil = construirPrevision(SPOT_PRUEBA, { oleaje: new Map(Object.entries(s.oleaje)), mar: s.mar, viento: new Map(Object.entries(s.viento)) }, perfil, AHORA);
    const enServidor = construirPrevision(SPOT_PRUEBA, db.datosSpot('prueba')!.datos, perfil, AHORA);
    expect(enMovil.horas.map((h) => h.valoracion.nota)).toEqual(enServidor.horas.map((h) => h.valoracion.nota));
    expect(s.boya.id).toBe('b');
  });
});
