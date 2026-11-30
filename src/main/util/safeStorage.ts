import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { safeStorage } from 'electron';

export interface SecretBackend {
  isAvailable(): boolean;
  encrypt(plain: string): string;
  decrypt(encoded: string): string;
}

const electronSecretBackend: SecretBackend = {
  isAvailable: () => safeStorage.isEncryptionAvailable(),
  encrypt: (plain: string) => safeStorage.encryptString(plain).toString('base64'),
  decrypt: (encoded: string) => safeStorage.decryptString(Buffer.from(encoded, 'base64')),
};

export class SecretStore {
  private readonly filePath: string;
  private readonly backend: SecretBackend;

  constructor(userDataDir: string, backend: SecretBackend = electronSecretBackend) {
    this.filePath = path.join(userDataDir, 'secrets.json');
    this.backend = backend;
  }

  private readMap(): Record<string, string> {
    if (!existsSync(this.filePath)) return {};
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, string>;
      }
    } catch {
      // Corrupt secret store treated as empty
    }
    return {};
  }

  private writeMap(map: Record<string, string>): void {
    mkdirSync(path.dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(map, null, 2), 'utf8');
  }

  setSecret(key: string, value: string): void {
    if (!this.backend.isAvailable()) {
      throw new Error('OS encryption (safeStorage) is not available');
    }
    const map = this.readMap();
    map[key] = this.backend.encrypt(value);
    this.writeMap(map);
  }

  getSecret(key: string): string | null {
    const map = this.readMap();
    const encoded = map[key];
    if (!encoded) return null;
    if (!this.backend.isAvailable()) return null;
    try {
      return this.backend.decrypt(encoded);
    } catch {
      return null;
    }
  }

  hasSecret(key: string): boolean {
    const map = this.readMap();
    return Boolean(map[key]);
  }

  deleteSecret(key: string): boolean {
    const map = this.readMap();
    if (!(key in map)) return false;
    delete map[key];
    this.writeMap(map);
    return true;
  }
}
