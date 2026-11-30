import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createAppLogger } from '../../../src/main/util/log';
import { SecretStore } from '../../../src/main/util/safeStorage';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-util');

describe('Phase 1 Logging Redaction & SecretStore', () => {
  afterEach(() => {
    rmSync(TMP_ROOT, { recursive: true, force: true });
  });

  it('redacts api keys, tokens, and user home paths from JSON log files', () => {
    const logsDir = path.join(TMP_ROOT, 'logs');
    mkdirSync(logsDir, { recursive: true });
    const { logger } = createAppLogger(logsDir, 'info');

    logger.info({
      scope: 'ipc',
      apiKey: 'sk-TEST-12345',
      token: 'tok-999',
      authorization: 'Bearer secret-abc',
      homeSample: `${os.homedir()}\\Documents\\test`,
      msg: 'Testing sk-TEST-98765 redaction',
    });

    const files = readdirSync(logsDir).filter((f) => f.endsWith('.log'));
    expect(files.length).toBe(1);
    const content = readFileSync(path.join(logsDir, files[0]!), 'utf8');
    expect(content).not.toContain('sk-TEST-12345');
    expect(content).not.toContain('sk-TEST-98765');
    expect(content).not.toContain('tok-999');
    expect(content).not.toContain('secret-abc');
    expect(content).not.toContain(os.homedir());
    expect(content).toContain('[REDACTED]');
    expect(content).toContain('~');
  });

  it('stores, retrieves, and truly deletes encrypted secrets', () => {
    const storeDir = path.join(TMP_ROOT, 'userData');
    const store = new SecretStore(storeDir, {
      isAvailable: () => true,
      encrypt: (plain) => Buffer.from(`enc:${plain}`, 'utf8').toString('base64'),
      decrypt: (encoded) => {
        const dec = Buffer.from(encoded, 'base64').toString('utf8');
        return dec.replace(/^enc:/, '');
      },
    });

    store.setSecret('elevenlabs', 'sk-TEST-SECRET');
    expect(store.hasSecret('elevenlabs')).toBe(true);
    expect(store.getSecret('elevenlabs')).toBe('sk-TEST-SECRET');

    const rawFile = readFileSync(path.join(storeDir, 'secrets.json'), 'utf8');
    expect(rawFile).not.toContain('sk-TEST-SECRET');

    expect(store.deleteSecret('elevenlabs')).toBe(true);
    expect(store.hasSecret('elevenlabs')).toBe(false);
    expect(store.getSecret('elevenlabs')).toBeNull();
  });
});
