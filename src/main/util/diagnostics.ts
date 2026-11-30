import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type {
  AppSettings,
  DiagnosticItemId,
  DiagnosticPreviewItem,
} from '../../shared/ipc-contract';
import { EventsRepo } from '../db/repos/eventsRepo';
import { ProjectsRepo } from '../db/repos/projectsRepo';
import { detectClis } from '../llm';
import { sanitizeLogString } from './log';
import { getChromiumHeadlessPath, getFfmpegPath } from './paths';
import { createZipArchive, type ZipEntryInput } from './zip';

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

interface DiagnosticsPayloadData {
  logs: Array<{ name: string; content: string }>;
  system: Record<string, unknown>;
  settings: Record<string, unknown>;
  events: { projectId: string | null; events: unknown[]; nodeRuns: unknown[] };
  fileTree: Array<{ path: string; sizeBytes: number }>;
}

function collectRecentRedactedLogs(logsDir: string, nowMs = Date.now()): Array<{ name: string; content: string }> {
  if (!existsSync(logsDir)) return [];
  const cutoff = nowMs - THREE_DAYS_MS;
  const results: Array<{ name: string; content: string }> = [];

  for (const name of readdirSync(logsDir).sort()) {
    if (!name.endsWith('.log')) continue;
    const full = path.join(logsDir, name);
    try {
      const st = statSync(full);
      if (!st.isFile() || st.mtimeMs < cutoff) continue;
      const raw = readFileSync(full, 'utf8');
      results.push({ name, content: sanitizeLogString(raw) });
    } catch {
      // Ignore unreadable log file
    }
  }
  return results;
}

function collectProjectFileTree(
  projectFolder: string | undefined,
): Array<{ path: string; sizeBytes: number }> {
  if (!projectFolder || !existsSync(projectFolder)) return [];
  const entries: Array<{ path: string; sizeBytes: number }> = [];

  const walk = (dir: string): void => {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      const rel = path.relative(projectFolder, full).replace(/\\/g, '/');
      if (item.isDirectory()) {
        walk(full);
      } else if (item.isFile()) {
        try {
          entries.push({ path: rel, sizeBytes: statSync(full).size });
        } catch {
          // Ignore stat error
        }
      }
    }
  };

  walk(projectFolder);
  return entries;
}

function redactSettingsForDiagnostics(settings: AppSettings): Record<string, unknown> {
  return {
    uiLanguage: settings.uiLanguage,
    theme: settings.theme,
    projectsDir: sanitizeLogString(settings.projectsDir),
    defaultCli: settings.defaultCli,
    agentAssignments: settings.agentAssignments,
    cliCustomPaths: Object.fromEntries(
      Object.entries(settings.cliCustomPaths).map(([k, v]) => [k, v ? sanitizeLogString(v) : v]),
    ),
    cliTimeoutSec: settings.cliTimeoutSec,
    voiceEngine: settings.voiceEngine,
    voiceId: settings.voiceId ?? null,
    voiceSpeed: settings.voiceSpeed,
    voiceAutoFallback: settings.voiceAutoFallback,
    voiceNumberStyle: settings.voiceNumberStyle,
    reviewStoryboard: settings.reviewStoryboard,
    reduceMotion: settings.reduceMotion,
    logLevel: settings.logLevel,
  };
}

async function buildDiagnosticsData(params: {
  db: DatabaseSync;
  logsDir: string;
  projectId?: string;
  settings: AppSettings;
  appVersion: string;
}): Promise<DiagnosticsPayloadData> {
  const logs = collectRecentRedactedLogs(params.logsDir);

  let detectedClis: unknown[];
  try {
    detectedClis = await detectClis({ customPaths: params.settings.cliCustomPaths });
  } catch {
    detectedClis = [];
  }

  let ffmpegAvailable: boolean;
  let chromiumAvailable: boolean;
  try {
    ffmpegAvailable = existsSync(getFfmpegPath());
  } catch {
    ffmpegAvailable = false;
  }
  try {
    chromiumAvailable = existsSync(getChromiumHeadlessPath());
  } catch {
    chromiumAvailable = false;
  }

  const system = {
    appVersion: params.appVersion,
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    cpus: os.cpus().length,
    totalMemMb: Math.round(os.totalmem() / (1024 * 1024)),
    freeMemMb: Math.round(os.freemem() / (1024 * 1024)),
    nodeVersion: process.versions.node,
    electronVersion: process.versions.electron ?? null,
    ffmpegAvailable,
    chromiumAvailable,
    detectedClis,
  };

  const settings = redactSettingsForDiagnostics(params.settings);

  const projectsRepo = new ProjectsRepo(params.db);
  const eventsRepo = new EventsRepo(params.db);
  const project = params.projectId ? projectsRepo.getById(params.projectId) : null;

  const events = project
    ? {
        projectId: project.id,
        events: eventsRepo.listEvents(project.id),
        nodeRuns: eventsRepo.listNodeRuns(project.id),
      }
    : { projectId: null, events: [], nodeRuns: [] };

  const fileTree = collectProjectFileTree(project?.folder);
  return { logs, system, settings, events, fileTree };
}

export async function previewDiagnostics(params: {
  db: DatabaseSync;
  logsDir: string;
  projectId?: string;
  settings: AppSettings;
  appVersion: string;
}): Promise<DiagnosticPreviewItem[]> {
  const data = await buildDiagnosticsData(params);

  const logsBytes = data.logs.reduce((sum, l) => sum + Buffer.byteLength(l.content, 'utf8'), 0);
  const systemBytes = Buffer.byteLength(JSON.stringify(data.system, null, 2), 'utf8');
  const settingsBytes = Buffer.byteLength(JSON.stringify(data.settings, null, 2), 'utf8');
  const eventsBytes = Buffer.byteLength(JSON.stringify(data.events, null, 2), 'utf8');
  const treeBytes = Buffer.byteLength(JSON.stringify(data.fileTree, null, 2), 'utf8');

  return [
    {
      id: 'logs',
      summary: `${data.logs.length} file(s)`,
      sizeBytes: logsBytes,
      includedByDefault: true,
    },
    {
      id: 'system',
      summary: `${String(data.system.platform)} ${String(data.system.arch)} · Node ${String(data.system.nodeVersion)}`,
      sizeBytes: systemBytes,
      includedByDefault: true,
    },
    {
      id: 'settings',
      summary: `${data.settings.voiceEngine as string} · ${data.settings.uiLanguage as string}`,
      sizeBytes: settingsBytes,
      includedByDefault: true,
    },
    {
      id: 'events',
      summary: `${data.events.events.length} event(s)`,
      sizeBytes: eventsBytes,
      includedByDefault: true,
    },
    {
      id: 'fileTree',
      summary: `${data.fileTree.length} file entry(s)`,
      sizeBytes: treeBytes,
      includedByDefault: true,
    },
  ];
}

export async function exportDiagnosticsBundle(params: {
  db: DatabaseSync;
  logsDir: string;
  outDir: string;
  projectId?: string;
  includeItems?: DiagnosticItemId[];
  outPath?: string;
  settings: AppSettings;
  appVersion: string;
}): Promise<{ zipPath: string; sizeBytes: number; includedItems: DiagnosticItemId[] }> {
  const selected = new Set<DiagnosticItemId>(
    params.includeItems && params.includeItems.length > 0
      ? params.includeItems
      : ['logs', 'system', 'settings', 'events', 'fileTree'],
  );

  const data = await buildDiagnosticsData(params);
  const entries: ZipEntryInput[] = [];

  if (selected.has('logs')) {
    if (data.logs.length === 0) {
      entries.push({ name: 'logs/README.txt', data: Buffer.from('No recent logs in last 3 days.\n', 'utf8') });
    } else {
      for (const l of data.logs) {
        entries.push({ name: `logs/${l.name}`, data: Buffer.from(l.content, 'utf8') });
      }
    }
  }
  if (selected.has('system')) {
    entries.push({
      name: 'system.json',
      data: Buffer.from(JSON.stringify(data.system, null, 2), 'utf8'),
    });
  }
  if (selected.has('settings')) {
    entries.push({
      name: 'settings.redacted.json',
      data: Buffer.from(JSON.stringify(data.settings, null, 2), 'utf8'),
    });
  }
  if (selected.has('events')) {
    entries.push({
      name: 'events.json',
      data: Buffer.from(JSON.stringify(data.events, null, 2), 'utf8'),
    });
  }
  if (selected.has('fileTree')) {
    entries.push({
      name: 'file-tree.json',
      data: Buffer.from(JSON.stringify(data.fileTree, null, 2), 'utf8'),
    });
  }

  mkdirSync(params.outDir, { recursive: true });
  const zipPath =
    params.outPath ||
    path.join(params.outDir, `promo-studio-diagnostics-${Date.now()}.zip`);
  const sizeBytes = createZipArchive(entries, zipPath);

  return {
    zipPath,
    sizeBytes,
    includedItems: Array.from(selected),
  };
}
