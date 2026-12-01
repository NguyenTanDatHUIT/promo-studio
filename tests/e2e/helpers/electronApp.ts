import { existsSync, mkdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test';
import type { Lang } from '@shared/schemas/common';
import type { PromoStudioBridge } from '../../../src/shared/ipc-contract';
import { tE2e } from './i18n';

export const ARTIFACT_SCREENSHOT_DIR = path.resolve(
  'C:/Users/tsmda/.gemini/antigravity-cli/brain/f4190708-1f91-4c61-8df6-d2df0e85bea3',
);

export interface LaunchedPromoApp {
  electronApp: ElectronApplication;
  page: Page;
  dataDir: string;
  runtimeErrors: string[];
  close: () => Promise<void>;
  killProcess: () => void;
}

declare global {
  interface Window {
    promoStudio?: PromoStudioBridge;
  }
}

export function createIsolatedDataDir(prefix: string): string {
  const dir = path.join(
    os.tmpdir(),
    `promo-studio-e2e-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function removeDirBestEffort(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
  } catch {
    // Windows may briefly hold SQLite WAL/exe handles right after teardown
  }
}

function buildCleanElectronEnv(
  dataDir: string,
  extraEnv?: Record<string, string>,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key === 'ELECTRON_RUN_AS_NODE' || value === undefined) continue;
    env[key] = value;
  }
  env.PROMO_STUDIO_DATA_DIR = dataDir;
  env.PROMO_STUDIO_E2E = '1';
  if (extraEnv) {
    Object.assign(env, extraEnv);
  }
  return env;
}

export async function launchPromoStudio(options?: {
  dataDir?: string;
  prefix?: string;
  extraEnv?: Record<string, string>;
}): Promise<LaunchedPromoApp> {
  const ownDataDir = !options?.dataDir;
  const dataDir = options?.dataDir ?? createIsolatedDataDir(options?.prefix ?? 'app');
  mkdirSync(dataDir, { recursive: true });

  const packagedExe = path.resolve(
    process.cwd(),
    'out',
    'Promo Video Studio-win32-x64',
    'Promo Video Studio.exe',
  );
  const devMain = path.resolve(process.cwd(), '.vite', 'build', 'main.js');
  const devRenderer = path.resolve(process.cwd(), '.vite', 'renderer', 'main_window', 'index.html');
  const forcePackaged = process.env.PROMO_STUDIO_E2E_PACKAGED === '1';

  const usePackaged = forcePackaged || !existsSync(devMain) || !existsSync(devRenderer);
  const env = buildCleanElectronEnv(dataDir, options?.extraEnv);

  const electronBin =
    process.platform === 'win32'
      ? path.resolve(process.cwd(), 'node_modules', 'electron', 'dist', 'electron.exe')
      : path.resolve(process.cwd(), 'node_modules', 'electron', 'dist', 'electron');

  const electronApp = usePackaged
    ? await electron.launch({
        executablePath: packagedExe,
        env,
      })
    : await electron.launch({
        executablePath: electronBin,
        args: [process.cwd()],
        env,
      });

  const page = await electronApp.firstWindow();
  await page.setViewportSize({ width: 1280, height: 820 });

  const runtimeErrors: string[] = [];
  page.on('pageerror', (err) => {
    runtimeErrors.push(`pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      runtimeErrors.push(`console.error: ${msg.text()}`);
    }
  });

  await page.waitForFunction(() => Boolean(window.promoStudio), undefined, { timeout: 20_000 });
  // Wait for initial bootstrap loading card to finish
  await expect(page.locator('.topbar, .onboarding-card')).toBeVisible({ timeout: 15_000 });

  return {
    electronApp,
    page,
    dataDir,
    runtimeErrors,
    close: async () => {
      try {
        await electronApp.close();
      } catch {
        // Ignore if already killed
      }
      if (ownDataDir) {
        removeDirBestEffort(dataDir);
      }
    },
    killProcess: () => {
      const child = electronApp.process();
      if (child.pid) {
        child.kill('SIGKILL');
      }
    },
  };
}

export async function completeOnboardingIfOpen(
  page: Page,
  lang: Lang = 'en',
): Promise<void> {
  const skipBtn = page.locator('.onboarding-shell').getByRole('button', {
    name: /Bỏ qua|Skip/i,
  });
  await expect(page.locator('.app-shell').or(skipBtn)).toBeVisible({ timeout: 15_000 });
  if (await skipBtn.isVisible()) {
    await skipBtn.click();
  }
  await expect(page.locator('.app-shell')).toBeVisible({ timeout: 15_000 });

  await page.evaluate(
    async ({ targetLang }) => {
      await window.promoStudio?.setSettings({
        uiLanguage: targetLang,
        theme: 'light',
        voiceEngine: 'mock',
        onboardingCompleted: true,
      });
    },
    { targetLang: lang },
  );

  // Sync topbar UI language toggle so Zustand store matches right away
  await page
    .locator('.topbar')
    .getByRole('button', { name: lang === 'en' ? 'English' : 'Tiếng Việt' })
    .click();
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
}

export async function navigateSidebar(page: Page, lang: Lang, key: Parameters<typeof tE2e>[1]): Promise<void> {
  const label = tE2e(lang, key);
  await page.locator('.sidebar').getByRole('button', { name: label, exact: true }).click();
}

const RAW_KEY_PATTERN =
  /\b(?:app|nav|common|theme|lang|onboarding|library|wizard|workflow|review|result|settings|about|error|studio)\.[a-z0-9_.]+/i;
const UNRESOLVED_PLACEHOLDER_PATTERN = /\{[a-zA-Z0-9_]+\}/;

export async function assertNoHardcodedStrings(page: Page, screenName: string): Promise<void> {
  const leaks = await page.evaluate(
    ({ rawPatternSrc, placeholderSrc }) => {
      const rawRe = new RegExp(rawPatternSrc, 'i');
      const placeholderRe = new RegExp(placeholderSrc);
      const badValues: string[] = [];

      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          const tag = parent.tagName.toLowerCase();
          if (tag === 'script' || tag === 'style' || tag === 'svg' || tag === 'pre' || tag === 'code') {
            return NodeFilter.FILTER_REJECT;
          }
          if (parent.closest('pre, .mono, .license-pre')) {
            return NodeFilter.FILTER_REJECT;
          }
          const style = window.getComputedStyle(parent);
          if (style.display === 'none' || style.visibility === 'hidden') {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });

      let current = walker.nextNode();
      while (current) {
        const text = (current.textContent ?? '').trim();
        if (text.length > 0) {
          if (rawRe.test(text)) {
            badValues.push(`raw-key: ${text}`);
          }
          if (placeholderRe.test(text)) {
            badValues.push(`placeholder: ${text}`);
          }
          if (/\b(?:undefined|NaN)\b|\[object Object\]/.test(text)) {
            badValues.push(`js-leak: ${text}`);
          }
        }
        current = walker.nextNode();
      }
      return badValues;
    },
    {
      rawPatternSrc: RAW_KEY_PATTERN.source,
      placeholderSrc: UNRESOLVED_PLACEHOLDER_PATTERN.source,
    },
  );

  expect(leaks, `Untranslated or leaked text on screen "${screenName}"`).toEqual([]);
}

export async function collectAxeViolations(
  page: Page,
  screenName: string,
): Promise<Array<{ screen: string; id: string; impact: string | null | undefined; nodes: string[] }>> {
  const results = await new AxeBuilder({ page }).setLegacyMode(true).analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({
      screen: screenName,
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => n.html),
    }));
}

export async function assertAxeClean(page: Page, screenName: string): Promise<void> {
  const severe = await collectAxeViolations(page, screenName);
  expect(severe, `Serious/critical axe-core violations on "${screenName}"`).toEqual([]);
}

export async function saveArtifactScreenshot(page: Page, fileName: string): Promise<string> {
  mkdirSync(ARTIFACT_SCREENSHOT_DIR, { recursive: true });
  const target = path.join(ARTIFACT_SCREENSHOT_DIR, fileName);
  await page.screenshot({ path: target, fullPage: true });
  return target;
}
