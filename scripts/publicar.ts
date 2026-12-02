/**
 * Publicación estática: descarga lo necesario y genera los JSON para la web.
 *
 *   npx tsx scripts/publicar.ts [--salida dist/web/datos] [--sin-descarga]
 *
 * · Previsión: siempre (salvo --sin-descarga).
 * · Boyas: los 2 últimos días (60 si aún no hay histórico de verificación).
 * · Verificación: si no hay datos, rellena 60 días; si los hay, refresca los 3 últimos días
 *   como mucho una vez cada 20 h (es lo más costoso en llamadas a Open-Meteo).
 * · Capa de oleaje del mapa: rejilla frente a la costa, como mucho cada 11 h.
 */
import { parseArgs } from 'node:util';
import { actualizar } from '../src/server/actualizar.ts';
import { actualizarBoyas } from '../src/server/boyas.ts';
import { BaseDeDatos } from '../src/server/db.ts';
import { generarEstatico } from '../src/server/estatico.ts';
import { ClienteOpenMeteo } from '../src/server/openmeteo-cliente.ts';
import { RUTA_DB, cargarBoyas, cargarSpots } from '../src/server/rutas.ts';
import { actualizarVerificacion } from '../src/server/verificacion.ts';
import { generarOleajeMapa } from '../src/server/oleaje-mapa.ts';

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

    // Sin histórico de verificación (primera publicación o caché perdida): hacen falta 60 días
    // de previsiones Y de observaciones de boya; si no, Fiabilidad saldría casi vacía.
    const vacia = !db.hayPrevisionesBoya();
    const b = await actualizarBoyas(db, boyas, { dias: vacia ? 60 : 2 });
    log(`Boyas: ${b.guardadas} observaciones${b.sinDatos.length ? ` · sin datos: ${b.sinDatos.join(', ')}` : ''}`);

    const ultima = db.meta('verificacion');
    if (vacia || !ultima || Date.now() - Date.parse(ultima) > 20 * 3600_000) {
      const dias = vacia ? 60 : 3;
      const v = await actualizarVerificacion(db, new ClienteOpenMeteo({ registro: log }), boyas, { diasPasados: dias });
      log(`Verificación (${dias} días): ${v.guardadas} filas${v.errores.length ? ` · ${v.errores.length} errores` : ''}`);
      if (v.guardadas > 0) db.ponerMeta('verificacion', new Date().toISOString());
      // Una vez al día: recuperar el espacio de lo podado (la base de datos viaja en la caché de GitHub).
      db.compactar();
    }

    // Capa de oleaje del mapa: como mucho cada 11 h (~370 llamadas).
    const ultimoMapa = db.meta('oleajeMapa:hora');
    if (!ultimoMapa || Date.now() - Date.parse(ultimoMapa) > 11 * 3600_000) {
      try {
        const om = await generarOleajeMapa(new ClienteOpenMeteo({ registro: log }), spots);
        db.ponerMeta('oleajeMapa', JSON.stringify(om));
        db.ponerMeta('oleajeMapa:hora', om.generado);
        log(`Capa de oleaje: ${om.puntos.length} puntos · ${om.tiempos.length} fotogramas`);
      } catch (e) {
        log(`Capa de oleaje: no se pudo generar (${(e as Error).message}); se mantiene la anterior`);
      }
    }
  }
  const e = generarEstatico({ db, spots, boyas, salida: values.salida! });
  log(`Datos estáticos: ${e.ficheros} ficheros · ${(e.bytes / 1e6).toFixed(1)} MB · ${e.spots} spots · emitida ${e.emitida}`);
  if (e.spots === 0) fallo = true;
} finally {
  db.cerrar();
}
process.exit(fallo ? 1 : 0);
