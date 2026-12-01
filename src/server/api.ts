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
import { MODELOS_OLEAJE, MODELOS_VIENTO, creditos } from '../core/openmeteo/modelos.ts';
import { proponerPesos, proponerPorSesiones } from '../core/calibracion.ts';
import { esquemaNuevaSesion, resumirSesiones, type Sesion, type SesionComparada } from '../core/sesiones.ts';
import { CONSENSO, calcularMetricas, comparaciones, conclusiones } from '../core/verificacion.ts';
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

export function nombreModelo(id: string): string {
  if (id === CONSENSO) return 'El consenso de Glassoff';
  return MODELOS_OLEAJE.find((m) => m.id === id)?.nombre ?? MODELOS_VIENTO.find((m) => m.id === id)?.nombre ?? id;
}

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

  /** Compara una sesión con la previsión publicada antes de que empezara. */
  const comparar = (sesion: Sesion, perfil: Perfil): SesionComparada => {
    const spot = porId.get(sesion.spotId);
    const g = spot ? o.db.datosSpotAntesDe(spot.id, sesion.inicio) : null;
    if (!spot || !g) return { ...sesion, previsto: null };
    const emitida = g.ejecucion.fin!;
    const p = construirPrevision(spot, g.datos, perfil, new Date(emitida));
    const t0 = Math.floor(Date.parse(sesion.inicio) / 3600_000) * 3600_000;
    const t1 = Date.parse(sesion.inicio) + sesion.duracionMin * 60_000;
    const hs = p.horas.filter((h) => Date.parse(h.tiempo) >= t0 && Date.parse(h.tiempo) < t1);
    if (!hs.length) return { ...sesion, previsto: null };
    const notas = hs.map((h) => h.valoracion.nota);
    return {
      ...sesion,
      previsto: {
        emitida,
        nota: Math.round((notas.reduce((a, b) => a + b, 0) / notas.length) * 10) / 10,
        notaMax: Math.max(...notas),
        alturaRompiente: Math.round((hs.reduce((a, h) => a + h.valoracion.alturaRompiente, 0) / hs.length) * 100) / 100,
        vientoTipo: hs[0]!.valoracion.viento?.tipo ?? null,
        limitante: hs[0]!.valoracion.limitante,
      },
    };
  };

  app.get('/api/sesiones', (c) => {
    const perfil = leerPerfil(c.req.query('min'), c.req.query('max'));
    const sesiones = o.db.sesiones().map((s) => comparar(s, perfil));
    return c.json({ sesiones, resumen: resumirSesiones(sesiones) });
  });

  app.post('/api/sesiones', async (c) => {
    const cuerpo = await c.req.json().catch(() => null);
    const r = esquemaNuevaSesion.safeParse(cuerpo);
    if (!r.success) return c.json({ error: `Sesión no válida: ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message}` }, 400);
    if (!porId.has(r.data.spotId)) return c.json({ error: 'Spot no encontrado' }, 404);
    if (Date.parse(r.data.inicio) > ahora().getTime() + 3600_000) return c.json({ error: 'La sesión no puede estar en el futuro' }, 400);
    const sesion = o.db.crearSesion(r.data, ahora());
    return c.json(comparar(sesion, leerPerfil(c.req.query('min'), c.req.query('max'))), 201);
  });

  app.delete('/api/sesiones/:id', (c) => {
    const id = Number(c.req.param('id'));
    return o.db.borrarSesion(id) ? c.body(null, 204) : c.json({ error: 'Sesión no encontrada' }, 404);
  });

  // Métricas de acierto frente a boyas. Se recalculan como mucho cada 10 min.
  let cacheFiabilidad: { t: number; dias: number; datos: unknown } | null = null;
  app.get('/api/fiabilidad', (c) => {
    const dias = Math.min(60, Math.max(1, Number(c.req.query('dias') ?? 60)));
    if (cacheFiabilidad && cacheFiabilidad.dias === dias && Date.now() - cacheFiabilidad.t < 10 * 60_000) return c.json(cacheFiabilidad.datos);
    const t = ahora();
    const desde = new Date(t.getTime() - dias * 86400_000).toISOString().slice(0, 16) + 'Z';
    const regionDe = new Map(o.boyas.map((b) => [b.id, b.region]));
    const pares = o.db.paresVerificacion(desde);
    const cs = comparaciones(pares, (id) => regionDe.get(id));
    const metricas = calcularMetricas(cs);
    const rango = o.db.rangoObservaciones();
    const datos = {
      generado: t.toISOString(),
      dias,
      desde: pares.reduce<string | null>((m, p) => (m === null || p.valido < m ? p.valido : m), null),
      hasta: pares.reduce<string | null>((m, p) => (m === null || p.valido > m ? p.valido : m), null),
      boyas: new Set(pares.map((p) => p.boyaId)).size,
      comparaciones: cs.length,
      observaciones: rango.n,
      metricas,
      conclusiones: conclusiones(metricas, nombreModelo),
    };
    cacheFiabilidad = { t: Date.now(), dias, datos };
    return c.json(datos);
  });

  // Propuestas de calibración (no se aplican: solo se muestran).
  app.get('/api/calibracion', (c) => {
    const perfil = leerPerfil(c.req.query('min'), c.req.query('max'));
    const t = ahora();
    const desde = new Date(t.getTime() - 60 * 86400_000).toISOString().slice(0, 16) + 'Z';
    const regionDe = new Map(o.boyas.map((b) => [b.id, b.region]));
    const sesiones = o.db.sesiones().map((s) => comparar(s, perfil));
    return c.json({
      pesos: proponerPesos(o.db.paresVerificacion(desde), (id) => regionDe.get(id)),
      sesiones: proponerPorSesiones(resumirSesiones(sesiones)),
      nombres: Object.fromEntries([...MODELOS_OLEAJE, ...MODELOS_VIENTO].map((m) => [m.id, m.nombre])),
    });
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
