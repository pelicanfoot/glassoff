/**
 * Publicación estática: descarga lo necesario y genera los JSON para la web.
 *
 *   npx tsx scripts/publicar.ts [--salida dist/web/datos] [--sin-descarga]
 *
 * · Previsión: siempre (salvo --sin-descarga).
 * · Boyas: los 2 últimos días.
 * · Verificación: si no hay datos, rellena 60 días; si los hay, refresca los 3 últimos días
 *   como mucho una vez cada 20 h (es lo más costoso en llamadas a Open-Meteo).
 */
import { parseArgs } from 'node:util';
import { actualizar } from '../src/server/actualizar.ts';
import { actualizarBoyas } from '../src/server/boyas.ts';
import { BaseDeDatos } from '../src/server/db.ts';
import { generarEstatico } from '../src/server/estatico.ts';
import { ClienteOpenMeteo } from '../src/server/openmeteo-cliente.ts';
import { RUTA_DB, cargarBoyas, cargarSpots } from '../src/server/rutas.ts';
import { actualizarVerificacion } from '../src/server/verificacion.ts';

const { values } = parseArgs({ options: { salida: { type: 'string', default: 'dist/web/datos' }, 'sin-descarga': { type: 'boolean' } } });
const spots = cargarSpots();
const boyas = cargarBoyas();
const db = new BaseDeDatos(RUTA_DB);
const log = (m: string) => console.log(m);
let fallo = false;

try {
  if (!values['sin-descarga']) {
    const r = await actualizar({ spots, db, cliente: new ClienteOpenMeteo({ registro: log }), registro: log });
    log(`Previsión: ejecución #${r.ejecucionId} ${r.estado} · ${r.peticiones} peticiones · ~${r.llamadasEstimadas} llamadas`);
    if (r.estado === 'error') fallo = true;

    const b = await actualizarBoyas(db, boyas, { dias: 2 });
    log(`Boyas: ${b.guardadas} observaciones${b.sinDatos.length ? ` · sin datos: ${b.sinDatos.join(', ')}` : ''}`);

    const ultima = db.meta('verificacion');
    const vacia = !db.hayPrevisionesBoya();
    if (vacia || !ultima || Date.now() - Date.parse(ultima) > 20 * 3600_000) {
      const dias = vacia ? 60 : 3;
      const v = await actualizarVerificacion(db, new ClienteOpenMeteo({ registro: log }), boyas, { diasPasados: dias });
      log(`Verificación (${dias} días): ${v.guardadas} filas${v.errores.length ? ` · ${v.errores.length} errores` : ''}`);
      if (v.guardadas > 0) db.ponerMeta('verificacion', new Date().toISOString());
    }
  }
  const e = generarEstatico({ db, spots, boyas, salida: values.salida! });
  log(`Datos estáticos: ${e.ficheros} ficheros · ${(e.bytes / 1e6).toFixed(1)} MB · ${e.spots} spots · emitida ${e.emitida}`);
  if (e.spots === 0) fallo = true;
} finally {
  db.cerrar();
}
process.exit(fallo ? 1 : 0);
