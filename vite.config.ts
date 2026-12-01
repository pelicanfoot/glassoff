import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  // Rutas relativas: la web funciona igual en la raíz de un dominio que en usuario.github.io/glassoff/.
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@core': fileURLToPath(new URL('./src/core', import.meta.url)) },
  },
  server: { port: 5173, host: '127.0.0.1' },
  build: { outDir: '../dist/web', emptyOutDir: true },
});
