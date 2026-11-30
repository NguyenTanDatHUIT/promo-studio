import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
    },
  },
  build: {
    lib: {
      entry: 'src/main/render/renderWorker.ts',
      fileName: () => 'render-worker.js',
      formats: ['cjs'],
    },
    rollupOptions: {
      external: ['electron', 'node:sqlite', 'playwright-core', 'zod'],
    },
  },
});
