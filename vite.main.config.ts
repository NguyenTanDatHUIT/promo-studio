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
      entry: 'src/main/index.ts',
      fileName: () => 'main.js',
      formats: ['cjs'],
    },
    rollupOptions: {
      external: [
        'electron',
        'node:sqlite',
        'playwright-core',
        'zod',
        'sharp',
        'node-vibrant/node',
        'node-vibrant',
        'cheerio',
        'undici',
        'mammoth',
        'pdf-parse',
        '@huggingface/transformers',
        'onnxruntime-node',
        'msedge-tts',
        'ws',
        'bufferutil',
        'utf-8-validate',
        'pino',
        'zod-to-json-schema',
      ],
    },
  },
});
