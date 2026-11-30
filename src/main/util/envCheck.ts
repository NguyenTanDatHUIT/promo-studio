import { accessSync, constants, mkdirSync, statfsSync } from 'node:fs';
import path from 'node:path';
import type { EnvCheckItem, EnvCheckReport } from '../../shared/ipc-contract';
import { detectClis } from '../llm';
import { PlaywrightFfmpegEngine } from '../render/playwrightFfmpegEngine';

const MIN_DISK_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB per 04-TECH-STACK & 21-SETTINGS-ONBOARDING

export async function runEnvironmentCheck(options: {
  projectsDir: string;
  voiceEngine: string;
  customCliPaths?: Partial<Record<'agy' | 'claude' | 'codex', string>>;
}): Promise<EnvCheckReport> {
  const items: EnvCheckItem[] = [];

  // 1. AI CLIs
  try {
    const clis = await detectClis({
      forceRefresh: true,
      customPaths: options.customCliPaths,
    });
    const available = clis.filter((c) => c.found && c.loggedIn !== false);
    if (available.length > 0) {
      items.push({
        id: 'cli',
        status: 'pass',
        detail: available.map((c) => `${c.id}${c.version ? ` (${c.version})` : ''}`).join(', '),
        action: 'none',
      });
    } else {
      const foundButNotLoggedIn = clis.filter((c) => c.found);
      items.push({
        id: 'cli',
        status: 'fail',
        detail:
          foundButNotLoggedIn.length > 0
            ? `Found ${foundButNotLoggedIn.map((c) => c.id).join(', ')} but not logged in`
            : 'No AI CLI found in PATH',
        action: 'install_cli',
      });
    }
  } catch (err) {
    items.push({
      id: 'cli',
      status: 'fail',
      detail: err instanceof Error ? err.message : String(err),
      action: 'install_cli',
    });
  }

  // 2. Render engine (Chrome Headless Shell + LGPL FFmpeg + bundled fonts)
  try {
    const engine = new PlaywrightFfmpegEngine();
    const status = await engine.prepare();
    items.push({
      id: 'engine',
      status: status.ready ? 'pass' : 'fail',
      detail: status.engineId,
      action: status.ready ? 'none' : 'repair_engine',
    });
  } catch (err) {
    items.push({
      id: 'engine',
      status: 'fail',
      detail: err instanceof Error ? err.message : String(err),
      action: 'repair_engine',
    });
  }

  // 3. Voice provider baseline readiness (Phase 1 reports configured source; full TTS added in Phase 4)
  items.push({
    id: 'voice',
    status: 'pass',
    detail: options.voiceEngine,
    action: 'none',
  });

  // 4. Projects directory writable check
  let projectsDirWritable = false;
  try {
    mkdirSync(options.projectsDir, { recursive: true });
    accessSync(options.projectsDir, constants.R_OK | constants.W_OK);
    projectsDirWritable = true;
    items.push({
      id: 'projects_dir',
      status: 'pass',
      detail: options.projectsDir,
      action: 'none',
    });
  } catch (err) {
    items.push({
      id: 'projects_dir',
      status: 'fail',
      detail: err instanceof Error ? err.message : String(err),
      action: 'change_setting',
    });
  }

  // 5. Disk free >= 5 GB
  try {
    const probePath = projectsDirWritable ? options.projectsDir : path.parse(options.projectsDir).root;
    const stats = statfsSync(probePath);
    const freeBytes = Number(stats.bavail) * Number(stats.bsize);
    const freeGb = (freeBytes / (1024 * 1024 * 1024)).toFixed(1);
    items.push({
      id: 'disk_space',
      status: freeBytes >= MIN_DISK_BYTES ? 'pass' : 'warn',
      detail: `${freeGb} GB`,
      action: freeBytes >= MIN_DISK_BYTES ? 'none' : 'change_setting',
    });
  } catch {
    items.push({
      id: 'disk_space',
      status: 'warn',
      detail: 'unknown',
      action: 'none',
    });
  }

  return {
    checkedAt: Date.now(),
    items,
  };
}
