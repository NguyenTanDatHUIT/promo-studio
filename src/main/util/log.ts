import { appendFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pino, { type DestinationStream, type Logger } from 'pino';

export type LogScope = 'main' | 'ipc' | 'llm' | 'ingest' | 'tts' | 'render' | 'ui';
export type AppLogLevel = 'info' | 'debug';

const MAX_LOG_BYTES = 20 * 1024 * 1024;
const RETENTION_DAYS = 14;
const USER_HOME = os.homedir();

export function sanitizeLogString(input: string): string {
  let out = input;
  if (USER_HOME) {
    out = out.split(USER_HOME).join('~');
    out = out.split(USER_HOME.toLowerCase()).join('~');
  }
  out = out.replace(/\bsk-[A-Za-z0-9_-]{4,}\b/g, '[REDACTED_KEY]');
  out = out.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  return out;
}

function sanitizeValue(val: unknown): unknown {
  if (typeof val === 'string') return sanitizeLogString(val);
  if (Array.isArray(val)) return val.map(sanitizeValue);
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (/^(apiKey|token|authorization|cookie|secret|password)$/i.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeValue(v);
      }
    }
    return out;
  }
  return val;
}

function pruneOldLogs(logsDir: string, nowMs: number): void {
  if (!existsSync(logsDir)) return;
  const cutoffMs = nowMs - RETENTION_DAYS * 24 * 60 * 60 * 1000;
  for (const entry of readdirSync(logsDir)) {
    if (!entry.startsWith('app-') || !entry.endsWith('.log')) continue;
    const full = path.join(logsDir, entry);
    try {
      const st = statSync(full);
      if (st.mtimeMs < cutoffMs) {
        unlinkSync(full);
      }
    } catch {
      // ignore prune error
    }
  }
}

function resolveLogFilePath(logsDir: string, now: Date): string {
  const dateStr = now.toISOString().slice(0, 10);
  const basePath = path.join(logsDir, `app-${dateStr}.log`);
  if (!existsSync(basePath)) return basePath;
  try {
    if (statSync(basePath).size < MAX_LOG_BYTES) return basePath;
  } catch {
    return basePath;
  }
  for (let idx = 1; idx < 100; idx++) {
    const rotated = path.join(logsDir, `app-${dateStr}.${idx}.log`);
    if (!existsSync(rotated) || statSync(rotated).size < MAX_LOG_BYTES) {
      return rotated;
    }
  }
  return basePath;
}

export function createAppLogger(logsDir: string, level: AppLogLevel = 'info'): {
  logger: Logger;
  setLevel: (lvl: AppLogLevel) => void;
  getLogsDir: () => string;
} {
  mkdirSync(logsDir, { recursive: true });
  pruneOldLogs(logsDir, Date.now());

  const destination: DestinationStream = {
    write(chunk: string) {
      const sanitized = sanitizeLogString(chunk);
      const target = resolveLogFilePath(logsDir, new Date());
      appendFileSync(target, sanitized, 'utf8');
    },
  };

  const logger = pino(
    {
      level,
      base: undefined,
      timestamp: () => `,"time":${Date.now()}`,
      redact: {
        paths: [
          'apiKey',
          'token',
          'authorization',
          'cookie',
          'secret',
          'password',
          '*.apiKey',
          '*.token',
          '*.authorization',
          '*.cookie',
        ],
        censor: '[REDACTED]',
      },
      hooks: {
        logMethod(args, method) {
          const sanitizedArgs = args.map((a) => sanitizeValue(a));
          method.apply(this, sanitizedArgs as Parameters<typeof method>);
        },
      },
    },
    destination,
  );

  return {
    logger,
    setLevel: (lvl: AppLogLevel) => {
      logger.level = lvl;
    },
    getLogsDir: () => logsDir,
  };
}
