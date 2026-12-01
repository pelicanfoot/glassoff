/**
 * Desarrollo: arranca a la vez la API (con recarga al cambiar el código) y Vite.
 * Abre http://127.0.0.1:5173 (Vite reenvía /api al puerto 8787).
 */
import { spawn } from 'node:child_process';

const procesos = [
  spawn('npx', ['tsx', 'watch', '--clear-screen=false', 'src/server/servidor.ts'], { stdio: 'inherit' }),
  spawn('npx', ['vite'], { stdio: 'inherit' }),
];
const parar = () => {
  for (const p of procesos) p.kill('SIGTERM');
  process.exit(0);
};
process.on('SIGINT', parar);
process.on('SIGTERM', parar);
for (const p of procesos) p.on('exit', (c) => c && c !== 0 && parar());
