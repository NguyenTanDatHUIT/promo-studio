import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { VitePlugin } from '@electron-forge/plugin-vite';

const RUNTIME_NODE_MODULES = new Set(['playwright-core', 'zod']);

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    extraResource: [
      'resources/bin/ffmpeg',
      'resources/bin/playwright-browsers',
      'assets/fonts',
      'THIRD_PARTY_LICENSES',
      'assets/ATTRIBUTION.md',
    ],
    ignore: (filePath: string) => {
      if (!filePath) return false;
      const normalized = filePath.replace(/\\/g, '/');
      if (normalized === '/package.json') return false;
      if (normalized === '/.vite' || normalized.startsWith('/.vite/')) return false;
      if (normalized === '/node_modules') return false;
      const nmMatch = /^\/node_modules\/([^/]+)(\/|$)/.exec(normalized);
      if (nmMatch && nmMatch[1] && RUNTIME_NODE_MODULES.has(nmMatch[1])) {
        return false;
      }
      return true;
    },
  },
  makers: [
    new MakerSquirrel({
      name: 'promo_studio',
    }),
    new MakerZIP({}, ['win32']),
  ],
  plugins: [
    new VitePlugin({
      build: [
        {
          entry: 'src/main/index.ts',
          config: 'vite.main.config.ts',
          target: 'main',
        },
        {
          entry: 'src/main/render/renderWorker.ts',
          config: 'vite.worker.config.ts',
          target: 'main',
        },
        {
          entry: 'src/preload/index.ts',
          config: 'vite.preload.config.ts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.ts',
        },
      ],
    }),
  ],
};

export default config;
