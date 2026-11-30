import type { Lang } from '@shared/schemas/common';
import enDict from '../../../src/renderer/i18n/en.json';
import viDict from '../../../src/renderer/i18n/vi.json';

export type E2eI18nKey = keyof typeof viDict;

const DICTS: Record<Lang, Record<string, string>> = {
  vi: viDict,
  en: enDict,
};

/**
 * Formats a UI i18n key identically to the renderer dictionaries for Playwright locators.
 */
export function tE2e(
  lang: Lang,
  key: E2eI18nKey,
  params?: Record<string, string | number>,
): string {
  const template = DICTS[lang][key] ?? DICTS.en[key] ?? key;
  if (!params) return template;

  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, paramName: string) =>
    paramName in params ? String(params[paramName]) : `{${paramName}}`,
  );
}
