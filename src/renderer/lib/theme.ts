import type { ReduceMotionMode, ThemeMode } from '@shared/ipc-contract';

let currentThemeMode: ThemeMode = 'system';
let currentReduceMotionMode: ReduceMotionMode = 'system';
let systemPrefersReducedMotion = false;

export function applyThemeMode(mode: ThemeMode): void {
  currentThemeMode = mode;
  document.documentElement.dataset.theme = mode;
}

export function applyReduceMotion(mode: ReduceMotionMode, systemReduced?: boolean): void {
  currentReduceMotionMode = mode;
  if (typeof systemReduced === 'boolean') {
    systemPrefersReducedMotion = systemReduced;
  } else if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    systemPrefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  const effectiveReduced =
    mode === 'on' ? true : mode === 'off' ? false : systemPrefersReducedMotion;

  document.documentElement.dataset.reducedMotion = effectiveReduced ? 'true' : 'false';
}

export function initThemeController(
  onSystemChange?: (payload: { isDark: boolean; reducedMotion: boolean }) => void,
): () => void {
  applyThemeMode(currentThemeMode);
  applyReduceMotion(currentReduceMotionMode);

  const mediaQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  const handleMediaChange = (event: MediaQueryListEvent) => {
    applyReduceMotion(currentReduceMotionMode, event.matches);
  };

  mediaQuery?.addEventListener('change', handleMediaChange);

  const unsubscribeIpc =
    window.promoStudio?.onSystemThemeChanged((payload) => {
      applyReduceMotion(currentReduceMotionMode, payload.reducedMotion);
      applyThemeMode(currentThemeMode);
      onSystemChange?.(payload);
    }) ?? (() => {});

  return () => {
    mediaQuery?.removeEventListener('change', handleMediaChange);
    unsubscribeIpc();
  };
}
