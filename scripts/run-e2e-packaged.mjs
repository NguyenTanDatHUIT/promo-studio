import { spawnSync } from 'node:child_process';

const res = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['playwright', 'test'],
  {
    stdio: 'inherit',
    shell: false,
    env: {
      ...process.env,
      PROMO_STUDIO_E2E_PACKAGED: '1',
    },
  },
);

process.exit(res.status ?? 1);
