import type { AppSettings, CliId } from '@shared/ipc-contract';
import { SCHEMA_VERSION, type ProjectInput } from '@shared/schemas';
import { runScriptReview } from '../src/main/agents/scriptReview';
import { runScriptwriter } from '../src/main/agents/scriptwriter';
import { runStoryboardReview } from '../src/main/agents/storyboardReview';
import { runStoryboarder } from '../src/main/agents/storyboarder';
import { runStrategist } from '../src/main/agents/strategist';
import { detectClis, testCliConnection } from '../src/main/llm';

function buildFixtureSettings(cliId: CliId): AppSettings {
  return {
    uiLanguage: 'vi',
    theme: 'system',
    projectsDir: process.cwd(),
    defaultCli: cliId,
    agentAssignments: {
      strategist: { cli: cliId },
      scriptwriter: { cli: cliId },
      script_review: { cli: cliId },
      storyboarder: { cli: cliId },
      storyboard_review: { cli: cliId },
      visual_qa: { cli: cliId },
    },
    cliCustomPaths: {},
    defaultModels: {},
    openAiCompat: {
      preset: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      supportsImages: false,
    },
    enableVisualQa: true,
    renderQuality: 'full',
    cliTimeoutSec: 300,
    voiceEngine: 'mock',
    voiceSpeed: 1.0,
    voiceAutoFallback: false,
    voiceEnglishMode: 'auto_english',
    voiceNumberStyle: { four: 'tu', zero: 'linh', thousand: 'nghin' },
    reviewStoryboard: true,
    autoApproveAll: false,
    reduceMotion: 'system',
    logLevel: 'info',
    onboardingCompleted: true,
    lastEnvCheckAt: null,
  };
}

function buildSampleProjectInput(): ProjectInput {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId: 'verify-agents-sample',
    title: 'Máy lọc nước gia đình Aqua',
    language: 'vi',
    formats: ['9:16'],
    targetDurationSec: 15,
    purpose: 'product_intro',
    userBrief: 'Máy lọc nước 5 cấp cho gia đình, lắp tại vòi, giá 3.990.000đ, bảo hành 24 tháng.',
    facts: [
      { text: 'Lọc 5 cấp cho nước trong và không mùi', source: 'brief' },
      { text: 'Giá 3.990.000đ', source: 'brief' },
      { text: 'Bảo hành 24 tháng', source: 'brief' },
    ],
    offer: {
      price: '3.990.000đ',
      cta: 'Đặt hàng hôm nay',
      contact: '0901 234 567',
    },
    audience: 'Gia đình trẻ',
    tone: 'friendly',
    brand: { primary: '#2563EB' },
    assets: [],
    warnings: [],
  };
}

async function main(): Promise<void> {
  const realCliMode = process.env.REAL_CLI === '1' || process.env.REAL_CLI === 'full';
  const clis = await detectClis();
  const readyClis = clis.filter((c) => c.found && c.loggedIn !== false);

  if (!realCliMode) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          mode: 'detect-only',
          detectedClis: clis,
          hint: 'Set REAL_CLI=1 to execute live JSON contract checks against logged-in CLIs',
        },
        null,
        2,
      ),
    );
    return;
  }

  if (readyClis.length === 0) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          mode: 'real-cli',
          error: 'No logged-in AI CLI detected on host',
          detectedClis: clis,
        },
        null,
        2,
      ),
    );
    process.exit(1);
  }

  const input = buildSampleProjectInput();
  const results: Array<{
    cliId: CliId;
    ok: boolean;
    connLatencyMs?: number;
    durationMs: number;
    error?: string;
  }> = [];

  for (const entry of readyClis) {
    const startedAt = Date.now();
    try {
      const conn = await testCliConnection({ cliId: entry.id });
      if (!conn.parsedOk) {
        results.push({
          cliId: entry.id,
          ok: false,
          connLatencyMs: conn.latencyMs,
          durationMs: Date.now() - startedAt,
          error: 'Connection JSON probe failed',
        });
        continue;
      }

      const settings = buildFixtureSettings(entry.id);
      const signal = new AbortController().signal;
      const ctx = { settings, signal };

      const strat = await runStrategist(input, ctx);
      if (process.env.REAL_CLI === 'full') {
        const script = await runScriptwriter({ input, brief: strat.brief }, ctx);
        await runScriptReview({ script: script.script, input, normCtx: {} }, ctx);
        const sb = await runStoryboarder(
          { script: script.script, input, themeId: 'clean-blue' },
          ctx,
        );
        if ('storyboard' in sb) {
          await runStoryboardReview(
            {
              storyboard: sb.storyboard,
              storyboardVersion: 1,
              script: script.script,
              input,
            },
            ctx,
          );
        }
      }
      results.push({
        cliId: entry.id,
        ok: true,
        connLatencyMs: conn.latencyMs,
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      results.push({
        cliId: entry.id,
        ok: false,
        durationMs: Date.now() - startedAt,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const allPassed = results.every((r) => r.ok);
  console.log(JSON.stringify({ ok: allPassed, mode: 'real-cli', results }, null, 2));
  if (!allPassed) {
    process.exit(1);
  }
}

void main();
