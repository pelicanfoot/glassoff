/**
 * Desarrollo: genera los datos estáticos en web/public/datos (descargando si los datos
 * tienen más de 3 h) y arranca Vite en http://127.0.0.1:5173.
 */
import { spawn, spawnSync } from 'node:child_process';
import { BaseDeDatos } from '../src/server/db.ts';
import { RUTA_DB } from '../src/server/rutas.ts';

const db = new BaseDeDatos(RUTA_DB);
const ultima = db.ultimaEjecucion(['ok']);
db.cerrar();
const fresca = ultima?.fin && Date.now() - Date.parse(ultima.fin) < 3 * 3600_000;
const args = ['tsx', 'scripts/publicar.ts', '--salida', 'web/public/datos', ...(fresca ? ['--sin-descarga'] : [])];
console.log(fresca ? 'Datos recientes: genero la web sin descargar.' : 'Datos de hace más de 3 h: descargo y genero.');
const r = spawnSync('npx', args, { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);

const vite = spawn('npx', ['vite'], { stdio: 'inherit' });
const parar = () => {
  vite.kill('SIGTERM');
  process.exit(0);
};
process.on('SIGINT', parar);
process.on('SIGTERM', parar);
vite.on('exit', (c) => process.exit(c ?? 0));
