import { contrastRatio } from '../src/main/ingest/brandKit';
import { loadAllThemes } from '../src/main/render/themeResolver';

interface ContrastFailure {
  themeId: string;
  pair: string;
  ratio: number;
  required: number;
}

function main(): void {
  const themes = loadAllThemes();
  if (themes.length < 6) {
    throw new Error(`Expected at least 6 themes in themes/, found ${themes.length}`);
  }

  const failures: ContrastFailure[] = [];
  const report: Array<{
    id: string;
    textOnBg: number;
    textOnSurface: number;
    mutedOnBg: number;
    primaryOnBg: number;
    primaryOnSurface: number;
    onPrimaryOnPrimary: number;
  }> = [];

  for (const theme of themes) {
    const v = theme.vars;
    const textOnBg = contrastRatio(v['--c-text'], v['--c-bg']);
    const textOnSurface = contrastRatio(v['--c-text'], v['--c-surface']);
    const mutedOnBg = contrastRatio(v['--c-muted'], v['--c-bg']);
    const primaryOnBg = contrastRatio(v['--c-primary'], v['--c-bg']);
    const primaryOnSurface = contrastRatio(v['--c-primary'], v['--c-surface']);
    const onPrimaryOnPrimary = contrastRatio(v['--c-on-primary'], v['--c-primary']);

    if (textOnBg < 4.5) {
      failures.push({ themeId: theme.id, pair: '--c-text / --c-bg', ratio: textOnBg, required: 4.5 });
    }
    if (textOnSurface < 4.5) {
      failures.push({ themeId: theme.id, pair: '--c-text / --c-surface', ratio: textOnSurface, required: 4.5 });
    }
    if (mutedOnBg < 4.5) {
      failures.push({ themeId: theme.id, pair: '--c-muted / --c-bg', ratio: mutedOnBg, required: 4.5 });
    }
    if (primaryOnBg < 4.5) {
      failures.push({ themeId: theme.id, pair: '--c-primary / --c-bg', ratio: primaryOnBg, required: 4.5 });
    }
    if (primaryOnSurface < 4.5) {
      failures.push({ themeId: theme.id, pair: '--c-primary / --c-surface', ratio: primaryOnSurface, required: 4.5 });
    }
    if (onPrimaryOnPrimary < 4.5) {
      failures.push({
        themeId: theme.id,
        pair: '--c-on-primary / --c-primary',
        ratio: onPrimaryOnPrimary,
        required: 4.5,
      });
    }

    report.push({
      id: theme.id,
      textOnBg: Number(textOnBg.toFixed(2)),
      textOnSurface: Number(textOnSurface.toFixed(2)),
      mutedOnBg: Number(mutedOnBg.toFixed(2)),
      primaryOnBg: Number(primaryOnBg.toFixed(2)),
      primaryOnSurface: Number(primaryOnSurface.toFixed(2)),
      onPrimaryOnPrimary: Number(onPrimaryOnPrimary.toFixed(2)),
    });
  }

  if (failures.length > 0) {
    console.error('Theme contrast check failed:', JSON.stringify(failures, null, 2));
    process.exit(1);
  }

  console.log(JSON.stringify({ ok: true, themes: report }, null, 2));
}

main();
