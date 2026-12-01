/**
 * API HTTP de Glassoff (Hono). Hono funciona igual en Node y en Cloudflare Workers,
 * lo que facilita el despliegue de la fase 4.
 *
 *   GET /api/estado                       última descarga y créditos
 *   GET /api/spots                        lista de spots
 *   GET /api/resumen?min=0.5&max=1.3      nota de cada spot (ahora / hoy / mañana) con tu perfil
 *   GET /api/spots/:id/prevision?min&max  previsión completa de un spot
 *   GET /api/boyas/:id                    último dato de una boya (si hay fuente configurada)
 *
 * El perfil (rango de altura) lo guarda el navegador y viaja en cada petición; el servidor
 * recalcula con la misma lógica pura de src/core, así no hay dos implementaciones.
 */
import { Hono } from 'hono';
import { creditos } from '../core/openmeteo/modelos.ts';
import { PERFIL_POR_DEFECTO, type Perfil } from '../core/perfil.ts';
import { construirPrevision } from '../core/prevision.ts';
import type { Spot } from '../core/spots.ts';
import { previsionWeb, resumenSpot, type BoyaRef, type ResumenSpotWeb } from '../core/web.ts';
import type { FilaObservacion } from './boyas.ts';
import type { BaseDeDatos } from './db.ts';

export type ObservacionBoya = FilaObservacion & { fuente: string };

export interface OpcionesApi {
  db: BaseDeDatos;
  spots: Spot[];
  boyas: BoyaRef[];
  ahora?: () => Date;
  /** Devuelve la última observación de una boya (o null). Opcional: se conecta en el paso de boyas. */
  ultimaObservacion?: (boya: BoyaRef) => Promise<ObservacionBoya | null>;
}

export class ErrorPerfil extends Error {}

/** Lee y valida el perfil de la query (?min=&max=). Admite coma decimal. */
export function leerPerfil(min: string | undefined, max: string | undefined): Perfil {
  if (min === undefined && max === undefined) return PERFIL_POR_DEFECTO;
  const n = (v: string | undefined, def: number) => (v === undefined ? def : Number(v.replace(',', '.')));
  const p = { alturaMin: n(min, PERFIL_POR_DEFECTO.alturaMin), alturaMax: n(max, PERFIL_POR_DEFECTO.alturaMax) };
  if (!Number.isFinite(p.alturaMin) || !Number.isFinite(p.alturaMax) || p.alturaMin < 0.1 || p.alturaMax > 8 || p.alturaMax <= p.alturaMin) {
    throw new ErrorPerfil('Perfil no válido: se espera 0,1 ≤ min < max ≤ 8 (metros)');
  }
  return p;
}

export function crearApi(o: OpcionesApi): Hono {
  const ahora = o.ahora ?? (() => new Date());
  const porId = new Map(o.spots.map((s) => [s.id, s]));
  // Caché del resumen por (ejecución, perfil, hora): el cálculo es barato pero se pide a menudo.
  const cacheResumen = new Map<string, { emitida: string; resumen: ResumenSpotWeb[] }>();

  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof ErrorPerfil) return c.json({ error: err.message }, 400);
    console.error(err);
    return c.json({ error: 'Error interno' }, 500);
  });

  app.get('/api/estado', (c) => {
    const e = o.db.ultimaEjecucion();
    return c.json({
      ultimaDescarga: e ? { id: e.id, fin: e.fin, estado: e.estado, spots: e.spots } : null,
      spots: o.spots.length,
      perfilPorDefecto: PERFIL_POR_DEFECTO,
      creditos: creditos(),
    });
  });

  app.get('/api/spots', (c) => c.json(o.spots));

  app.get('/api/resumen', (c) => {
    const perfil = leerPerfil(c.req.query('min'), c.req.query('max'));
    const e = o.db.ultimaEjecucion();
    if (!e) return c.json({ error: 'Aún no hay datos. Ejecuta "glassoff actualizar".' }, 503);
    const t = ahora();
    const clave = `${e.id}|${perfil.alturaMin}|${perfil.alturaMax}|${t.toISOString().slice(0, 13)}`;
    let r = cacheResumen.get(clave);
    if (!r) {
      const resumen: ResumenSpotWeb[] = [];
      let emitida = e.fin ?? e.inicio;
      for (const s of o.spots) {
        const g = o.db.datosSpot(s.id);
        if (!g) continue;
        emitida = g.ejecucion.fin ?? emitida;
        resumen.push(resumenSpot(s, construirPrevision(s, g.datos, perfil, t), t));
      }
      r = { emitida, resumen };
      if (cacheResumen.size > 50) cacheResumen.clear();
      cacheResumen.set(clave, r);
    }
    c.header('cache-control', 'no-store');
    return c.json({ generado: t.toISOString(), perfil, ...r });
  });

  app.get('/api/spots/:id/prevision', (c) => {
    const spot = porId.get(c.req.param('id'));
    if (!spot) return c.json({ error: 'Spot no encontrado' }, 404);
    const perfil = leerPerfil(c.req.query('min'), c.req.query('max'));
    const g = o.db.datosSpot(spot.id);
    if (!g) return c.json({ error: 'Sin datos para este spot todavía' }, 503);
    const t = ahora();
    const p = construirPrevision(spot, g.datos, perfil, t);
    c.header('cache-control', 'no-store');
    return c.json({ generado: t.toISOString(), perfil, ...previsionWeb(spot, p, g.ejecucion.fin ?? g.ejecucion.inicio, t, o.boyas) });
  });

  app.get('/api/boyas/:id', async (c) => {
    const boya = o.boyas.find((b) => b.id === c.req.param('id'));
    if (!boya) return c.json({ error: 'Boya no encontrada' }, 404);
    if (!o.ultimaObservacion) return c.json({ boya, observacion: null, motivo: 'fuente de boyas no configurada' });
    const observacion = await o.ultimaObservacion(boya);
    return c.json({ boya, observacion });
  });

  return app;
}
