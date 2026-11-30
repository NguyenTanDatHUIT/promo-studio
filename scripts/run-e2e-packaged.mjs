import { spawnSync } from 'node:child_process';
import path from 'node:path';

const cliPath = path.resolve(process.cwd(), 'node_modules', '@playwright', 'test', 'cli.js');
const res = spawnSync(process.execPath, [cliPath, 'test'], {
  stdio: 'inherit',
  shell: false,
  env: {
    ...process.env,
    PROMO_STUDIO_E2E_PACKAGED: '1',
  },
});

if (res.error) {
  console.error(res.error);
}
process.exit(res.status ?? 1);
