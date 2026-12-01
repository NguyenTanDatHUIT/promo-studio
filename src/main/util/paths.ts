import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

function isPackagedElectron(): boolean {
  // Works in both Electron main process and ELECTRON_RUN_AS_NODE child processes.
  return Boolean(
    process.resourcesPath &&
      !process.resourcesPath.includes(`${path.sep}node_modules${path.sep}electron${path.sep}`) &&
      existsSync(path.join(process.resourcesPath, 'ffmpeg')),
  );
}

export function getResourcesRoot(): string {
  if (isPackagedElectron()) {
    return process.resourcesPath;
  }
  return path.resolve(process.cwd(), 'resources', 'bin');
}

export function getFfmpegPath(): string {
  const base = isPackagedElectron()
    ? path.join(process.resourcesPath, 'ffmpeg')
    : path.resolve(process.cwd(), 'resources', 'bin', 'ffmpeg');
  return path.join(base, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
}

export function getFfprobePath(): string {
  const base = isPackagedElectron()
    ? path.join(process.resourcesPath, 'ffmpeg')
    : path.resolve(process.cwd(), 'resources', 'bin', 'ffmpeg');
  return path.join(base, process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
}

export function getFontsDir(): string {
  if (isPackagedElectron()) {
    return path.join(process.resourcesPath, 'fonts');
  }
  return path.resolve(process.cwd(), 'assets', 'fonts');
}

export function getScenesDir(): string {
  if (isPackagedElectron()) {
    return path.join(process.resourcesPath, 'scenes');
  }
  return path.resolve(process.cwd(), 'scenes');
}

export function getSfxDir(): string {
  if (isPackagedElectron()) {
    return path.join(process.resourcesPath, 'sfx');
  }
  return path.resolve(process.cwd(), 'assets', 'sfx');
}

export function getPromptsDir(): string {
  if (isPackagedElectron()) {
    return path.join(process.resourcesPath, 'prompts');
  }
  return path.resolve(process.cwd(), 'prompts');
}

export function getKnowledgeDir(): string {
  if (isPackagedElectron()) {
    return path.join(process.resourcesPath, 'knowledge');
  }
  return path.resolve(process.cwd(), 'knowledge');
}

export function getPronunciationDir(): string {
  if (isPackagedElectron()) {
    return path.join(process.resourcesPath, 'pronunciation');
  }
  return path.resolve(process.cwd(), 'resources', 'pronunciation');
}

export function getChromiumHeadlessPath(): string {
  const browsersDir = isPackagedElectron()
    ? path.join(process.resourcesPath, 'playwright-browsers')
    : path.resolve(process.cwd(), 'resources', 'bin', 'playwright-browsers');

  if (!existsSync(browsersDir)) {
    throw new Error(`Bundled playwright-browsers directory not found at: ${browsersDir}`);
  }

  const entries = readdirSync(browsersDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('chromium_headless_shell')) continue;
    const candidateWin64 = path.join(
      browsersDir,
      entry.name,
      'chrome-headless-shell-win64',
      'chrome-headless-shell.exe',
    );
    if (existsSync(candidateWin64)) return candidateWin64;

    const candidateLinux = path.join(
      browsersDir,
      entry.name,
      'chrome-headless-shell-linux64',
      'chrome-headless-shell',
    );
    if (existsSync(candidateLinux)) return candidateLinux;
  }

  throw new Error(`Bundled chrome-headless-shell executable not found in: ${browsersDir}`);
}

export function getRenderWorkerPath(currentDir: string): string {
  const builtWorker = path.join(currentDir, 'render-worker.js');
  if (existsSync(builtWorker)) return builtWorker;

  // Prefer TS source when running from source (vitest/tsx) even if a stale .vite/build exists.
  const tsWorker = path.resolve(process.cwd(), 'src', 'main', 'render', 'renderWorker.ts');
  if (existsSync(tsWorker)) return tsWorker;

  return path.resolve(process.cwd(), '.vite', 'build', 'render-worker.js');
}

/**
 * Safely resolves a project-relative path (e.g. `assets/img.jpg`) inside `projectFolder`,
 * rejecting empty paths, root references, or any traversal/absolute path escaping `projectFolder`.
 */
export function resolveProjectPath(projectFolder: string, rel: string): string {
  const trimmed = rel.trim();
  if (!trimmed) {
    throw new Error('Project-relative path must not be empty');
  }
  const root = path.resolve(projectFolder);
  const candidate = path.resolve(root, trimmed);
  const relativeToRoot = path.relative(root, candidate);
  if (
    !relativeToRoot ||
    relativeToRoot === '.' ||
    relativeToRoot === '..' ||
    relativeToRoot.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativeToRoot)
  ) {
    throw new Error(`Path escapes project folder: ${rel}`);
  }
  return candidate;
}
