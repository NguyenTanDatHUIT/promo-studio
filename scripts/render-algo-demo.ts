import { execFileSync } from 'node:child_process';
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AppSettings, CliId, VoiceEngineId } from '@shared/ipc-contract';
import type {
  AspectRatio,
  CreativeBrief,
  Lang,
  ReviewReport,
  Script,
  Storyboard,
} from '@shared/schemas';

// Allow running under plain `tsx` (outside Vite) when importing `src/main/db/client.ts` (`?raw` SQL migration).
registerHooks({
  load(url, context, nextLoad) {
    if (url.includes('.sql')) {
      const sqlFilePath = fileURLToPath(url).split('?')[0]!;
      const sql = readFileSync(sqlFilePath, 'utf8');
      return {
        format: 'commonjs',
        shortCircuit: true,
        source: `module.exports = ${JSON.stringify(sql)};`,
      };
    }
    return nextLoad(url, context);
  },
});

const DEFAULT_ALGO_PROMPT =
  'Giải thích thuật toán Binary Search (Tìm kiếm nhị phân) trên mảng đã sắp xếp kèm ví dụ chạy từng bước, mã nguồn Python và phân tích độ phức tạp Big-O';

type ValidDurationSec = 15 | 30 | 60 | 90 | 120 | 180;

interface DemoCliArgs {
  prompt: string;
  title?: string;
  lang: Lang;
  formats: AspectRatio[];
  durationSec: ValidDurationSec;
  themeId: string;
  cliOverride?: CliId;
  modelOverride?: string;
  voiceOverride?: VoiceEngineId;
  vieneuPort?: number;
  outDir: string;
  enableVisualQa: boolean;
  resumeExisting: boolean;
}

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  r_frame_rate?: string;
  duration?: string;
}

interface ProbeFormat {
  duration?: string;
}

interface ComposedLineTiming {
  lineId: string;
  index: number;
  startSec: number;
  endSec: number;
}

interface ComposedScheduledScene {
  id: string;
  sceneType: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  lineTimings?: ComposedLineTiming[];
  props?: Record<string, unknown>;
}

interface ComposedSceneDataPayload {
  format: AspectRatio;
  lang: Lang;
  durationSec: number;
  scenes: ComposedScheduledScene[];
}

interface ExtractedStillRecord {
  sceneIndex: number;
  sceneId: string;
  sceneType: string;
  tag: string;
  tSec: number;
  path: string;
}

function parseCliArgs(argv: readonly string[]): DemoCliArgs {
  let prompt = DEFAULT_ALGO_PROMPT;
  let title: string | undefined;
  let lang: Lang = 'vi';
  let formats: AspectRatio[] = ['16:9'];
  let durationSec: ValidDurationSec = 60;
  let themeId = 'clean-blue';
  let cliOverride: CliId | undefined;
  let modelOverride: string | undefined;
  let voiceOverride: VoiceEngineId | undefined;
  let vieneuPort: number | undefined;
  let outDir = path.resolve(process.cwd(), 'out', 'algo-demo');
  let enableVisualQa = false;
  let resumeExisting = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const next = argv[i + 1];
    if (arg === '--prompt' && next) {
      prompt = next.trim();
      i += 1;
    } else if (arg === '--title' && next) {
      title = next.trim();
      i += 1;
    } else if (arg === '--lang' && (next === 'vi' || next === 'en')) {
      lang = next;
      i += 1;
    } else if (arg === '--format' && next) {
      if (next === 'both') {
        formats = ['16:9', '9:16'];
      } else if (next === '16:9' || next === '9:16') {
        formats = [next];
      } else {
        throw new Error(`Unsupported --format "${next}". Expected 16:9, 9:16, or both.`);
      }
      i += 1;
    } else if (arg === '--duration' && next) {
      const parsed = Number(next);
      if (
        parsed === 15 ||
        parsed === 30 ||
        parsed === 60 ||
        parsed === 90 ||
        parsed === 120 ||
        parsed === 180
      ) {
        durationSec = parsed;
      } else {
        throw new Error(`Unsupported --duration "${next}". Expected 15|30|60|90|120|180.`);
      }
      i += 1;
    } else if (arg === '--theme' && next) {
      themeId = next.trim();
      i += 1;
    } else if (
      arg === '--cli' &&
      (next === 'agy' || next === 'claude' || next === 'codex' || next === 'openai_compat')
    ) {
      cliOverride = next;
      i += 1;
    } else if (arg === '--model' && next) {
      modelOverride = next.trim();
      i += 1;
    } else if (
      arg === '--voice' &&
      (next === 'vieneu' || next === 'edge' || next === 'elevenlabs' || next === 'mock')
    ) {
      voiceOverride = next;
      i += 1;
    } else if (arg === '--vieneu-port' && next) {
      const portNum = Number(next);
      if (Number.isInteger(portNum) && portNum >= 1024 && portNum <= 65535) {
        vieneuPort = portNum;
      }
      i += 1;
    } else if (arg === '--out-dir' && next) {
      outDir = path.resolve(process.cwd(), next.trim());
      i += 1;
    } else if (arg === '--enable-visual-qa') {
      enableVisualQa = true;
    } else if (arg === '--resume') {
      resumeExisting = true;
    }
  }

  return {
    prompt,
    title,
    lang,
    formats,
    durationSec,
    themeId,
    cliOverride,
    modelOverride,
    voiceOverride,
    vieneuPort,
    outDir,
    enableVisualQa,
    resumeExisting,
  };
}

function deriveProjectTitle(prompt: string, explicitTitle?: string): string {
  if (explicitTitle && explicitTitle.trim().length > 0) {
    return explicitTitle.trim().slice(0, 100);
  }
  const firstClause = prompt.split(/[.,;\n]/)[0]?.trim() ?? 'Algorithm Demo';
  return firstClause.slice(0, 80) || 'Algorithm Demo';
}

function checkFaststart(mp4Path: string): boolean {
  const fd = openSync(mp4Path, 'r');
  try {
    const buf = Buffer.alloc(1024 * 1024);
    const bytesRead = readSync(fd, buf, 0, buf.length, 0);
    let offset = 0;
    let moovOffset = -1;
    let mdatOffset = -1;

    while (offset + 8 <= bytesRead) {
      const size = buf.readUInt32BE(offset);
      const atom = buf.toString('ascii', offset + 4, offset + 8);
      if (atom === 'moov' && moovOffset === -1) moovOffset = offset;
      if (atom === 'mdat' && mdatOffset === -1) mdatOffset = offset;
      if (size < 8) break;
      offset += size;
    }

    return moovOffset !== -1 && (mdatOffset === -1 || moovOffset < mdatOffset);
  } finally {
    closeSync(fd);
  }
}

function probeRenderedMp4(mp4Path: string, ffprobePath: string, format: AspectRatio) {
  const out = execFileSync(
    ffprobePath,
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration:stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,duration',
      '-of',
      'json',
      mp4Path,
    ],
    { encoding: 'utf8', windowsHide: true },
  );

  const parsed = JSON.parse(out) as { streams: ProbeStream[]; format: ProbeFormat };
  const video = parsed.streams.find((s) => s.codec_type === 'video');
  const audio = parsed.streams.find((s) => s.codec_type === 'audio');
  const durationSec = Number(parsed.format.duration ?? video?.duration ?? 0);
  const sizeBytes = statSync(mp4Path).size;
  const faststart = checkFaststart(mp4Path);

  const expectedWidth = format === '16:9' ? 1920 : 1080;
  const expectedHeight = format === '16:9' ? 1080 : 1920;

  if (!video || !audio) {
    throw new Error(`MP4 missing video/audio stream: video=${Boolean(video)} audio=${Boolean(audio)}`);
  }
  if (video.width !== expectedWidth || video.height !== expectedHeight) {
    throw new Error(
      `Unexpected MP4 dimensions for ${format}: got ${video.width}x${video.height}, expected ${expectedWidth}x${expectedHeight}`,
    );
  }
  if (video.codec_name !== 'h264' || video.pix_fmt !== 'yuv420p') {
    throw new Error(`Unexpected video codec/pix_fmt: ${video.codec_name}/${video.pix_fmt}`);
  }
  if (audio.codec_name !== 'aac') {
    throw new Error(`Unexpected audio codec: ${audio.codec_name}`);
  }
  if (durationSec <= 5 || sizeBytes <= 10_000) {
    throw new Error(`Rendered MP4 abnormally short or small: ${durationSec}s, ${sizeBytes} bytes`);
  }
  if (!faststart) {
    throw new Error('MP4 missing faststart (moov atom not before mdat)');
  }

  return {
    width: video.width,
    height: video.height,
    fps: video.r_frame_rate ?? '30/1',
    videoCodec: video.codec_name,
    pixFmt: video.pix_fmt,
    audioCodec: audio.codec_name,
    durationSec: Number(durationSec.toFixed(3)),
    sizeBytes,
    faststart,
  };
}

function findComposedIndexHtml(projectFolder: string, format: AspectRatio): string | null {
  const composeRoot = path.join(projectFolder, 'cache', 'compose');
  if (!existsSync(composeRoot)) return null;
  const fmtSlug = format.replace(':', 'x');
  const hashes = readdirSync(composeRoot);
  let newestPath: string | null = null;
  let newestMtime = -1;

  for (const h of hashes) {
    const candidate = path.join(composeRoot, h, fmtSlug, 'index.html');
    if (existsSync(candidate)) {
      const mtime = statSync(candidate).mtimeMs;
      if (mtime > newestMtime) {
        newestMtime = mtime;
        newestPath = candidate;
      }
    }
  }
  return newestPath;
}

function parseComposedSceneData(indexHtmlPath: string): ComposedSceneDataPayload | null {
  const html = readFileSync(indexHtmlPath, 'utf8');
  const match = html.match(/<script id="scene-data" type="application\/json">([\s\S]*?)<\/script>/);
  if (!match?.[1]) return null;
  return JSON.parse(match[1]) as ComposedSceneDataPayload;
}

function buildSceneStillTimestamps(
  scene: ComposedScheduledScene,
  videoDurationSec: number,
): Array<{ tag: string; tSec: number }> {
  const maxSafeT = Math.max(0.1, videoDurationSec - 0.12);
  const clamp = (t: number) => Number(Math.max(0.05, Math.min(maxSafeT, t)).toFixed(2));
  const rawTargets: Array<{ tag: string; tSec: number }> = [];

  rawTargets.push({
    tag: 'start',
    tSec: clamp(scene.startSec + Math.min(0.4, scene.durationSec * 0.1)),
  });

  const propSteps = Array.isArray(scene.props?.steps) ? scene.props.steps : null;
  if (
    scene.lineTimings &&
    scene.lineTimings.length > 0 &&
    (!propSteps || propSteps.length === scene.lineTimings.length)
  ) {
    scene.lineTimings.forEach((lt, idx) => {
      const midLocal = lt.startSec + (lt.endSec - lt.startSec) * 0.55;
      rawTargets.push({
        tag: `step${idx + 1}`,
        tSec: clamp(scene.startSec + midLocal),
      });
    });
  } else if (propSteps && propSteps.length > 0) {
    const hasLineTimings = Boolean(scene.lineTimings && scene.lineTimings.length > 0);
    const activeStart = hasLineTimings
      ? Math.min(
          Math.max(0, scene.lineTimings![0]!.startSec),
          Math.max(0, scene.durationSec - 0.25),
        )
      : 0.15;
    const rawLastEnd = hasLineTimings
      ? scene.lineTimings![scene.lineTimings!.length - 1]!.endSec
      : Math.max(0.5, scene.durationSec - 0.35);
    const activeEnd = Math.max(
      activeStart + 0.2,
      Math.min(scene.durationSec, Math.max(rawLastEnd, scene.durationSec - 0.25)),
    );
    const stepWindow = (activeEnd - activeStart) / propSteps.length;
    propSteps.forEach((_, idx) => {
      rawTargets.push({
        tag: `step${idx + 1}`,
        tSec: clamp(scene.startSec + activeStart + stepWindow * (idx + 0.55)),
      });
    });
  } else {
    rawTargets.push({
      tag: 'step1',
      tSec: clamp(scene.startSec + scene.durationSec * 0.42),
    });
    rawTargets.push({
      tag: 'step2',
      tSec: clamp(scene.startSec + scene.durationSec * 0.72),
    });
  }

  rawTargets.push({
    tag: 'end',
    tSec: clamp(scene.endSec - Math.min(0.28, scene.durationSec * 0.1)),
  });

  // Deduplicate identical timestamps within 0.08s while preserving start/steps/end coverage.
  const deduped: Array<{ tag: string; tSec: number }> = [];
  for (const item of rawTargets) {
    if (!deduped.some((d) => Math.abs(d.tSec - item.tSec) < 0.08 && d.tag !== 'end')) {
      deduped.push(item);
    }
  }
  return deduped;
}

function extractMp4FramePng(
  ffmpegPath: string,
  mp4Path: string,
  tSec: number,
  outPngPath: string,
): void {
  mkdirSync(path.dirname(outPngPath), { recursive: true });
  execFileSync(
    ffmpegPath,
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-ss',
      tSec.toFixed(2),
      '-i',
      mp4Path,
      '-frames:v',
      '1',
      outPngPath,
    ],
    { windowsHide: true },
  );
}

async function main(): Promise<void> {
  const startedAt = Date.now();
  const args = parseCliArgs(process.argv.slice(2));
  if (args.vieneuPort) {
    process.env.VIENEU_URL = `http://127.0.0.1:${args.vieneuPort}`;
  }

  const [
    { openAppDatabase, recoverInterruptedRuns },
    { ArtifactsRepo },
    { IngestRepo },
    { ProjectsRepo, generateUlid },
    { RendersRepo },
    { SettingsRepo },
    { buildProjectInputFromRepo },
    { extractDeterministicFactsAndOffer },
    { detectClis, testCliConnection },
    { TtsService, stopVieNeuServer },
    { PipelineOrchestrator },
    { getFfmpegPath, getFfprobePath },
  ] = await Promise.all([
    import('../src/main/db/client'),
    import('../src/main/db/repos/artifactsRepo'),
    import('../src/main/db/repos/ingestRepo'),
    import('../src/main/db/repos/projectsRepo'),
    import('../src/main/db/repos/rendersRepo'),
    import('../src/main/db/repos/settingsRepo'),
    import('../src/main/ingest/buildInput'),
    import('../src/main/ingest/facts'),
    import('../src/main/llm'),
    import('../src/main/media'),
    import('../src/main/pipeline/orchestrator'),
    import('../src/main/util/paths'),
  ]);

  // 1. Select & verify live AI CLI
  const detected = await detectClis({ forceRefresh: true });
  const candidateClis = args.cliOverride
    ? detected.filter((d) => d.id === args.cliOverride)
    : detected.filter((d) => d.found && d.loggedIn !== false);

  if (candidateClis.length === 0) {
    throw new Error(
      `No ready AI CLI detected (detected=${JSON.stringify(detected)}). Configure claude, codex, or agy.`,
    );
  }

  let selectedCli: CliId | null = null;
  let selectedModel: string | undefined;
  const cliProbeErrors: string[] = [];

  for (const entry of candidateClis) {
    const modelCandidates: Array<string | undefined> = args.modelOverride
      ? [args.modelOverride]
      : entry.id === 'agy'
        ? ['gemini-4-carbon-low', 'gemini-4-carbon-medium', 'gemini-4-neon-medium', undefined]
        : entry.id === 'codex'
          ? [undefined, 'gpt-5.3-codex', 'o3']
          : [undefined];

    for (const modelCandidate of modelCandidates) {
      try {
        console.log(
          `[cli-probe] Testing ${entry.id}${modelCandidate ? ` (model=${modelCandidate})` : ''}...`,
        );
        const conn = await testCliConnection({
          cliId: entry.id,
          model: modelCandidate,
          timeoutSec: 45,
        });
        if (conn.parsedOk) {
          selectedCli = entry.id;
          selectedModel = modelCandidate;
          console.log(
            `[cli-probe] Selected ${selectedCli}${selectedModel ? ` (${selectedModel})` : ''} in ${conn.latencyMs}ms`,
          );
          break;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        cliProbeErrors.push(`${entry.id}${modelCandidate ? `:${modelCandidate}` : ''} -> ${msg}`);
      }
    }
    if (selectedCli) break;
  }

  if (!selectedCli) {
    throw new Error(
      `All detected AI CLIs failed live JSON probe:\n  - ${cliProbeErrors.join('\n  - ')}`,
    );
  }

  // 2. Select & verify TTS engine (real VieNeu / Edge first, clean fallback to mock only if unavailable)
  const ttsService = new TtsService();
  let selectedVoiceEngine: VoiceEngineId =
    args.voiceOverride ?? (args.lang === 'vi' ? 'vieneu' : 'edge');

  if (!args.voiceOverride && selectedVoiceEngine !== 'mock') {
    try {
      console.log(`[tts-probe] Preparing ${selectedVoiceEngine} TTS engine for lang=${args.lang}...`);
      const probeClip = await ttsService.previewLine({
        text:
          args.lang === 'vi'
            ? 'Kiểm tra giọng đọc thuật toán tìm kiếm nhị phân.'
            : 'Testing algorithm narration synthesis.',
        lang: args.lang,
        providerId: selectedVoiceEngine,
        voice: '',
        rate: 1.0,
        signal: new AbortController().signal,
      });
      console.log(
        `[tts-probe] ${probeClip.provider} ready (${probeClip.durationMs}ms sample clip)`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[tts-probe] Real TTS (${selectedVoiceEngine}) unavailable (${msg}); falling back to mock.`);
      selectedVoiceEngine = 'mock';
    }
  }

  // 3. Initialize isolated workspace & SQLite database inside outDir
  const dbPath = path.join(args.outDir, 'algo-demo.db');
  const projectsRootDir = path.join(args.outDir, 'projects');
  const shouldResume = args.resumeExisting && existsSync(dbPath);
  if (!shouldResume) {
    rmSync(args.outDir, { recursive: true, force: true });
    mkdirSync(args.outDir, { recursive: true });
    mkdirSync(projectsRootDir, { recursive: true });
  }

  const db = openAppDatabase(dbPath);
  try {
    if (shouldResume) {
      recoverInterruptedRuns(db);
    }
    const roleAssignment = {
      cli: selectedCli,
      ...(selectedModel ? { model: selectedModel } : {}),
    };
    const settingsRepo = new SettingsRepo(db, args.lang);
    const configuredSettings: AppSettings = settingsRepo.set({
      uiLanguage: args.lang,
      projectsDir: projectsRootDir,
      defaultCli: selectedCli,
      defaultModels: selectedModel ? { [selectedCli]: selectedModel } : {},
      agentAssignments: {
        strategist: roleAssignment,
        scriptwriter: roleAssignment,
        script_review: roleAssignment,
        storyboarder: roleAssignment,
        storyboard_review: roleAssignment,
        visual_qa: roleAssignment,
      },
      cliTimeoutSec: 420,
      voiceEngine: selectedVoiceEngine,
      voiceSpeed: 1.0,
      voiceAutoFallback: true,
      voiceEnglishMode: 'auto_english',
      reviewStoryboard: true,
      autoApproveAll: true,
      enableVisualQa: args.enableVisualQa,
      renderQuality: 'full',
      onboardingCompleted: true,
    });

    // 4. Create or load project & ingest plain user prompt with purpose='algorithm'
    const projectsRepo = new ProjectsRepo(db);
    const existingProject = shouldResume ? projectsRepo.list()[0] : undefined;
    const project =
      existingProject ??
      projectsRepo.create(
        {
          name: deriveProjectTitle(args.prompt, args.title),
          language: args.lang,
          formats: args.formats,
          durationSec: args.durationSec,
          tone: 'professional',
          themeId: args.themeId,
        },
        configuredSettings.projectsDir,
      );

    if (!existingProject) {
      const ingestRepo = new IngestRepo(db);
      const extracted = extractDeterministicFactsAndOffer({
        text: args.prompt,
        source: 'brief',
        sourceRef: 'user-brief',
      });
      ingestRepo.upsertBriefInput({
        id: generateUlid(),
        projectId: project.id,
        extractedText: args.prompt,
        meta: {
          warnings: extracted.warnings,
          offer: extracted.offer,
        },
      });

      const builtInput = buildProjectInputFromRepo({
        project,
        ingestRepo,
        input: {
          projectId: project.id,
          purpose: 'algorithm',
          targetDurationSec: args.durationSec,
          formats: args.formats,
          language: args.lang,
          tone: 'professional',
          audience:
            args.lang === 'vi'
              ? 'Sinh viên CNTT, kỹ sư phần mềm và người ôn phỏng vấn thuật toán'
              : 'CS students and software engineers preparing for coding interviews',
        },
      });

      console.log(
        `[ingest] Created project "${project.name}" (${project.id}), purpose=${builtInput.projectInput.purpose}, target=${builtInput.projectInput.targetDurationSec}s, formats=${builtInput.projectInput.formats.join(',')}`,
      );
    } else {
      console.log(`[resume] Resuming project "${project.name}" (${project.id})...`);
    }

    // 5. Run real PipelineOrchestrator end-to-end
    const orchestrator = new PipelineOrchestrator({
      db,
      ttsService,
      emitEvent: (ev) => {
        if (ev.type === 'log') {
          console.log(`[pipeline:${ev.node}:${ev.level}] ${ev.text}`);
        } else if (ev.type === 'node' && (ev.state === 'done' || ev.state === 'error' || ev.state === 'waiting')) {
          console.log(
            `[pipeline:${ev.node}] -> ${ev.state}${ev.message ? ` (${ev.message})` : ''}`,
          );
        }
      },
    });

    if (existingProject) {
      await orchestrator.resume(project.id);
    } else {
      await orchestrator.start(project.id);
    }

    const finalProject = projectsRepo.getById(project.id);
    const artifactsRepo = new ArtifactsRepo(db);
    const inputArt = artifactsRepo.getLatest<{ userBrief?: string }>(project.id, 'project_input');
    const briefArt = artifactsRepo.getLatest<CreativeBrief>(project.id, 'brief');
    const scriptArt = artifactsRepo.getLatest<Script>(project.id, 'script');
    const storyboardArt = artifactsRepo.getLatest<Storyboard>(project.id, 'storyboard');
    const scriptReviewArt = artifactsRepo.getLatestReview(project.id, 'script');
    const sbReviewArt = artifactsRepo.getLatestReview(project.id, 'storyboard');

    if (briefArt) {
      writeFileSync(
        path.join(args.outDir, 'brief.json'),
        JSON.stringify(briefArt.data, null, 2),
        'utf8',
      );
    }
    if (scriptArt) {
      writeFileSync(
        path.join(args.outDir, 'script.json'),
        JSON.stringify(scriptArt.data, null, 2),
        'utf8',
      );
    }
    if (storyboardArt) {
      writeFileSync(
        path.join(args.outDir, 'storyboard.json'),
        JSON.stringify(storyboardArt.data, null, 2),
        'utf8',
      );
    }

    if (!finalProject || finalProject.status !== 'done') {
      const scriptRev = (scriptReviewArt?.data as ReviewReport | undefined) ?? null;
      const sbRev = (sbReviewArt?.data as ReviewReport | undefined) ?? null;
      throw new Error(
        `Pipeline stopped before completion (status=${finalProject?.status}, node=${finalProject?.currentNode}).\n` +
          `Script review: ${JSON.stringify(scriptRev, null, 2)}\n` +
          `Storyboard review: ${JSON.stringify(sbRev, null, 2)}`,
      );
    }

    // 6. Export MP4(s), probe streams, and capture multi-step stills per scene
    const rendersRepo = new RendersRepo(db);
    const renders = rendersRepo.listForProject(project.id);
    if (renders.length === 0) {
      throw new Error('Pipeline reported done, but RendersRepo returned 0 rendered videos.');
    }

    const ffmpegPath = getFfmpegPath();
    const ffprobePath = getFfprobePath();
    const exportedVideos: Array<{
      format: AspectRatio;
      mp4Path: string;
      probe: ReturnType<typeof probeRenderedMp4>;
      stills: ExtractedStillRecord[];
    }> = [];

    for (const fmt of args.formats) {
      const matchingRender = renders.find((r) => r.format === fmt);
      if (!matchingRender) {
        throw new Error(`Missing rendered MP4 record for format ${fmt}`);
      }
      const srcMp4 = path.resolve(project.folder, matchingRender.relPath);
      const fmtSlug = fmt.replace(':', 'x');
      const destMp4 = path.join(args.outDir, `algo-demo-${fmtSlug}.mp4`);
      copyFileSync(srcMp4, destMp4);

      const probe = probeRenderedMp4(destMp4, ffprobePath, fmt);
      const stillsDir = path.join(args.outDir, 'stills', fmtSlug);
      mkdirSync(stillsDir, { recursive: true });

      const indexHtmlPath = findComposedIndexHtml(project.folder, fmt);
      const composedPayload = indexHtmlPath ? parseComposedSceneData(indexHtmlPath) : null;
      const stills: ExtractedStillRecord[] = [];

      if (composedPayload && composedPayload.scenes.length > 0) {
        composedPayload.scenes.forEach((scene, sceneIdx) => {
          const targets = buildSceneStillTimestamps(scene, probe.durationSec);
          for (const t of targets) {
            const fileName = `s${String(sceneIdx + 1).padStart(2, '0')}-${scene.id}-${scene.sceneType}-${t.tag}-${t.tSec.toFixed(2)}s.png`;
            const outPng = path.join(stillsDir, fileName);
            extractMp4FramePng(ffmpegPath, destMp4, t.tSec, outPng);
            stills.push({
              sceneIndex: sceneIdx + 1,
              sceneId: scene.id,
              sceneType: scene.sceneType,
              tag: t.tag,
              tSec: t.tSec,
              path: outPng,
            });
          }
        });
      }

      exportedVideos.push({
        format: fmt,
        mp4Path: destMp4,
        probe,
        stills,
      });
    }

    const summary = {
      ok: true,
      elapsedMs: Date.now() - startedAt,
      prompt: inputArt?.data.userBrief || args.prompt,
      cliUsed: selectedCli,
      modelUsed: selectedModel ?? 'default',
      voiceEngineUsed: selectedVoiceEngine,
      projectId: project.id,
      projectFolder: project.folder,
      scriptVersion: scriptArt?.version ?? null,
      scriptLineCount: scriptArt?.data.lines.length ?? 0,
      storyboardVersion: storyboardArt?.version ?? null,
      sceneTypes: storyboardArt?.data.scenes.map((s) => s.sceneType) ?? [],
      videos: exportedVideos,
    };

    const summaryPath = path.join(args.outDir, 'summary.json');
    writeFileSync(summaryPath, JSON.stringify(summary, null, 2), 'utf8');
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    stopVieNeuServer();
    db.close();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
