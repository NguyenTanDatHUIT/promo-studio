import type { ReviewIssue, Script, Storyboard, StoryboardScene } from '@shared/schemas';

export const ALGO_TRACE_SCENE_TYPES = new Set<string>([
  'AlgoArrayTrace',
  'AlgoCodeTrace',
  'AlgoGraphTrace',
  'AlgoDpTable',
]);

export const ALGO_ALL_SCENE_TYPES = new Set<string>([
  'AlgoConceptIntro',
  'AlgoArrayTrace',
  'AlgoCodeTrace',
  'AlgoGraphTrace',
  'AlgoDpTable',
  'AlgoComplexitySummary',
]);

export function isAlgoSceneType(sceneType: string): boolean {
  return ALGO_ALL_SCENE_TYPES.has(sceneType);
}

export function isAlgoMultiStepSceneType(sceneType: string): boolean {
  return ALGO_TRACE_SCENE_TYPES.has(sceneType);
}

type BigOCurveClass = 'O(1)' | 'O(log n)' | 'O(n)' | 'O(n log n)' | 'O(n^2)';

const SWAP_ACTION_RE = /(đổi|hoán đổi|swap|chốt về đúng vị trí|vào sau mốc|pivot into place)/iu;
const SWAP_NEGATION_RE = /(giữ nguyên|không(?: cần)? (?:hoán )?đổi|bỏ qua|no swap|skip)/iu;

function extractPrimaryBigOExpression(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const firstSegment = trimmed.split(/\s*(?:\/|,|;|\||—|–)\s*/)[0] ?? trimmed;
  const oMatch = /\bO\s*\((?:[^()]+|\([^()]*\))*\)/i.exec(firstSegment);
  return (oMatch ? oMatch[0] : firstSegment).trim();
}

export function inferPrimaryBigOClass(timeComplexity: string): BigOCurveClass | null {
  const expr = extractPrimaryBigOExpression(timeComplexity);
  if (!expr) return null;
  const innerMatch = /^O\s*\(([\s\S]*)\)$/i.exec(expr);
  const inner = (innerMatch ? innerMatch[1]! : expr).replace(/\s+/g, ' ').trim();
  if (!inner) return null;

  // Linearithmic: O(n log n), O((V + E) log V), O(V + E log V), O(E log V), O(V log V)
  if (
    /(?:[nNvVeEmM]|\([^)]+\))\s*(?:\*|×|·)?\s*log\s*[nNvVeEmM0-9]*/i.test(inner) ||
    /\blog\s*[nNvVeEmM]\s*(?:\*|×|·)\s*[nNvVeEmM]/i.test(inner)
  ) {
    return 'O(n log n)';
  }

  // Logarithmic: O(log n), O(log V), O(log2 n)
  if (/^log(?:_?2|₂)?\s*\(?[nNvVeEmM]\)?$/i.test(inner)) {
    return 'O(log n)';
  }

  // Quadratic or higher: O(n^2), O(n²), O(V^2), O(n * m), O(n × W), O(n^3), O(2^n)
  if (
    /(?:[nNvVeEmM]\s*(?:\^\s*[23]|[²³])|[nNvVeEmM]\s*(?:\*|×|·)\s*[nNvVeEmMWkK]|2\s*\^\s*[nN])/i.test(
      inner,
    )
  ) {
    return 'O(n^2)';
  }

  // Linear: O(n), O(V + E), O(n + m), O(n + k), O(V)
  if (/^(?:[nNvVeEmM](?:\s*\+\s*[nNvVeEmMkK])?)$/i.test(inner)) {
    return 'O(n)';
  }

  // Constant: O(1)
  if (/^1$/i.test(inner)) {
    return 'O(1)';
  }

  return null;
}

function checkStepLineAlignment(
  scene: StoryboardScene,
  stepsLength: number,
  issues: ReviewIssue[],
): void {
  const lineCount = scene.lineIds.length;
  const diff = Math.abs(stepsLength - lineCount);
  if (stepsLength > lineCount || diff >= 3 || (lineCount >= 3 && stepsLength === 1)) {
    issues.push({
      code: 'ALGO_STEP_LINE_MISMATCH',
      severity: 'major',
      sceneId: scene.id,
      message:
        stepsLength > lineCount
          ? `Scene ${scene.id} (${scene.sceneType}) has ${stepsLength} step(s) for only ${lineCount} ScriptLine(s) (${scene.lineIds.join(', ')}), causing trailing visual step(s) to be dropped.`
          : `Scene ${scene.id} (${scene.sceneType}) has ${stepsLength} step(s) but covers ${lineCount} ScriptLine(s) (${scene.lineIds.join(', ')}).`,
      suggestion: `Align props.steps (${stepsLength}) with lineIds (${lineCount}) — exactly 1 visual step per spoken ScriptLine.`,
    });
  } else if (diff >= 1) {
    issues.push({
      code: 'ALGO_STEP_LINE_MISMATCH',
      severity: 'minor',
      sceneId: scene.id,
      message: `Scene ${scene.id} (${scene.sceneType}) has ${stepsLength} step(s) for ${lineCount} ScriptLine(s); 1-to-1 alignment gives the sharpest audio-visual sync.`,
      suggestion: `Consider matching props.steps.length to lineIds.length (${lineCount}).`,
    });
  }
}

export function verifyAlgoSceneTrace(scene: StoryboardScene): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  const props = (scene.props ?? {}) as Record<string, unknown>;

  if (scene.sceneType === 'AlgoArrayTrace') {
    const items = Array.isArray(props.items) ? props.items : [];
    const steps = Array.isArray(props.steps) ? (props.steps as Array<Record<string, unknown>>) : [];
    const itemCount = items.length;

    if (itemCount > 0 && steps.length > 0) {
      checkStepLineAlignment(scene, steps.length, issues);

      let prevValues = items.map((it) => String((it as { label?: unknown })?.label ?? ''));
      let hasNonDefaultState = false;

      steps.forEach((step, idx) => {
        const stepLabel = `step ${idx + 1}`;
        const hasValuesArray = Array.isArray(step.values);
        if (hasValuesArray && (step.values as unknown[]).length !== itemCount) {
          issues.push({
            code: 'ALGO_ARRAY_VALUES_MISMATCH',
            severity: 'major',
            sceneId: scene.id,
            message: `Scene ${scene.id} (AlgoArrayTrace) ${stepLabel}: values length (${(step.values as unknown[]).length}) does not match items length (${itemCount}).`,
            suggestion: `Ensure steps[${idx}].values has exactly ${itemCount} elements (or omit values if unchanged).`,
          });
        }

        const captionText = typeof step.caption === 'string' ? step.caption : '';
        const badgeText = typeof step.statusBadge === 'string' ? step.statusBadge : '';
        const combinedStepText = `${captionText} ${badgeText}`.trim();
        const describesSwap =
          SWAP_ACTION_RE.test(combinedStepText) && !SWAP_NEGATION_RE.test(combinedStepText);

        const nextValues =
          hasValuesArray && (step.values as unknown[]).length === itemCount
            ? (step.values as unknown[]).map((v) => String(v ?? ''))
            : null;
        const valuesChanged =
          nextValues !== null && nextValues.some((val, i) => val !== prevValues[i]);

        if (describesSwap && (!hasValuesArray || (nextValues !== null && !valuesChanged))) {
          issues.push({
            code: 'ALGO_SWAP_MISSING_VALUES',
            severity: 'major',
            sceneId: scene.id,
            message: `Scene ${scene.id} (AlgoArrayTrace) ${stepLabel}: caption/statusBadge describes a swap or pivot placement ("${combinedStepText}"), but steps[${idx}].values is ${hasValuesArray ? 'unchanged from the previous step' : 'missing'}.`,
            suggestion: `Supply the post-swap steps[${idx}].values array with all ${itemCount} updated element labels so array cells and bars visually swap.`,
          });
        }

        if (nextValues !== null) {
          prevValues = nextValues;
        }

        if (Array.isArray(step.states)) {
          if (step.states.length > itemCount) {
            issues.push({
              code: 'ALGO_ARRAY_STATES_OUT_OF_BOUNDS',
              severity: 'major',
              sceneId: scene.id,
              message: `Scene ${scene.id} (AlgoArrayTrace) ${stepLabel}: states length (${step.states.length}) exceeds items length (${itemCount}).`,
              suggestion: `Keep steps[${idx}].states length <= ${itemCount}.`,
            });
          }
          if (
            step.states.some(
              (st) => typeof st === 'string' && st.trim().length > 0 && st !== 'default',
            )
          ) {
            hasNonDefaultState = true;
          }
        }

        if (Array.isArray(step.pointers)) {
          for (const rawPtr of step.pointers) {
            const ptr = (rawPtr ?? {}) as { index?: unknown; name?: unknown };
            const pIdx = ptr.index;
            if (typeof pIdx !== 'number' || !Number.isInteger(pIdx) || pIdx < 0 || pIdx >= itemCount) {
              issues.push({
                code: 'ALGO_POINTER_OUT_OF_BOUNDS',
                severity: 'major',
                sceneId: scene.id,
                message: `Scene ${scene.id} (AlgoArrayTrace) ${stepLabel}: pointer "${String(ptr.name ?? '?')}" index ${String(pIdx)} is out of bounds for array of length ${itemCount} (valid: 0..${itemCount - 1}).`,
                suggestion: `Fix pointer "${String(ptr.name ?? '?')}" index in steps[${idx}] to lie within 0..${itemCount - 1}.`,
              });
            }
          }
        }
      });

      if (steps.length >= 2 && !hasNonDefaultState) {
        issues.push({
          code: 'ALGO_ARRAY_STATES_MISSING',
          severity: 'major',
          sceneId: scene.id,
          message: `Scene ${scene.id} (AlgoArrayTrace) has ${steps.length} steps but never sets any non-"default" element states.`,
          suggestion:
            'Color-code steps[].states using "active", "compare", "swap", "sorted", "found", or "eliminated" so array cells visibly highlight each step.',
        });
      }
    }
    return issues;
  }

  if (scene.sceneType === 'AlgoCodeTrace') {
    const codeLines = Array.isArray(props.codeLines) ? props.codeLines : [];
    const steps = Array.isArray(props.steps) ? (props.steps as Array<Record<string, unknown>>) : [];
    const lineCount = codeLines.length;

    if (lineCount > 0 && steps.length > 0) {
      checkStepLineAlignment(scene, steps.length, issues);

      steps.forEach((step, idx) => {
        const activeLines = Array.isArray(step.activeLines) ? step.activeLines : [];
        for (const rawLine of activeLines) {
          if (
            typeof rawLine !== 'number' ||
            !Number.isInteger(rawLine) ||
            rawLine < 1 ||
            rawLine > lineCount
          ) {
            issues.push({
              code: 'ALGO_CODE_LINE_OUT_OF_BOUNDS',
              severity: 'major',
              sceneId: scene.id,
              message: `Scene ${scene.id} (AlgoCodeTrace) step ${idx + 1}: activeLine ${String(rawLine)} is outside 1..${lineCount}.`,
              suggestion: `Use 1-based line numbers within 1..${lineCount} in steps[${idx}].activeLines.`,
            });
          }
        }
      });
    }
    return issues;
  }

  if (scene.sceneType === 'AlgoGraphTrace') {
    const nodes = Array.isArray(props.nodes) ? (props.nodes as Array<Record<string, unknown>>) : [];
    const edges = Array.isArray(props.edges) ? (props.edges as Array<Record<string, unknown>>) : [];
    const steps = Array.isArray(props.steps) ? (props.steps as Array<Record<string, unknown>>) : [];
    const directed = Boolean(props.directed);

    const nodeIds = new Set<string>();
    for (const node of nodes) {
      const id = typeof node?.id === 'string' ? node.id.trim() : '';
      if (!id) continue;
      if (nodeIds.has(id)) {
        issues.push({
          code: 'ALGO_GRAPH_DUPLICATE_NODE',
          severity: 'major',
          sceneId: scene.id,
          message: `Scene ${scene.id} (AlgoGraphTrace) has duplicate node id "${id}".`,
          suggestion: 'Give each node in props.nodes a unique id.',
        });
      }
      nodeIds.add(id);
    }

    if (nodeIds.size > 0) {
      const edgeKeys = new Set<string>();
      edges.forEach((edge, eIdx) => {
        const from = typeof edge?.from === 'string' ? edge.from : '';
        const to = typeof edge?.to === 'string' ? edge.to : '';
        if (!nodeIds.has(from) || !nodeIds.has(to)) {
          issues.push({
            code: 'ALGO_GRAPH_UNKNOWN_NODE',
            severity: 'major',
            sceneId: scene.id,
            message: `Scene ${scene.id} (AlgoGraphTrace) edge #${eIdx + 1} (${from} -> ${to}) references unknown node id (known: ${Array.from(nodeIds).join(', ')}).`,
            suggestion: 'Ensure every edge.from and edge.to matches an existing nodes[].id.',
          });
        } else {
          edgeKeys.add(`${from}->${to}`);
          if (!directed) {
            edgeKeys.add(`${to}->${from}`);
          }
        }
      });

      if (steps.length > 0) {
        checkStepLineAlignment(scene, steps.length, issues);

        steps.forEach((step, idx) => {
          const stepLabel = `step ${idx + 1}`;
          if (step.nodeStates && typeof step.nodeStates === 'object' && !Array.isArray(step.nodeStates)) {
            for (const key of Object.keys(step.nodeStates as Record<string, unknown>)) {
              if (!nodeIds.has(key)) {
                issues.push({
                  code: 'ALGO_GRAPH_UNKNOWN_NODE',
                  severity: 'major',
                  sceneId: scene.id,
                  message: `Scene ${scene.id} (AlgoGraphTrace) ${stepLabel}: nodeStates references unknown node "${key}".`,
                  suggestion: `Use only defined node IDs (${Array.from(nodeIds).join(', ')}).`,
                });
              }
            }
          }

          if (
            step.nodeSublabels &&
            typeof step.nodeSublabels === 'object' &&
            !Array.isArray(step.nodeSublabels)
          ) {
            for (const key of Object.keys(step.nodeSublabels as Record<string, unknown>)) {
              if (!nodeIds.has(key)) {
                issues.push({
                  code: 'ALGO_GRAPH_UNKNOWN_NODE',
                  severity: 'major',
                  sceneId: scene.id,
                  message: `Scene ${scene.id} (AlgoGraphTrace) ${stepLabel}: nodeSublabels references unknown node "${key}".`,
                  suggestion: `Use only defined node IDs (${Array.from(nodeIds).join(', ')}).`,
                });
              }
            }
          }

          if (Array.isArray(step.activeEdges)) {
            for (const rawAe of step.activeEdges) {
              const ae = (rawAe ?? {}) as { from?: unknown; to?: unknown };
              const from = typeof ae.from === 'string' ? ae.from : '';
              const to = typeof ae.to === 'string' ? ae.to : '';
              if (!nodeIds.has(from) || !nodeIds.has(to)) {
                issues.push({
                  code: 'ALGO_GRAPH_UNKNOWN_NODE',
                  severity: 'major',
                  sceneId: scene.id,
                  message: `Scene ${scene.id} (AlgoGraphTrace) ${stepLabel}: activeEdge (${from} -> ${to}) references unknown node id.`,
                  suggestion: `Ensure activeEdges only reference existing nodes (${Array.from(nodeIds).join(', ')}).`,
                });
              } else if (edgeKeys.size > 0 && !edgeKeys.has(`${from}->${to}`)) {
                issues.push({
                  code: 'ALGO_GRAPH_UNKNOWN_EDGE',
                  severity: 'major',
                  sceneId: scene.id,
                  message: `Scene ${scene.id} (AlgoGraphTrace) ${stepLabel}: activeEdge (${from} -> ${to}) is not present in props.edges.`,
                  suggestion: 'Add the edge to props.edges or fix activeEdges endpoints.',
                });
              }
            }
          }
        });
      }
    }
    return issues;
  }

  if (scene.sceneType === 'AlgoDpTable') {
    const rowHeaders = Array.isArray(props.rowHeaders) ? props.rowHeaders : [];
    const colHeaders = Array.isArray(props.colHeaders) ? props.colHeaders : [];
    const steps = Array.isArray(props.steps) ? (props.steps as Array<Record<string, unknown>>) : [];
    const numRows = rowHeaders.length;
    const numCols = colHeaders.length;

    if (numRows > 0 && numCols > 0 && steps.length > 0) {
      checkStepLineAlignment(scene, steps.length, issues);

      steps.forEach((step, idx) => {
        const stepLabel = `step ${idx + 1}`;
        const cells = Array.isArray(step.cells) ? step.cells : [];
        if (cells.length !== numRows) {
          issues.push({
            code: 'ALGO_DP_DIMENSIONS_MISMATCH',
            severity: 'major',
            sceneId: scene.id,
            message: `Scene ${scene.id} (AlgoDpTable) ${stepLabel}: cells has ${cells.length} row(s), expected ${numRows} (matching rowHeaders).`,
            suggestion: `Ensure steps[${idx}].cells is a ${numRows}x${numCols} matrix.`,
          });
        } else {
          cells.forEach((row, rIdx) => {
            if (!Array.isArray(row) || row.length !== numCols) {
              issues.push({
                code: 'ALGO_DP_DIMENSIONS_MISMATCH',
                severity: 'major',
                sceneId: scene.id,
                message: `Scene ${scene.id} (AlgoDpTable) ${stepLabel}: cells[${rIdx}] has ${Array.isArray(row) ? row.length : 0} col(s), expected ${numCols} (matching colHeaders).`,
                suggestion: `Ensure every row in steps[${idx}].cells has ${numCols} columns.`,
              });
            }
          });
        }

        if (Array.isArray(step.highlights)) {
          for (const rawHl of step.highlights) {
            const hl = (rawHl ?? {}) as { r?: unknown; c?: unknown };
            const r = hl.r;
            const c = hl.c;
            if (
              typeof r !== 'number' ||
              typeof c !== 'number' ||
              !Number.isInteger(r) ||
              !Number.isInteger(c) ||
              r < 0 ||
              r >= numRows ||
              c < 0 ||
              c >= numCols
            ) {
              issues.push({
                code: 'ALGO_DP_CELL_OUT_OF_BOUNDS',
                severity: 'major',
                sceneId: scene.id,
                message: `Scene ${scene.id} (AlgoDpTable) ${stepLabel}: highlight (${String(r)}, ${String(c)}) is outside ${numRows}x${numCols} table bounds.`,
                suggestion: `Keep highlight r in 0..${numRows - 1} and c in 0..${numCols - 1}.`,
              });
            }
          }
        }
      });
    }
    return issues;
  }

  if (scene.sceneType === 'AlgoComplexitySummary') {
    const timeComplexity = typeof props.timeComplexity === 'string' ? props.timeComplexity.trim() : '';
    const curveHighlight = typeof props.curveHighlight === 'string' ? props.curveHighlight.trim() : '';
    const inferred = inferPrimaryBigOClass(timeComplexity);
    if (inferred && curveHighlight && curveHighlight !== inferred) {
      issues.push({
        code: 'ALGO_BIGO_CURVE_MISMATCH',
        severity: 'major',
        sceneId: scene.id,
        message: `Scene ${scene.id} (AlgoComplexitySummary): curveHighlight "${curveHighlight}" does not match primary timeComplexity "${timeComplexity}" (expected "${inferred}").`,
        suggestion: `Set props.curveHighlight to "${inferred}" matching average timeComplexity (never spaceComplexity).`,
      });
    } else if (inferred && !curveHighlight && inferred !== 'O(log n)') {
      issues.push({
        code: 'ALGO_BIGO_CURVE_MISMATCH',
        severity: 'major',
        sceneId: scene.id,
        message: `Scene ${scene.id} (AlgoComplexitySummary): curveHighlight is omitted (defaults to "O(log n)") but timeComplexity "${timeComplexity}" expects "${inferred}".`,
        suggestion: `Explicitly set props.curveHighlight to "${inferred}" matching average timeComplexity.`,
      });
    }
    return issues;
  }

  return issues;
}

export function verifyAlgoStoryboardTraces(
  storyboard: Storyboard,
  _script?: Script,
): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  for (const scene of storyboard.scenes) {
    if (isAlgoSceneType(scene.sceneType)) {
      issues.push(...verifyAlgoSceneTrace(scene));
    }
  }
  return issues;
}

export function algoTraceVerifier(
  target: Storyboard | StoryboardScene,
  script?: Script,
): ReviewIssue[] {
  if ('scenes' in target && Array.isArray(target.scenes)) {
    return verifyAlgoStoryboardTraces(target, script);
  }
  return verifyAlgoSceneTrace(target as StoryboardScene);
}
