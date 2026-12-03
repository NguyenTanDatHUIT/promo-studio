import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  classifyHttpStatus,
  parseRetryAfterMs,
  safeFetchBytes,
} from '../../../src/main/ingest/url';
import { translateError } from '../../../src/renderer/i18n';

const HTML = ['text/html'] as const;

describe('Lỗi tải trang web: phân loại nguyên nhân + tự thử lại', () => {
  let server: http.Server;
  let baseUrl = '';
  const hits = new Map<string, number>();

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const p = req.url ?? '/';
      hits.set(p, (hits.get(p) ?? 0) + 1);
      const count = hits.get(p)!;
      if (p === '/forbidden') {
        res.writeHead(403);
        res.end();
        return;
      }
      if (p === '/rate-once') {
        // Lần đầu 429, lần sau trả trang bình thường.
        if (count === 1) {
          res.writeHead(429, { 'Retry-After': '1' });
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body>ok</body></html>');
        return;
      }
      if (p === '/rate-always') {
        res.writeHead(429, { 'Retry-After': '1' });
        res.end();
        return;
      }
      if (p === '/missing') {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(500);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const fetchOpts = { maxBytes: 100_000, acceptMimePrefixes: HTML, allowPrivateLoopbackForTest: true };

  it('phân loại mã HTTP', () => {
    expect(classifyHttpStatus(403)).toBe('blocked');
    expect(classifyHttpStatus(401)).toBe('blocked');
    expect(classifyHttpStatus(429)).toBe('rateLimited');
    expect(classifyHttpStatus(404)).toBe('notFound');
    expect(classifyHttpStatus(503)).toBe('unavailable');
    expect(classifyHttpStatus(418)).toBe('http');
  });

  it('đọc Retry-After và giới hạn thời gian chờ', () => {
    expect(parseRetryAfterMs(null)).toBe(3_000);
    expect(parseRetryAfterMs('2')).toBe(2_000);
    expect(parseRetryAfterMs('120')).toBe(8_000);
    expect(parseRetryAfterMs('0')).toBe(500);
  });

  it('403 → blocked kèm mã HTTP, 404 → notFound', async () => {
    await expect(safeFetchBytes(`${baseUrl}/forbidden`, fetchOpts)).rejects.toMatchObject({
      code: 'URL_FETCH_FAILED',
      params: { status: 403, reason: 'blocked' },
    });
    await expect(safeFetchBytes(`${baseUrl}/missing`, fetchOpts)).rejects.toMatchObject({
      params: { status: 404, reason: 'notFound' },
    });
  });

  it('429 thì tự thử lại một lần; vẫn 429 thì báo rateLimited', async () => {
    const ok = await safeFetchBytes(`${baseUrl}/rate-once`, fetchOpts);
    expect(ok.body.toString()).toContain('ok');
    expect(hits.get('/rate-once')).toBe(2);

    await expect(safeFetchBytes(`${baseUrl}/rate-always`, fetchOpts)).rejects.toMatchObject({
      params: { status: 429, reason: 'rateLimited' },
    });
    expect(hits.get('/rate-always')).toBe(2);
  }, 15_000);

  it('giao diện hiển thị thông báo đúng nguyên nhân', () => {
    expect(translateError('vi', 'URL_FETCH_FAILED', { reason: 'blocked', status: 403 })).toContain(
      'chặn truy cập tự động (mã 403)',
    );
    expect(translateError('vi', 'URL_FETCH_FAILED', { reason: 'rateLimited', status: 429 })).toContain(
      'chờ vài phút',
    );
    // Không có reason / reason lạ → thông báo chung như cũ.
    expect(translateError('vi', 'URL_FETCH_FAILED')).toContain('Không tải được trang web');
    expect(translateError('vi', 'URL_FETCH_FAILED', { reason: 'xyz' })).toContain('Không tải được trang web');
  });
});
