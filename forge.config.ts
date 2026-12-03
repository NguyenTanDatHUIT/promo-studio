import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { VitePlugin } from '@electron-forge/plugin-vite';

function loadProdNodeModulePrefixes(): Set<string> {
  const lockPath = path.resolve(process.cwd(), 'package-lock.json');
  const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as {
    packages?: Record<string, { dev?: boolean }>;
  };
  const prod = new Set<string>();
  for (const [pkgPath, meta] of Object.entries(lock.packages ?? {})) {
    if (!pkgPath.startsWith('node_modules/') || meta.dev) continue;
    const rel = pkgPath.slice('node_modules/'.length);
    const parts = rel.split('/');
    const topName = parts[0]?.startsWith('@') && parts[1] ? `${parts[0]}/${parts[1]}` : parts[0];
    if (topName) prod.add(topName);
  }
  return prod;
}

const PROD_NODE_MODULES = loadProdNodeModulePrefixes();

const config: ForgeConfig = {
  packagerConfig: {
    asar: {
      unpack: '**/*.{node,dll}',
    },
    extraResource: [
      'resources/bin/ffmpeg',
      'resources/bin/playwright-browsers',
      'assets/fonts',
      'assets/icons',
      'assets/sfx',
      'themes',
      'scenes',
      'prompts',
      'knowledge',
      'resources/pronunciation',
      'resources/vieneu/server.py',
      'resources/vieneu/setup.bat',
      'resources/vieneu/start.bat',
      'THIRD_PARTY_LICENSES',
      'assets/ATTRIBUTION.md',
    ],
    ignore: (filePath: string) => {
      if (!filePath) return false;
      const normalized = filePath.replace(/\\/g, '/');
      if (normalized === '/package.json') return false;
      if (normalized === '/.vite' || normalized.startsWith('/.vite/')) return false;
      if (normalized === '/node_modules' || normalized === '/node_modules/.bin') {
        return normalized === '/node_modules/.bin';
      }
      if (normalized.startsWith('/node_modules/@')) {
        const parts = normalized.slice('/node_modules/'.length).split('/');
        if (parts.length === 1) return false; // allow traversal into @scope dir
        const scopedName = `${parts[0]}/${parts[1]}`;
        return !PROD_NODE_MODULES.has(scopedName);
      }
      const nmMatch = /^\/node_modules\/([^/]+)(\/|$)/.exec(normalized);
      if (nmMatch && nmMatch[1]) {
        return !PROD_NODE_MODULES.has(nmMatch[1]);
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
