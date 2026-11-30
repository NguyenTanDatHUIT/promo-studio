import dns from 'node:dns/promises';
import { existsSync, mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { AppError } from '@shared/errors';
import * as cheerio from 'cheerio';
import { chromium } from 'playwright-core';
import { Agent, fetch as undiciFetch, type Dispatcher } from 'undici';
import { getChromiumHeadlessPath } from '../util/paths';
import {
  cleanExtractedText,
  extractDeterministicFactsAndOffer,
  wrapUntrustedContent,
  type ExtractedOffer,
  type FactItem,
} from './facts';
import { detectPii, type PiiFinding } from './pii';

export const URL_FETCH_TIMEOUT_MS = 20_000;
export const HEADLESS_RENDER_TIMEOUT_MS = 12_000;
export const MAX_HTML_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_REDIRECTS = 5;
export const MAX_PAGE_IMAGES = 6;

export interface UrlDnsLookupResult {
  address: string;
  family: 4 | 6;
}

export type DnsLookupFn = (hostname: string) => Promise<UrlDnsLookupResult[]>;

export interface IngestUrlOptions {
  captureScreenshots?: boolean;
  screenshotsDir?: string;
  useHeadlessFallback?: boolean;
  signal?: AbortSignal;
  /** @internal Test hook to verify DNS rebinding without live DNS. */
  dnsLookup?: DnsLookupFn;
  /** @internal Test hook ONLY for local loopback fixture server tests. */
  allowPrivateLoopbackForTest?: boolean;
}

export interface IngestUrlScreenshot {
  kind: 'desktop' | 'mobile';
  path: string;
  width: number;
  height: number;
}

export interface IngestUrlResult {
  url: string;
  finalUrl: string;
  title: string;
  description: string;
  text: string;
  wrappedContent: string;
  facts: FactItem[];
  offer: ExtractedOffer;
  warnings: string[];
  piiFindings: PiiFinding[];
  logoUrl?: string;
  imageUrls: string[];
  themeColor?: string;
  detectedFonts: string[];
  screenshots: IngestUrlScreenshot[];
  usedHeadless: boolean;
}

const BLOCKED_HOSTNAMES = new Set(['localhost', 'localhost.localdomain', 'ip6-localhost', 'ip6-loopback']);

const COOKIE_HIDE_CSS = `
  [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i],
  [aria-label*="cookie" i], .intercom-lightweight-app { display: none !important; }
`;

const EXECUTABLE_URL_EXT = /\.(exe|msi|bat|cmd|ps1|sh|dll|scr|vbs|jar|dmg|pkg)(\?|$)/i;

function ipv4ToUint32(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number(part);
    if (num < 0 || num > 255) return null;
    value = (value * 256 + num) >>> 0;
  }
  return value;
}

function isBlockedIpv4(ip: string, allowLoopback = false): boolean {
  const num = ipv4ToUint32(ip);
  if (num === null) return true;

  const first = (num >>> 24) & 0xff;
  const second = (num >>> 16) & 0xff;

  if (first === 127) return !allowLoopback; // 127.0.0.0/8 loopback
  if (first === 0) return true; // 0.0.0.0/8
  if (first === 10) return true; // 10.0.0.0/8
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 CGNAT
  if (first === 169 && second === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12
  if (first === 192 && second === 168) return true; // 192.168.0.0/16
  if (first >= 224) return true; // multicast & reserved (224.0.0.0/4+)
  return false;
}

function extractMappedIpv4FromIpv6(ip: string): string | null {
  const normalized = ip.toLowerCase();
  const mappedPrefix = '::ffff:';
  if (!normalized.startsWith(mappedPrefix)) return null;
  const rest = normalized.slice(mappedPrefix.length);
  if (net.isIPv4(rest)) return rest;
  const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(rest);
  if (hexMatch) {
    const hi = parseInt(hexMatch[1]!, 16);
    const lo = parseInt(hexMatch[2]!, 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }
  return null;
}

export function isBlockedIpAddress(ip: string, allowLoopback = false): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').split('%')[0] ?? '';
  const family = net.isIP(clean);
  if (family === 4) {
    return isBlockedIpv4(clean, allowLoopback);
  }
  if (family === 6) {
    const lower = clean.toLowerCase();
    if (lower === '::' || lower === '0:0:0:0:0:0:0:0') return true;
    if (lower === '::1' || lower === '0:0:0:0:0:0:0:1') return !allowLoopback;
    const mappedIpv4 = extractMappedIpv4FromIpv6(lower);
    if (mappedIpv4) return isBlockedIpv4(mappedIpv4, allowLoopback);

    // fc00::/7 (unique local) -> first byte 0xfc or 0xfd
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    // fe80::/10 (link-local) -> fe80..febf
    if (/^fe[89ab]/i.test(lower)) return true;
    // ff00::/8 (multicast)
    if (lower.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function defaultDnsLookup(hostname: string): Promise<UrlDnsLookupResult[]> {
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  return records.map((r) => ({
    address: r.address,
    family: r.family === 6 ? 6 : 4,
  }));
}

/**
 * Validates URL scheme, hostname, and all DNS-resolved IP addresses against the SSRF blocklist.
 * Returns the first validated IP so callers can pin connections against DNS rebinding.
 */
export async function validateSafePublicUrl(
  rawUrl: string,
  options?: Pick<IngestUrlOptions, 'dnsLookup' | 'allowPrivateLoopbackForTest'>,
): Promise<{ parsed: URL; pinnedIp: UrlDnsLookupResult }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new AppError('URL_BLOCKED', { url: rawUrl });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError('URL_BLOCKED', { url: rawUrl });
  }

  if (parsed.username || parsed.password) {
    throw new AppError('URL_BLOCKED', { url: rawUrl });
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  const allowLoopback = Boolean(options?.allowPrivateLoopbackForTest);

  if (!hostname) {
    throw new AppError('URL_BLOCKED', { url: rawUrl });
  }

  if (
    !allowLoopback &&
    (BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal'))
  ) {
    throw new AppError('URL_BLOCKED', { url: rawUrl });
  }

  const bareHost = hostname.replace(/^\[|\]$/g, '');
  const literalFamily = net.isIP(bareHost);
  if (literalFamily === 4 || literalFamily === 6) {
    if (isBlockedIpAddress(bareHost, allowLoopback)) {
      throw new AppError('URL_BLOCKED', { url: rawUrl });
    }
    return {
      parsed,
      pinnedIp: { address: bareHost, family: literalFamily === 6 ? 6 : 4 },
    };
  }

  const lookupFn = options?.dnsLookup ?? defaultDnsLookup;
  let records: UrlDnsLookupResult[];
  try {
    records = await lookupFn(hostname);
  } catch (err) {
    throw new AppError('URL_FETCH_FAILED', { url: rawUrl }, err);
  }

  if (records.length === 0) {
    throw new AppError('URL_FETCH_FAILED', { url: rawUrl });
  }

  for (const record of records) {
    if (isBlockedIpAddress(record.address, allowLoopback)) {
      throw new AppError('URL_BLOCKED', { url: rawUrl });
    }
  }

  return { parsed, pinnedIp: records[0]! };
}

function createPinnedDispatcher(pinnedIp: UrlDnsLookupResult): Dispatcher {
  return new Agent({
    connect: {
      lookup(_hostname, opts, cb) {
        const cbAny = cb as unknown as (
          err: Error | null,
          address: string | Array<{ address: string; family: number }>,
          family?: number,
        ) => void;
        if (opts && (opts as { all?: boolean }).all) {
          cbAny(null, [{ address: pinnedIp.address, family: pinnedIp.family }]);
          return;
        }
        cbAny(null, pinnedIp.address, pinnedIp.family);
      },
    },
  });
}

async function readStreamWithLimit(
  body: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel(): Promise<void>; releaseLock(): void } } | null,
  maxBytes: number,
  url: string,
): Promise<Buffer> {
  if (!body) return Buffer.alloc(0);
  const reader = body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new AppError('INPUT_TOO_LARGE', {
          max: `${Math.round(maxBytes / (1024 * 1024))} MB`,
          url,
        });
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, total);
}

/**
 * Fetches an HTTP(S) resource with SSRF validation on the initial URL and every redirect hop,
 * pinning the socket to the verified IP and enforcing timeout + stream size limits.
 */
export async function safeFetchBytes(
  rawUrl: string,
  opts: {
    maxBytes: number;
    acceptMimePrefixes: readonly string[];
    timeoutMs?: number;
    maxRedirects?: number;
    signal?: AbortSignal;
    dnsLookup?: DnsLookupFn;
    allowPrivateLoopbackForTest?: boolean;
  },
): Promise<{ finalUrl: string; contentType: string; body: Buffer }> {
  const maxRedirects = opts.maxRedirects ?? MAX_REDIRECTS;
  const timeoutMs = opts.timeoutMs ?? URL_FETCH_TIMEOUT_MS;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const { parsed, pinnedIp } = await validateSafePublicUrl(currentUrl, opts);
    const dispatcher = createPinnedDispatcher(pinnedIp);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const forwardAbort = (): void => controller.abort();
    opts.signal?.addEventListener('abort', forwardAbort, { once: true });

    try {
      const response = await undiciFetch(parsed.toString(), {
        method: 'GET',
        redirect: 'manual',
        dispatcher,
        signal: controller.signal,
        headers: {
          'user-agent': 'PromoVideoStudio/0.1 (+desktop-local-ingest)',
          accept: opts.acceptMimePrefixes.join(', '),
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location) {
          throw new AppError('URL_FETCH_FAILED', { url: currentUrl });
        }
        currentUrl = new URL(location, parsed).toString();
        continue;
      }

      if (response.status < 200 || response.status >= 300) {
        await response.body?.cancel();
        throw new AppError('URL_FETCH_FAILED', {
          url: currentUrl,
          status: response.status,
        });
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (
        contentType &&
        !opts.acceptMimePrefixes.some((prefix) => contentType.includes(prefix))
      ) {
        await response.body?.cancel();
        throw new AppError('INPUT_UNSUPPORTED', { contentType, url: currentUrl });
      }

      const body = await readStreamWithLimit(response.body, opts.maxBytes, currentUrl);
      return {
        finalUrl: parsed.toString(),
        contentType,
        body,
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (opts.signal?.aborted) {
        throw new AppError('RENDER_CANCELLED', undefined, err);
      }
      throw new AppError('URL_FETCH_FAILED', { url: currentUrl }, err);
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', forwardAbort);
      await dispatcher.close();
    }
  }

  throw new AppError('URL_FETCH_FAILED', { url: currentUrl, reason: 'too_many_redirects' });
}

async function checkRobotsTxtWarning(
  finalUrl: string,
  options?: IngestUrlOptions,
): Promise<string | null> {
  try {
    const u = new URL(finalUrl);
    const robotsUrl = `${u.origin}/robots.txt`;
    const res = await safeFetchBytes(robotsUrl, {
      maxBytes: 256 * 1024,
      acceptMimePrefixes: ['text/plain'],
      timeoutMs: 3_000,
      maxRedirects: 2,
      signal: options?.signal,
      dnsLookup: options?.dnsLookup,
      allowPrivateLoopbackForTest: options?.allowPrivateLoopbackForTest,
    });
    const text = res.body.toString('utf8');
    let inWildcardAgent = false;
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.split('#')[0]?.trim() ?? '';
      if (!line) continue;
      const uaMatch = /^user-agent\s*:\s*(.+)$/i.exec(line);
      if (uaMatch) {
        const ua = uaMatch[1]!.trim();
        inWildcardAgent = ua === '*' || ua.toLowerCase().includes('promovideostudio');
        continue;
      }
      if (inWildcardAgent) {
        const disallowMatch = /^disallow\s*:\s*(.*)$/i.exec(line);
        const rulePath = disallowMatch?.[1]?.trim();
        if (rulePath && (rulePath === '/' || u.pathname.startsWith(rulePath))) {
          return 'Trang web có quy tắc robots.txt hạn chế thu thập tự động; vẫn tiếp tục đọc theo link bạn cung cấp.';
        }
      }
    }
  } catch {
    // Missing or unreadable robots.txt is normal and should not emit errors.
  }
  return null;
}

function resolveAbsoluteUrl(candidate: string | undefined, baseUrl: string): string | undefined {
  if (!candidate) return undefined;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('javascript:')) {
    return undefined;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return undefined;
    return resolved.toString();
  } catch {
    return undefined;
  }
}

function extractFromHtml(html: string, baseUrl: string): {
  title: string;
  description: string;
  text: string;
  logoUrl?: string;
  imageUrls: string[];
  themeColor?: string;
  detectedFonts: string[];
} {
  const $ = cheerio.load(html);

  const title = cleanExtractedText($('title').first().text() || $('h1').first().text());
  const description = cleanExtractedText(
    $('meta[name="description"]').attr('content') ||
      $('meta[property="og:description"]').attr('content') ||
      '',
  );
  const themeColorRaw = $('meta[name="theme-color"]').attr('content')?.trim();
  const themeColor = themeColorRaw && /^#[0-9a-fA-F]{6}$/.test(themeColorRaw)
    ? themeColorRaw
    : undefined;

  const logoUrl =
    resolveAbsoluteUrl($('header img').first().attr('src'), baseUrl) ??
    resolveAbsoluteUrl($('link[rel="apple-touch-icon"]').attr('href'), baseUrl) ??
    resolveAbsoluteUrl($('link[rel~="icon"]').attr('href'), baseUrl);

  const imageSet = new Set<string>();
  const ogImg = resolveAbsoluteUrl($('meta[property="og:image"]').attr('content'), baseUrl);
  if (ogImg) imageSet.add(ogImg);
  $('main img, article img, img').each((_, el) => {
    if (imageSet.size >= MAX_PAGE_IMAGES) return;
    const src = resolveAbsoluteUrl($(el).attr('src'), baseUrl);
    if (src && src !== logoUrl) {
      imageSet.add(src);
    }
  });

  // Extract CSS font-family hints without loading remote fonts.
  const fontSet = new Set<string>();
  $('style').each((_, el) => {
    const css = $(el).text();
    const matches = css.matchAll(/font-family\s*:\s*([^;}{]+)/gi);
    for (const m of matches) {
      const firstFont = m[1]?.split(',')[0]?.replace(/['"]/g, '').trim();
      if (firstFont && firstFont.length <= 60) {
        fontSet.add(firstFont);
      }
    }
  });

  // Remove boilerplate/cookie banners before reading main copy.
  $(
    'script, style, noscript, svg, nav, footer, iframe, [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i]',
  ).remove();

  const blocks: string[] = [];
  const mainContainer = $('main, article, [role="main"]').first();
  const root = mainContainer.length > 0 ? mainContainer : $('body');

  root.find('h1, h2, h3, p, li, tr').each((_, el) => {
    const txt = cleanExtractedText($(el).text());
    if (txt.length >= 4) {
      blocks.push(txt);
    }
  });

  const text = cleanExtractedText(blocks.length > 0 ? blocks.join('\n') : root.text());
  return {
    title,
    description,
    text,
    logoUrl,
    imageUrls: Array.from(imageSet).slice(0, MAX_PAGE_IMAGES),
    themeColor,
    detectedFonts: Array.from(fontSet).slice(0, 6),
  };
}

async function fetchViaHeadlessBrowser(
  targetUrl: string,
  options: IngestUrlOptions,
): Promise<{ html: string; finalUrl: string; screenshots: IngestUrlScreenshot[] }> {
  const executablePath = getChromiumHeadlessPath();
  const browser = await chromium.launch({
    executablePath,
    headless: true,
  });

  const screenshots: IngestUrlScreenshot[] = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
      ignoreHTTPSErrors: false,
    });

    await context.route('**/*', async (route) => {
      const reqUrl = route.request().url();
      if (EXECUTABLE_URL_EXT.test(reqUrl)) {
        await route.abort('blockedbyclient');
        return;
      }
      try {
        await validateSafePublicUrl(reqUrl, options);
        await route.continue();
      } catch {
        await route.abort('blockedbyclient');
      }
    });

    try {
      const page = await context.newPage();
      await page.goto(targetUrl, {
        waitUntil: 'domcontentloaded',
        timeout: HEADLESS_RENDER_TIMEOUT_MS,
      });
      await page.waitForTimeout(500);

      try {
        await page.addStyleTag({ content: COOKIE_HIDE_CSS });
      } catch {
        // Ignore style injection errors on strict CSP pages.
      }

      const html = await page.content();
      const finalUrl = page.url();

      if (options.captureScreenshots && options.screenshotsDir) {
        if (!existsSync(options.screenshotsDir)) {
          mkdirSync(options.screenshotsDir, { recursive: true });
        }
        const desktopPath = path.join(options.screenshotsDir, 'page-desktop.png');
        await page.screenshot({ path: desktopPath, fullPage: false });
        screenshots.push({ kind: 'desktop', path: desktopPath, width: 1280, height: 800 });

        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(250);
        const mobilePath = path.join(options.screenshotsDir, 'page-mobile.png');
        await page.screenshot({ path: mobilePath, fullPage: false });
        screenshots.push({ kind: 'mobile', path: mobilePath, width: 390, height: 844 });
      }

      return { html, finalUrl, screenshots };
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

/**
 * Fetches and extracts structured facts, offer metadata, brand hints, PII warnings,
 * and optional screenshots from a user-supplied URL with strict SSRF and size protections.
 */
export async function ingestUrl(
  rawUrl: string,
  options: IngestUrlOptions = {},
): Promise<IngestUrlResult> {
  const staticFetch = await safeFetchBytes(rawUrl, {
    maxBytes: MAX_HTML_BYTES,
    acceptMimePrefixes: ['text/html', 'application/xhtml+xml'],
    timeoutMs: URL_FETCH_TIMEOUT_MS,
    maxRedirects: MAX_REDIRECTS,
    signal: options.signal,
    dnsLookup: options.dnsLookup,
    allowPrivateLoopbackForTest: options.allowPrivateLoopbackForTest,
  });

  const warnings: string[] = [];
  const robotsWarning = await checkRobotsTxtWarning(staticFetch.finalUrl, options);
  if (robotsWarning) {
    warnings.push(robotsWarning);
  }

  let finalUrl = staticFetch.finalUrl;
  let parsed = extractFromHtml(staticFetch.body.toString('utf8'), finalUrl);
  let usedHeadless = false;
  let screenshots: IngestUrlScreenshot[] = [];

  const needsHeadless =
    options.useHeadlessFallback !== false &&
    (parsed.text.length < 120 || Boolean(options.captureScreenshots));

  if (needsHeadless) {
    try {
      const rendered = await fetchViaHeadlessBrowser(finalUrl, options);
      usedHeadless = true;
      finalUrl = rendered.finalUrl;
      screenshots = rendered.screenshots;
      const renderedParsed = extractFromHtml(rendered.html, finalUrl);
      if (renderedParsed.text.length >= parsed.text.length) {
        parsed = renderedParsed;
      }
    } catch (err) {
      if (parsed.text.length < 40) {
        throw new AppError('URL_FETCH_FAILED', { url: finalUrl }, err);
      }
      warnings.push('Không thể dựng trang bằng trình duyệt phụ; đang dùng nội dung HTML tĩnh.');
    }
  }

  const combinedText = cleanExtractedText(
    [parsed.title, parsed.description, parsed.text].filter(Boolean).join('\n'),
  );
  if (!combinedText) {
    throw new AppError('INPUT_EMPTY', { url: finalUrl });
  }

  const factResult = extractDeterministicFactsAndOffer({
    text: combinedText,
    source: 'url',
    sourceRef: finalUrl,
  });
  const pii = detectPii(combinedText);

  warnings.push(...factResult.warnings, ...pii.warnings);
  if (!factResult.offer.price) {
    warnings.push('Không tìm thấy thông tin giá trên trang web đã nhập.');
  }

  return {
    url: rawUrl,
    finalUrl,
    title: parsed.title || finalUrl,
    description: parsed.description,
    text: combinedText,
    wrappedContent: wrapUntrustedContent(combinedText),
    facts: factResult.facts,
    offer: factResult.offer,
    warnings: Array.from(new Set(warnings)),
    piiFindings: pii.findings,
    logoUrl: parsed.logoUrl,
    imageUrls: parsed.imageUrls,
    themeColor: parsed.themeColor,
    detectedFonts: parsed.detectedFonts,
    screenshots,
    usedHeadless,
  };
}
