import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@core': fileURLToPath(new URL('./src/core', import.meta.url)) },
  },
  // En desarrollo, /api va al servidor de Glassoff (npm run servidor / npm run dev).
  server: { port: 5173, host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8787' } },
  build: { outDir: '../dist/web', emptyOutDir: true },
});
