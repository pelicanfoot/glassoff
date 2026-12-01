/**
 * Persistencia en SQLite (módulo integrado `node:sqlite`, sin dependencias nativas).
 * SQL sencillo y portable para migrar a Cloudflare D1 en la fase 4.
 *
 * Modelo de datos
 * · ejecuciones — cada descarga (job de actualización).
 * · series      — serie horaria de un modelo para un spot en una ejecución (JSON comprimido con gzip).
 *                 Guarda la fecha de emisión (la de la ejecución): imprescindible para verificar en la fase 3.
 * · incidencias — puntos sin datos, desplazamientos del punto de consulta, valores descartados...
 *
 * Política de retención (podar): se guardan todas las ejecuciones de las últimas 48 h y,
 * de las anteriores, la primera ejecución correcta de cada día UTC (para la verificación).
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Fuente } from '../core/openmeteo/modelos.ts';
import type { Serie } from '../core/openmeteo/parse.ts';
import type { DatosSpot } from '../core/prevision.ts';
import type { FilaObservacion } from './boyas.ts';

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS ejecuciones (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  inicio             TEXT NOT NULL,
  fin                TEXT,
  estado             TEXT NOT NULL CHECK (estado IN ('en-curso','ok','parcial','error')),
  spots              INTEGER NOT NULL DEFAULT 0,
  peticiones         INTEGER NOT NULL DEFAULT 0,
  llamadas_estimadas REAL    NOT NULL DEFAULT 0,
  resumen            TEXT
);
CREATE TABLE IF NOT EXISTS series (
  ejecucion_id INTEGER NOT NULL REFERENCES ejecuciones(id) ON DELETE CASCADE,
  spot_id      TEXT NOT NULL,
  fuente       TEXT NOT NULL CHECK (fuente IN ('oleaje','mar','viento')),
  modelo       TEXT NOT NULL,
  consulta_lat REAL NOT NULL,
  consulta_lon REAL NOT NULL,
  celda_lat    REAL NOT NULL,
  celda_lon    REAL NOT NULL,
  desde        TEXT NOT NULL,
  hasta        TEXT NOT NULL,
  datos        BLOB NOT NULL,
  PRIMARY KEY (ejecucion_id, spot_id, fuente, modelo)
);
CREATE INDEX IF NOT EXISTS series_spot ON series (spot_id, ejecucion_id);
CREATE TABLE IF NOT EXISTS observaciones_boya (
  boya_id   TEXT NOT NULL,
  tiempo    TEXT NOT NULL,
  hs        REAL,
  tp        REAL,
  dir       REAL,
  viento_v  REAL,
  viento_d  REAL,
  fuente    TEXT NOT NULL,
  guardado  TEXT NOT NULL,
  PRIMARY KEY (boya_id, tiempo)
);
CREATE TABLE IF NOT EXISTS incidencias (
  ejecucion_id INTEGER NOT NULL REFERENCES ejecuciones(id) ON DELETE CASCADE,
  spot_id      TEXT,
  fuente       TEXT,
  modelo       TEXT,
  tipo         TEXT NOT NULL,
  detalle      TEXT
);
`;

export interface Ejecucion {
  id: number;
  inicio: string;
  fin: string | null;
  estado: 'en-curso' | 'ok' | 'parcial' | 'error';
  spots: number;
  peticiones: number;
  llamadas_estimadas: number;
  resumen: string | null;
}

export interface Incidencia {
  spotId: string | null;
  fuente: Fuente | null;
  modelo: string | null;
  tipo: string;
  detalle: string;
}

export class BaseDeDatos {
  readonly db: DatabaseSync;

  constructor(ruta: string) {
    if (ruta !== ':memory:') mkdirSync(dirname(ruta), { recursive: true });
    this.db = new DatabaseSync(ruta);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.db.exec(ESQUEMA);
  }

  cerrar(): void {
    this.db.close();
  }

  crearEjecucion(inicio: Date): number {
    const r = this.db.prepare(`INSERT INTO ejecuciones (inicio, estado) VALUES (?, 'en-curso')`).run(inicio.toISOString());
    return Number(r.lastInsertRowid);
  }

  cerrarEjecucion(
    id: number,
    d: { fin: Date; estado: Ejecucion['estado']; spots: number; peticiones: number; llamadasEstimadas: number; resumen: string },
  ): void {
    this.db
      .prepare(`UPDATE ejecuciones SET fin = ?, estado = ?, spots = ?, peticiones = ?, llamadas_estimadas = ?, resumen = ? WHERE id = ?`)
      .run(d.fin.toISOString(), d.estado, d.spots, d.peticiones, d.llamadasEstimadas, d.resumen, id);
  }

  guardarSerie(ejecucionId: number, spotId: string, fuente: Fuente, consulta: { lat: number; lon: number }, s: Serie): void {
    const datos = gzipSync(JSON.stringify({ tiempos: s.tiempos, valores: s.valores }));
    this.db
      .prepare(
        `INSERT OR REPLACE INTO series
         (ejecucion_id, spot_id, fuente, modelo, consulta_lat, consulta_lon, celda_lat, celda_lon, desde, hasta, datos)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(ejecucionId, spotId, fuente, s.modelo, consulta.lat, consulta.lon, s.celda.lat, s.celda.lon, s.tiempos[0] ?? '', s.tiempos.at(-1) ?? '', datos);
  }

  guardarIncidencia(ejecucionId: number, i: Incidencia): void {
    this.db
      .prepare(`INSERT INTO incidencias (ejecucion_id, spot_id, fuente, modelo, tipo, detalle) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(ejecucionId, i.spotId, i.fuente, i.modelo, i.tipo, i.detalle);
  }

  incidencias(ejecucionId: number, spotId?: string): Incidencia[] {
    const filas = (
      spotId
        ? this.db.prepare(`SELECT * FROM incidencias WHERE ejecucion_id = ? AND spot_id = ?`).all(ejecucionId, spotId)
        : this.db.prepare(`SELECT * FROM incidencias WHERE ejecucion_id = ?`).all(ejecucionId)
    ) as Array<Record<string, string | null>>;
    return filas.map((f) => ({
      spotId: f['spot_id'] ?? null,
      fuente: (f['fuente'] as Fuente) ?? null,
      modelo: f['modelo'] ?? null,
      tipo: f['tipo']!,
      detalle: f['detalle'] ?? '',
    }));
  }

  ultimaEjecucion(estados: Ejecucion['estado'][] = ['ok', 'parcial']): Ejecucion | null {
    const marcas = estados.map(() => '?').join(',');
    const f = this.db.prepare(`SELECT * FROM ejecuciones WHERE estado IN (${marcas}) ORDER BY id DESC LIMIT 1`).get(...estados);
    return (f as unknown as Ejecucion) ?? null;
  }

  ejecuciones(limite = 10): Ejecucion[] {
    return this.db.prepare(`SELECT * FROM ejecuciones ORDER BY id DESC LIMIT ?`).all(limite) as unknown as Ejecucion[];
  }

  /** Datos del spot en la última ejecución correcta que lo incluya. */
  datosSpot(spotId: string): { ejecucion: Ejecucion; datos: DatosSpot } | null {
    const e = this.db
      .prepare(
        `SELECT e.* FROM ejecuciones e
         WHERE e.estado IN ('ok','parcial') AND EXISTS (SELECT 1 FROM series s WHERE s.ejecucion_id = e.id AND s.spot_id = ?)
         ORDER BY e.id DESC LIMIT 1`,
      )
      .get(spotId) as unknown as Ejecucion | undefined;
    if (!e) return null;
    const filas = this.db
      .prepare(`SELECT fuente, modelo, celda_lat, celda_lon, datos FROM series WHERE ejecucion_id = ? AND spot_id = ?`)
      .all(e.id, spotId) as Array<{ fuente: Fuente; modelo: string; celda_lat: number; celda_lon: number; datos: Uint8Array }>;
    const datos: DatosSpot = { oleaje: new Map(), mar: null, viento: new Map() };
    for (const f of filas) {
      const { tiempos, valores } = JSON.parse(gunzipSync(f.datos).toString('utf8'));
      const s: Serie = { modelo: f.modelo, celda: { lat: f.celda_lat, lon: f.celda_lon }, tiempos, valores };
      if (f.fuente === 'oleaje') datos.oleaje.set(f.modelo, s);
      else if (f.fuente === 'viento') datos.viento.set(f.modelo, s);
      else datos.mar = s;
    }
    return { ejecucion: e, datos };
  }

  /** Guarda (o actualiza) observaciones de boya. Devuelve cuántas filas se escribieron. */
  guardarObservaciones(filas: FilaObservacion[], fuente: string, ahora: Date): number {
    const st = this.db.prepare(
      `INSERT INTO observaciones_boya (boya_id, tiempo, hs, tp, dir, viento_v, viento_d, fuente, guardado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (boya_id, tiempo) DO UPDATE SET
         hs = excluded.hs, tp = excluded.tp, dir = excluded.dir,
         viento_v = excluded.viento_v, viento_d = excluded.viento_d, guardado = excluded.guardado`,
    );
    this.db.exec('BEGIN');
    try {
      for (const f of filas) {
        st.run(f.boyaId, f.tiempo, f.alturaSignificativa, f.periodoPico, f.direccionMedia, f.vientoVelocidad, f.vientoDireccion, fuente, ahora.toISOString());
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return filas.length;
  }

  /** Última observación de oleaje de una boya (opcionalmente no más antigua que `desde`). */
  ultimaObservacion(boyaId: string, desde?: Date): (FilaObservacion & { fuente: string }) | null {
    const f = this.db
      .prepare(
        `SELECT * FROM observaciones_boya WHERE boya_id = ? AND hs IS NOT NULL AND tiempo >= ?
         ORDER BY tiempo DESC LIMIT 1`,
      )
      .get(boyaId, desde ? desde.toISOString().slice(0, 16) + 'Z' : '') as Record<string, string | number | null> | undefined;
    if (!f) return null;
    return {
      boyaId: String(f['boya_id']),
      tiempo: String(f['tiempo']),
      alturaSignificativa: f['hs'] as number | null,
      periodoPico: f['tp'] as number | null,
      direccionMedia: f['dir'] as number | null,
      vientoVelocidad: f['viento_v'] as number | null,
      vientoDireccion: f['viento_d'] as number | null,
      fuente: String(f['fuente']),
    };
  }

  /** Aplica la política de retención. Devuelve cuántas ejecuciones se borraron. */
  podar(ahora: Date): number {
    const limite = new Date(ahora.getTime() - 48 * 3600_000).toISOString();
    const r = this.db
      .prepare(
        `DELETE FROM ejecuciones
         WHERE inicio < ?
           AND id NOT IN (
             SELECT MIN(id) FROM ejecuciones WHERE estado IN ('ok','parcial') GROUP BY substr(inicio, 1, 10)
           )`,
      )
      .run(limite);
    return Number(r.changes);
  }
}
