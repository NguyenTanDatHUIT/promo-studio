import { useCallback, useSyncExternalStore } from 'react';
import { errorCodeToI18nKey, type ErrorCode, type ErrorParams } from '@shared/errors';
import type { Lang } from '@shared/schemas/common';
import enDict from './en.json';
import viDict from './vi.json';

export type I18nDict = typeof viDict;
export type I18nKey = keyof I18nDict;

export const SUPPORTED_UI_LANGS: readonly Lang[] = ['vi', 'en'] as const;

const DICTS: Record<Lang, Record<string, string>> = {
  vi: viDict,
  en: enDict,
};

let currentLang: Lang = 'vi';
const listeners = new Set<() => void>();

export function getUiLanguage(): Lang {
  return currentLang;
}

export function setUiLanguage(lang: Lang): void {
  if (currentLang === lang) {
    document.documentElement.lang = lang;
    return;
  }
  currentLang = lang;
  document.documentElement.lang = lang;
  for (const listener of listeners) {
    listener();
  }
}

function subscribeLang(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function resolvePluralToken(
  lang: Lang,
  rawCount: number,
  optionsBlock: string,
): string {
  const rule = new Intl.PluralRules(lang === 'vi' ? 'vi-VN' : 'en-US').select(rawCount);
  const forms = new Map<string, string>();
  const formRegex = /([a-zA-Z0-9_=]+)\s*\{([^}]*)\}/g;
  let match: RegExpExecArray | null = formRegex.exec(optionsBlock);
  while (match !== null) {
    const key = match[1];
    const body = match[2];
    if (key !== undefined && body !== undefined) {
      forms.set(key, body);
    }
    match = formRegex.exec(optionsBlock);
  }
  const exactKey = `=${rawCount}`;
  const chosen =
    forms.get(exactKey) ??
    forms.get(rule) ??
    forms.get('other') ??
    '';
  return chosen.replace(/#/g, String(rawCount));
}

function formatTemplate(
  lang: Lang,
  key: string,
  template: string,
  params?: Record<string, string | number>,
): string {
  let missingParam: string | null = null;

  // Support ICU-like plural blocks: {count, plural, one {# item} other {# items}}
  const withPlurals = template.replace(
    /\{([a-zA-Z0-9_]+),\s*plural,\s*((?:[a-zA-Z0-9_=]+\s*\{[^}]*\}\s*)+)\}/g,
    (_, paramName: string, optionsBlock: string) => {
      const value = params?.[paramName];
      if (typeof value !== 'number') {
        missingParam = paramName;
        return `{${paramName}}`;
      }
      return resolvePluralToken(lang, value, optionsBlock);
    },
  );

  const formatted = withPlurals.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, paramName: string) => {
    if (!params || !(paramName in params)) {
      missingParam = paramName;
      return `{${paramName}}`;
    }
    return String(params[paramName]);
  });

  if (missingParam !== null) {
    if (import.meta.env.DEV) {
      throw new Error(`Missing i18n param "${missingParam}" for key "${key}"`);
    }
    console.warn(`Missing i18n param "${missingParam}" for key "${key}"`);
    return key;
  }

  return formatted;
}

export function translate(
  lang: Lang,
  key: I18nKey,
  params?: Record<string, string | number>,
): string {
  const dict = DICTS[lang];
  const template = dict[key] ?? DICTS.en[key];
  if (!template) {
    return key;
  }
  return formatTemplate(lang, key, template, params);
}

export function t(key: I18nKey, params?: Record<string, string | number>): string {
  return translate(currentLang, key, params);
}

export function translateError(
  lang: Lang,
  code: ErrorCode,
  params?: ErrorParams,
): string {
  const candidate = errorCodeToI18nKey(code);
  const dict = DICTS[lang];
  // Thông báo cụ thể theo nguyên nhân, vd. error.urlFetchFailed.rateLimited.
  const reason = params?.reason;
  if (typeof reason === 'string' && /^[a-zA-Z]+$/.test(reason)) {
    const specific = `${candidate}.${reason}`;
    if (specific in dict || specific in DICTS.en) {
      return translate(lang, specific as I18nKey, params);
    }
  }
  if (candidate in dict || candidate in DICTS.en) {
    return translate(lang, candidate as I18nKey, params);
  }
  return translate(lang, 'error.generic');
}

export function useT() {
  const lang = useSyncExternalStore(subscribeLang, getUiLanguage, getUiLanguage);

  const tHook = useCallback(
    (key: I18nKey, params?: Record<string, string | number>) => translate(lang, key, params),
    [lang],
  );

  const tErr = useCallback(
    (code: ErrorCode, params?: ErrorParams) => translateError(lang, code, params),
    [lang],
  );

  return { t: tHook, tError: tErr, lang };
}

export function formatNumber(lang: Lang, value: number): string {
  return new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US').format(value);
}

export function formatDateTime(lang: Lang, timestampMs: number): string {
  return new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(timestampMs));
}
