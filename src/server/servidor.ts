/**
 * Servidor local de Glassoff: API + web compilada (dist/web) + actualización automática.
 *
 *   npm run servidor          (producción local: sirve también la web compilada)
 *   npm run dev               (desarrollo: API + Vite con recarga en caliente)
 *
 * Variables de entorno:
 *   PORT=8787                  puerto
 *   GLASSOFF_SIN_ACTUALIZAR=1  no descargar automáticamente (útil sin conexión)
 */
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { actualizar } from './actualizar.ts';
import { crearApi, type OpcionesApi } from './api.ts';
import { BaseDeDatos } from './db.ts';
import { ClienteOpenMeteo } from './openmeteo-cliente.ts';
import { actualizarBoyas } from './boyas.ts';
import { actualizarVerificacion } from './verificacion.ts';
import { RAIZ, RUTA_DB, cargarBoyas, cargarSpots } from './rutas.ts';

const PUERTO = Number(process.env.PORT ?? 8787);
const CADUCIDAD_H = 3;
const COMPROBAR_CADA_MIN = 30;

const spots = cargarSpots();
const boyas = cargarBoyas();
const db = new BaseDeDatos(RUTA_DB);

let actualizando = false;
async function actualizarSiHaceFalta(): Promise<void> {
  if (actualizando || process.env.GLASSOFF_SIN_ACTUALIZAR) return;
  const e = db.ultimaEjecucion(['ok']);
  const edad = e?.fin ? (Date.now() - Date.parse(e.fin)) / 3600_000 : Infinity;
  if (edad < CADUCIDAD_H) return;
  actualizando = true;
  try {
    console.log(`[glassoff] datos de hace ${Number.isFinite(edad) ? edad.toFixed(1) + ' h' : '—'}: actualizando…`);
    const r = await actualizar({ spots, db, cliente: new ClienteOpenMeteo() });
    console.log(`[glassoff] ejecución #${r.ejecucionId} ${r.estado} · ${r.peticiones} peticiones · ~${r.llamadasEstimadas} llamadas`);
  } catch (err) {
    console.error('[glassoff] fallo al actualizar:', (err as Error).message);
  } finally {
    actualizando = false;
  }
}

let ultimaBoyas = 0;
async function actualizarBoyasSiHaceFalta(): Promise<void> {
  if (process.env.GLASSOFF_SIN_ACTUALIZAR || Date.now() - ultimaBoyas < 60 * 60_000) return;
  ultimaBoyas = Date.now();
  try {
    const r = await actualizarBoyas(db, boyas);
    console.log(`[glassoff] boyas: ${r.guardadas} observaciones${r.sinDatos.length ? ` · sin datos: ${r.sinDatos.join(', ')}` : ''}`);
  } catch (err) {
    console.error('[glassoff] fallo al leer boyas:', (err as Error).message);
  }
}

let ultimaVerificacion = 0;
async function actualizarVerificacionSiHaceFalta(): Promise<void> {
  if (process.env.GLASSOFF_SIN_ACTUALIZAR || Date.now() - ultimaVerificacion < 6 * 3600_000) return;
  ultimaVerificacion = Date.now();
  try {
    const r = await actualizarVerificacion(db, new ClienteOpenMeteo(), boyas, { diasPasados: 3 });
    console.log(`[glassoff] verificación: ${r.guardadas} previsiones en puntos de boya${r.errores.length ? ` · ${r.errores.length} errores` : ''}`);
  } catch (err) {
    console.error('[glassoff] fallo en la verificación:', (err as Error).message);
  }
}

const opciones: OpcionesApi = {
  db,
  spots,
  boyas,
  // Última observación de las 36 h anteriores (las boyas llegan con ~2 h de retraso).
  ultimaObservacion: async (b) => db.ultimaObservacion(b.id, new Date(Date.now() - 36 * 3600_000)),
};
const app = new Hono();
// Las previsiones son JSON repetitivo: con gzip pasan de ~270 kB a ~25 kB (importante en móvil).
app.use('*', compress());
app.route('/', crearApi(opciones));
app.all('/api/*', (c) => c.json({ error: 'No encontrado' }, 404));

const web = join(RAIZ, 'dist', 'web');
if (existsSync(web)) {
  const raizRelativa = relative(process.cwd(), web) || '.';
  app.use('/*', serveStatic({ root: raizRelativa }));
  app.get('*', serveStatic({ path: join(raizRelativa, 'index.html') }));
}

serve({ fetch: app.fetch, port: PUERTO, hostname: '127.0.0.1' }, (i) => {
  console.log(`[glassoff] API en http://127.0.0.1:${i.port}/api · ${spots.length} spots${existsSync(web) ? ' · web compilada servida en /' : ''}`);
});

void actualizarSiHaceFalta();
void actualizarBoyasSiHaceFalta().then(() => actualizarVerificacionSiHaceFalta());
setInterval(() => {
  void actualizarSiHaceFalta();
  void actualizarBoyasSiHaceFalta().then(() => actualizarVerificacionSiHaceFalta());
}, COMPROBAR_CADA_MIN * 60_000).unref();
