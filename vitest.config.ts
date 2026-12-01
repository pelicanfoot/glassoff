import { defineConfig } from 'vitest/config';

// Los tests viven en test/ (raíz), no en web/ (que es la raíz de Vite para la interfaz).
export default defineConfig({
  test: { root: '.', include: ['test/**/*.test.ts'] },
});
