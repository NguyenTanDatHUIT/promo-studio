import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LlmCliError, type CliId } from './types';

export const MAX_STDOUT_BYTES = 5 * 1024 * 1024;
export const MAX_STDERR_BYTES = 1024 * 1024;
export const HARD_TIMEOUT_GRACE_SEC = 15;

export interface SpawnSpec {
  command: string;
  args: string[];
}

export interface ProcessRunOptions {
  commandPath: string;
  args: string[];
  cwd: string;
  stdinText?: string;
  timeoutMs: number;
  maxStdoutBytes?: number;
  signal?: AbortSignal;
  env?: NodeJS.ProcessEnv;
}

export interface ProcessRunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
}

function tryResolveClaudeNativeExe(cmdPath: string): string | null {
  if (!/claude\.cmd$/i.test(cmdPath)) return null;
  const candidate = path.join(
    path.dirname(cmdPath),
    'node_modules',
    '@anthropic-ai',
    'claude-code',
    'bin',
    'claude.exe',
  );
  return existsSync(candidate) ? candidate : null;
}

/**
 * Resolves a CLI executable path safely via user override or `where.exe` / `which`.
 * On Windows, prefers native `.exe` (including `claude.exe` beside `claude.cmd`) over `.cmd`.
 */
export async function resolveCliExecutable(
  cliId: CliId,
  customPath?: string,
): Promise<string | null> {
  const trimmedCustom = customPath?.trim();
  if (trimmedCustom) {
    if (existsSync(trimmedCustom)) {
      const resolved = path.resolve(trimmedCustom);
      return tryResolveClaudeNativeExe(resolved) ?? resolved;
    }
    return null;
  }

  const locator = process.platform === 'win32' ? 'where.exe' : 'which';
  const res = spawnSync(locator, [cliId], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    timeout: 5_000,
  });

  if (res.status !== 0 || !res.stdout) {
    return null;
  }

  const candidates = res.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && existsSync(line));

  if (candidates.length === 0) {
    return null;
  }

  if (process.platform === 'win32') {
    const exeMatch = candidates.find((c) => /\.exe$/i.test(c));
    if (exeMatch) return exeMatch;

    const cmdMatch = candidates.find((c) => /\.(cmd|bat)$/i.test(c));
    if (cmdMatch) {
      return tryResolveClaudeNativeExe(cmdMatch) ?? cmdMatch;
    }
  }

  return candidates[0] ?? null;
}

/**
 * Builds a shell:false spawn specification for `.exe`, `.cmd`/`.bat`, or `.js`/`.mjs` scripts.
 */
export function buildSpawnSpec(resolvedPath: string, args: string[]): SpawnSpec {
  if (/\.(mjs|cjs|js)$/i.test(resolvedPath)) {
    return {
      command: process.execPath,
      args: [resolvedPath, ...args],
    };
  }

  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(resolvedPath)) {
    const comSpec = process.env.ComSpec || 'cmd.exe';
    return {
      command: comSpec,
      args: ['/d', '/s', '/c', resolvedPath, ...args],
    };
  }

  return {
    command: resolvedPath,
    args,
  };
}

export function killProcessTree(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)], {
      shell: false,
      windowsHide: true,
      stdio: 'ignore',
    });
    return;
  }

  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // Process already exited.
  }
}

export function createIsolatedTempDir(prefix: string): string {
  return mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function cleanupTempDir(dirPath: string): void {
  try {
    rmSync(dirPath, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors on locked temp files.
  }
}

export function ensureWorkingDir(cwd: string): void {
  if (!existsSync(cwd)) {
    mkdirSync(cwd, { recursive: true });
  }
}

export async function runCliProcess(opts: ProcessRunOptions): Promise<ProcessRunResult> {
  if (opts.signal?.aborted) {
    throw new LlmCliError('RENDER_CANCELLED', 'CLI execution was cancelled before start');
  }

  ensureWorkingDir(opts.cwd);
  const spec = buildSpawnSpec(opts.commandPath, opts.args);
  const maxStdoutBytes = opts.maxStdoutBytes ?? MAX_STDOUT_BYTES;
  const startedAt = Date.now();

  return await new Promise<ProcessRunResult>((resolve, reject) => {
    let settled = false;
    let timedOut = false;
    let aborted = false;
    let stdoutOverflow = false;

    const child = spawn(spec.command, spec.args, {
      shell: false,
      cwd: opts.cwd,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: opts.env ?? process.env,
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;

    const cleanupListeners = (): void => {
      clearTimeout(timer);
      if (opts.signal && onAbort) {
        opts.signal.removeEventListener('abort', onAbort);
      }
    };

    const failWith = (err: LlmCliError): void => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      reject(err);
    };

    const onAbort = (): void => {
      aborted = true;
      killProcessTree(child.pid);
      failWith(new LlmCliError('RENDER_CANCELLED', 'CLI execution cancelled by caller'));
    };

    if (opts.signal) {
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child.pid);
      failWith(
        new LlmCliError('CLI_TIMEOUT', `CLI timed out after ${opts.timeoutMs}ms`, {
          timeoutMs: opts.timeoutMs,
        }),
      );
    }, opts.timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > maxStdoutBytes) {
        stdoutOverflow = true;
        killProcessTree(child.pid);
        failWith(
          new LlmCliError(
            'LLM_BAD_JSON',
            `CLI stdout exceeded ${maxStdoutBytes} byte limit`,
            { maxBytes: maxStdoutBytes },
          ),
        );
        return;
      }
      stdoutChunks.push(chunk);
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderrBytes >= MAX_STDERR_BYTES) return;
      const remaining = MAX_STDERR_BYTES - stderrBytes;
      const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
      stderrBytes += slice.length;
      stderrChunks.push(slice);
    });

    child.stdin.on('error', () => {
      // Child may exit before consuming all of stdin; handled via close event.
    });

    child.on('error', (err) => {
      failWith(
        new LlmCliError('CLI_NOT_FOUND', `Failed to launch CLI: ${err.message}`, undefined, err),
      );
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      if (timedOut || aborted || stdoutOverflow) return;

      resolve({
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
        exitCode: code,
        durationMs: Date.now() - startedAt,
      });
    });

    if (opts.stdinText !== undefined) {
      child.stdin.write(opts.stdinText, 'utf8');
    }
    child.stdin.end();
  });
}

const QUOTA_PATTERNS = [
  /\bquota\b/i,
  /rate[\s_-]?limit/i,
  /too many requests/i,
  /\b429\b/,
  /insufficient[\s_-]?quota/i,
  /usage limit/i,
  /limit reached/i,
  /credit balance/i,
];

const NOT_LOGGED_IN_PATTERNS = [
  /not logged in/i,
  /not authenticated/i,
  /login required/i,
  /please log ?in/i,
  /run [`'"]?(claude auth login|codex login|agy login)/i,
  /\bunauthorized\b/i,
  /\bunauthenticated\b/i,
  /\b401\b/,
  /invalid api key/i,
  /authentication failed/i,
  /expired token/i,
  /terms of service/i,
];

const TIMEOUT_PATTERNS = [/timed out/i, /print_timeout/i];

export function classifyCliErrorText(
  cliId: CliId,
  exitCode: number | null,
  combinedOutput: string,
): LlmCliError {
  if (QUOTA_PATTERNS.some((re) => re.test(combinedOutput))) {
    return new LlmCliError('CLI_QUOTA', `${cliId} CLI quota or rate limit exceeded`, {
      cli: cliId,
    });
  }

  if (NOT_LOGGED_IN_PATTERNS.some((re) => re.test(combinedOutput))) {
    return new LlmCliError('CLI_NOT_LOGGED_IN', `${cliId} CLI is not logged in`, {
      cli: cliId,
    });
  }

  if (TIMEOUT_PATTERNS.some((re) => re.test(combinedOutput))) {
    return new LlmCliError('CLI_TIMEOUT', `${cliId} CLI timed out`, {
      cli: cliId,
    });
  }

  const nonEmptyLines = combinedOutput
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const firstErrorLine =
    nonEmptyLines.find((l) => /^error\b/i.test(l)) ?? nonEmptyLines[0];
  const safeDetail = firstErrorLine ? `: ${firstErrorLine.slice(0, 160)}` : '';

  return new LlmCliError(
    'LLM_UNAVAILABLE',
    `${cliId} CLI failed with exit code ${exitCode ?? 'unknown'}${safeDetail}`,
    {
      cli: cliId,
      exitCode: exitCode ?? -1,
    },
  );
}
