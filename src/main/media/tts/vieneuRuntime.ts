import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { AppError } from '@shared/errors';
import type { VieNeuConfig } from './vieneu';

const DEFAULT_ENDPOINT = 'http://127.0.0.1:8123';
const BOOT_TIMEOUT_MS = 180_000;

let serverProc: ChildProcess | null = null;
let booting: Promise<void> | null = null;

export function getVieNeuDir(): string {
  const isPackagedResources =
    Boolean(process.resourcesPath) &&
    !process.resourcesPath.includes(`${path.sep}node_modules${path.sep}electron${path.sep}`);
  if (isPackagedResources) {
    if (existsSync(path.join(process.resourcesPath, 'server.py'))) {
      return process.resourcesPath;
    }
    const nested = path.join(process.resourcesPath, 'vieneu');
    if (existsSync(path.join(nested, 'server.py'))) {
      return nested;
    }
  }
  return path.resolve(process.cwd(), 'resources', 'vieneu');
}

export function getVieNeuEndpoint(): string {
  return (process.env.VIENEU_URL?.trim() || DEFAULT_ENDPOINT).replace(/\/+$/, '');
}

function getUserVieNeuVenvDir(): string | null {
  const customDataDir = process.env.PROMO_STUDIO_DATA_DIR?.trim();
  if (customDataDir) {
    return path.join(customDataDir, 'vieneu', '.venv');
  }
  const appData = process.env.APPDATA?.trim();
  if (appData) {
    return path.join(appData, 'PromoStudio', 'vieneu', '.venv');
  }
  return null;
}

function resolvePython(): string | null {
  const dir = getVieNeuDir();
  const userVenvDir = getUserVieNeuVenvDir();
  const devVenvDir = path.resolve(process.cwd(), 'resources', 'vieneu', '.venv');
  const candidates = [
    process.env.VIENEU_PYTHON?.trim(),
    userVenvDir ? path.join(userVenvDir, 'Scripts', 'python.exe') : undefined,
    userVenvDir ? path.join(userVenvDir, 'bin', 'python') : undefined,
    path.join(dir, '.venv', 'Scripts', 'python.exe'),
    path.join(dir, '.venv', 'bin', 'python'),
    path.join(devVenvDir, 'Scripts', 'python.exe'),
    path.join(devVenvDir, 'bin', 'python'),
  ].filter((p): p is string => Boolean(p));
  return candidates.find((p) => existsSync(p)) ?? null;
}

async function isServerUp(endpoint: string): Promise<boolean> {
  try {
    const res = await fetch(`${endpoint}/health`, { signal: AbortSignal.timeout(2_000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Starts the local loopback VieNeu server on demand (no-op if already running). */
export async function ensureVieNeuServer(): Promise<void> {
  const endpoint = getVieNeuEndpoint();
  if (await isServerUp(endpoint)) return;
  if (booting) return booting;

  booting = (async () => {
    const python = resolvePython();
    const script = path.join(getVieNeuDir(), 'server.py');
    if (!python || !existsSync(script)) {
      throw new AppError('MODEL_DOWNLOAD_FAILED', { provider: 'vieneu' });
    }
    const port = new URL(endpoint).port || '8123';
    serverProc = spawn(python, [script, '--port', port], {
      cwd: getVieNeuDir(),
      windowsHide: true,
      stdio: 'ignore',
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });
    serverProc.on('exit', () => {
      serverProc = null;
    });
    process.once('exit', () => serverProc?.kill());

    const deadline = Date.now() + BOOT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (await isServerUp(endpoint)) return;
      if (!serverProc) {
        throw new AppError('TTS_PROVIDER_FAILED', { provider: 'vieneu', reason: 'server_exited' });
      }
      await new Promise((r) => setTimeout(r, 1_000));
    }
    throw new AppError('TTS_PROVIDER_FAILED', { provider: 'vieneu', reason: 'server_boot_timeout' });
  })().finally(() => {
    booting = null;
  });
  return booting;
}

export function stopVieNeuServer(): void {
  serverProc?.kill();
  serverProc = null;
}

export function createDefaultVieNeuConfig(): VieNeuConfig {
  return {
    getEndpointUrl: () => getVieNeuEndpoint(),
    isModelInstalled: () => resolvePython() !== null,
    ensureServer: ensureVieNeuServer,
  };
}
