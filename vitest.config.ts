import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Los tests viven en test/ (raíz), no en web/ (que es la raíz de Vite para la interfaz).
export default defineConfig({
  resolve: { alias: { '@core': fileURLToPath(new URL('./src/core', import.meta.url)) } },
  test: { root: '.', include: ['test/**/*.test.ts'] },
});
