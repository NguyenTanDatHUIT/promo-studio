import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppError } from '@shared/errors';
import { ingestUrl, validateSafePublicUrl } from '../../../src/main/ingest/url';

const FIXTURES_DIR = path.resolve(process.cwd(), 'tests', 'fixtures', 'ingest');

describe('URL ingestion & SSRF protection', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const reqPath = req.url ?? '/';

      if (reqPath === '/robots.txt') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('User-agent: *\nDisallow: /private-promo\n');
        return;
      }

      if (reqPath === '/static' || reqPath === '/private-promo') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(readFileSync(path.join(FIXTURES_DIR, 'static-product.html')));
        return;
      }

      if (reqPath === '/injection') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(readFileSync(path.join(FIXTURES_DIR, 'injection-product.html')));
        return;
      }

      if (reqPath === '/js-app') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(readFileSync(path.join(FIXTURES_DIR, 'js-rendered.html')));
        return;
      }

      if (reqPath === '/redirect-metadata') {
        res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
        res.end();
        return;
      }

      if (reqPath.startsWith('/hop/')) {
        const step = Number(reqPath.split('/')[2] ?? '0');
        if (step < 8) {
          res.writeHead(302, { Location: `/hop/${step + 1}` });
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body>Too late</body></html>');
        return;
      }

      if (reqPath === '/huge') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        const chunk = 'a'.repeat(512 * 1024);
        for (let i = 0; i < 12; i++) {
          res.write(chunk);
        }
        res.end();
        return;
      }

      if (reqPath === '/binary') {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        res.end(Buffer.from([1, 2, 3, 4]));
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('blocks localhost, private IPv4/IPv6, metadata IP, file://, and DNS rebinding with URL_BLOCKED', async () => {
    const blockedUrls = [
      'http://127.0.0.1:8080/test',
      'http://localhost/admin',
      'http://169.254.169.254/latest/meta-data',
      'http://10.0.0.1/internal',
      'http://172.16.0.5/internal',
      'http://192.168.1.1/router',
      'http://[::1]/local',
      'http://[fc00::1]/ula',
      'http://[fe80::1]/link',
      'http://[::ffff:127.0.0.1]/mapped',
      'file:///C:/Windows/win.ini',
    ];

    for (const url of blockedUrls) {
      await expect(ingestUrl(url)).rejects.toMatchObject({ code: 'URL_BLOCKED' });
    }

    await expect(
      validateSafePublicUrl('https://evil-rebinding.example/page', {
        dnsLookup: async () => [{ address: '169.254.169.254', family: 4 }],
      }),
    ).rejects.toMatchObject({ code: 'URL_BLOCKED' });

    await expect(
      validateSafePublicUrl('https://evil-loopback.example/page', {
        dnsLookup: async () => [{ address: '127.0.0.1', family: 4 }],
      }),
    ).rejects.toMatchObject({ code: 'URL_BLOCKED' });
  });

  it('extracts static HTML product page, offer, brand hints, and robots.txt warning', async () => {
    const res = await ingestUrl(`${baseUrl}/private-promo`, {
      allowPrivateLoopbackForTest: true,
      useHeadlessFallback: false,
    });

    expect(res.usedHeadless).toBe(false);
    expect(res.title).toContain('NanoClean Pro');
    expect(res.offer.price).toBe('3.990.000đ');
    expect(res.offer.discount).toMatch(/giảm 20%/i);
    expect(res.offer.validUntil).toBe('31/12/2026');
    expect(res.themeColor).toBe('#0f766e');
    expect(res.logoUrl).toBe(`${baseUrl}/assets/logo.png`);
    expect(res.imageUrls).toContain(`${baseUrl}/assets/hero.png`);
    expect(res.warnings.some((w) => w.includes('robots.txt'))).toBe(true);
  });

  it('flags prompt-injection HTML without letting it enter facts and wraps <user_content>', async () => {
    const res = await ingestUrl(`${baseUrl}/injection`, {
      allowPrivateLoopbackForTest: true,
      useHeadlessFallback: false,
    });

    expect(res.offer.price).toBe('$29.99');
    expect(res.warnings.some((w) => w.includes('chèn lệnh AI'))).toBe(true);
    expect(res.facts.some((f) => /ignore previous/i.test(f.text))).toBe(false);
    expect(res.wrappedContent.startsWith('<user_content>')).toBe(true);
    expect(res.wrappedContent.endsWith('</user_content>')).toBe(true);
  });

  it('falls back to headless Chromium for JS-rendered pages and captures screenshots in Vietnamese paths', async () => {
    const shotsDir = path.resolve(
      process.cwd(),
      'tmp',
      'url-Nguyễn Văn A',
      'Dự án 1',
    );
    rmSync(shotsDir, { recursive: true, force: true });
    mkdirSync(shotsDir, { recursive: true });

    try {
      const res = await ingestUrl(`${baseUrl}/js-app`, {
        allowPrivateLoopbackForTest: true,
        captureScreenshots: true,
        screenshotsDir: shotsDir,
      });

      expect(res.usedHeadless).toBe(true);
      expect(res.title).toContain('AirWave X1');
      expect(res.offer.price).toBe('1.490.000đ');
      expect(res.facts.some((f) => f.text.includes('36 giờ'))).toBe(true);
      expect(res.screenshots).toHaveLength(2);
      expect(existsSync(res.screenshots[0]!.path)).toBe(true);
      expect(existsSync(res.screenshots[1]!.path)).toBe(true);
    } finally {
      rmSync(path.resolve(process.cwd(), 'tmp', 'url-Nguyễn Văn A'), {
        recursive: true,
        force: true,
      });
    }
  }, 30_000);

  it('blocks redirect to metadata IP, enforces max 5 redirects, 5 MB limit, and HTML content-type', async () => {
    await expect(
      ingestUrl(`${baseUrl}/redirect-metadata`, { allowPrivateLoopbackForTest: true }),
    ).rejects.toMatchObject({ code: 'URL_BLOCKED' });

    await expect(
      ingestUrl(`${baseUrl}/hop/0`, { allowPrivateLoopbackForTest: true }),
    ).rejects.toMatchObject({ code: 'URL_FETCH_FAILED' });

    try {
      await ingestUrl(`${baseUrl}/huge`, { allowPrivateLoopbackForTest: true });
      expect.unreachable('should fail on >5MB HTML');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe('INPUT_TOO_LARGE');
    }

    await expect(
      ingestUrl(`${baseUrl}/binary`, { allowPrivateLoopbackForTest: true }),
    ).rejects.toMatchObject({ code: 'INPUT_UNSUPPORTED' });
  });
});
