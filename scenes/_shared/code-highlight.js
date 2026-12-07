export const SVG_NS = 'http://www.w3.org/2000/svg';

const KEYWORDS_BY_LANG = {
  python: new Set([
    'def', 'return', 'if', 'elif', 'else', 'while', 'for', 'in', 'range',
    'and', 'or', 'not', 'is', 'None', 'True', 'False', 'break', 'continue',
    'pass', 'class', 'import', 'from', 'as', 'with', 'yield', 'lambda',
  ]),
  javascript: new Set([
    'function', 'return', 'if', 'else', 'while', 'for', 'of', 'in', 'const',
    'let', 'var', 'true', 'false', 'null', 'undefined', 'new', 'break',
    'continue', 'class', 'this', 'async', 'await', 'Math',
  ]),
  typescript: new Set([
    'function', 'return', 'if', 'else', 'while', 'for', 'of', 'in', 'const',
    'let', 'var', 'true', 'false', 'null', 'undefined', 'new', 'break',
    'continue', 'class', 'this', 'type', 'interface', 'readonly', 'as',
  ]),
  cpp: new Set([
    'return', 'if', 'else', 'while', 'for', 'break', 'continue', 'true',
    'false', 'nullptr', 'const', 'auto', 'class', 'struct', 'public',
    'private', 'using', 'namespace', 'std', 'new', 'delete',
  ]),
  java: new Set([
    'return', 'if', 'else', 'while', 'for', 'break', 'continue', 'true',
    'false', 'null', 'final', 'class', 'public', 'private', 'protected',
    'static', 'new', 'this', 'void',
  ]),
  pseudo: new Set([
    'function', 'procedure', 'algorithm', 'input', 'output', 'return',
    'if', 'then', 'else', 'elseif', 'elif', 'end', 'while', 'do', 'for',
    'to', 'downto', 'step', 'in', 'and', 'or', 'not', 'true', 'false',
    'nil', 'null', 'repeat', 'until', 'swap',
  ]),
};

const TYPES_BY_LANG = {
  python: new Set(['int', 'float', 'str', 'bool', 'list', 'dict', 'set', 'tuple', 'len', 'min', 'max']),
  javascript: new Set(['Array', 'Map', 'Set', 'Number', 'String', 'Boolean', 'Object']),
  typescript: new Set(['number', 'string', 'boolean', 'void', 'unknown', 'never', 'Array', 'Record', 'Map', 'Set']),
  cpp: new Set(['int', 'long', 'double', 'float', 'bool', 'char', 'void', 'size_t', 'vector', 'string', 'map', 'set', 'queue', 'stack', 'pair']),
  java: new Set(['int', 'long', 'double', 'float', 'boolean', 'char', 'String', 'List', 'Map', 'Set', 'Queue', 'Arrays', 'Math']),
  pseudo: new Set(['array', 'list', 'queue', 'stack', 'graph', 'table', 'matrix', 'node']),
};

function isIdentStart(ch) {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$';
}

function isIdentPart(ch) {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function isDigit(ch) {
  return ch >= '0' && ch <= '9';
}

/**
 * Tokenizes a single line of source code deterministically without innerHTML.
 * @param {string} rawLine
 * @param {string} [language='python']
 * @returns {Array<{ type: string, value: string }>}
 */
export function tokenizeCodeLine(rawLine, language = 'python') {
  const line = String(rawLine ?? '');
  const lang = String(language || 'python').toLowerCase();
  const keywords = KEYWORDS_BY_LANG[lang] || KEYWORDS_BY_LANG.python;
  const types = TYPES_BY_LANG[lang] || TYPES_BY_LANG.python;
  const supportsHashComment = lang === 'python' || lang === 'pseudo';
  const supportsSlashComment = lang !== 'python';

  const tokens = [];
  let i = 0;
  const n = line.length;

  while (i < n) {
    const ch = line[i];
    const next = i + 1 < n ? line[i + 1] : '';

    // Whitespace run
    if (ch === ' ' || ch === '\t') {
      let j = i;
      let buf = '';
      while (j < n && (line[j] === ' ' || line[j] === '\t')) {
        buf += line[j] === '\t' ? '  ' : ' ';
        j += 1;
      }
      tokens.push({ type: 'plain', value: buf });
      i = j;
      continue;
    }

    // Single-line comments
    if ((supportsHashComment && ch === '#') || (supportsSlashComment && ch === '/' && next === '/')) {
      tokens.push({ type: 'comment', value: line.slice(i) });
      break;
    }

    // String literals
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      tokens.push({ type: 'string', value: line.slice(i, j) });
      i = j;
      continue;
    }

    // Numeric literals
    if (isDigit(ch)) {
      let j = i + 1;
      while (j < n && (isDigit(line[j]) || line[j] === '.' || line[j] === 'x' || line[j] === 'X' || (line[j] >= 'a' && line[j] <= 'f') || (line[j] >= 'A' && line[j] <= 'F') || line[j] === '_')) {
        j += 1;
      }
      tokens.push({ type: 'number', value: line.slice(i, j) });
      i = j;
      continue;
    }

    // Identifiers / keywords / types / function calls
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < n && isIdentPart(line[j])) {
        j += 1;
      }
      const word = line.slice(i, j);
      const lower = lang === 'pseudo' ? word.toLowerCase() : word;

      let look = j;
      while (look < n && line[look] === ' ') look += 1;
      const isCall = look < n && line[look] === '(';

      let type = 'plain';
      if (keywords.has(word) || (lang === 'pseudo' && keywords.has(lower))) {
        type = 'keyword';
      } else if (types.has(word) || (lang === 'pseudo' && types.has(lower))) {
        type = 'type';
      } else if (isCall) {
        type = 'function';
      }
      tokens.push({ type, value: word });
      i = j;
      continue;
    }

    // Multi-char operators
    const two = ch + next;
    if (
      two === '==' || two === '!=' || two === '<=' || two === '>=' ||
      two === '//' || two === '->' || two === '=>' || two === '&&' ||
      two === '||' || two === '+=' || two === '-=' || two === '++' || two === '--'
    ) {
      tokens.push({ type: 'operator', value: two });
      i += 2;
      continue;
    }

    if ('+-*/%=<>!&|^~?:'.includes(ch)) {
      tokens.push({ type: 'operator', value: ch });
      i += 1;
      continue;
    }

    tokens.push({ type: 'plain', value: ch });
    i += 1;
  }

  return tokens;
}

/**
 * Safely appends syntax-highlighted HTML <span> tokens (never innerHTML).
 */
export function appendHighlightedHtmlSpans(containerEl, rawLine, language = 'python') {
  if (!containerEl) return;
  containerEl.textContent = '';
  const tokens = tokenizeCodeLine(rawLine, language);
  for (const tok of tokens) {
    const span = document.createElement('span');
    span.className = `code-tok code-tok-${tok.type}`;
    span.textContent = tok.value;
    containerEl.appendChild(span);
  }
}

/**
 * Safely appends syntax-highlighted SVG <tspan> tokens preserving indentation.
 */
export function appendHighlightedSvgTspans(svgTextEl, rawLine, language = 'python') {
  if (!svgTextEl) return;
  svgTextEl.textContent = '';
  const tokens = tokenizeCodeLine(rawLine, language);
  if (tokens.length === 0) {
    const empty = document.createElementNS(SVG_NS, 'tspan');
    empty.textContent = '\u00A0';
    svgTextEl.appendChild(empty);
    return;
  }
  for (const tok of tokens) {
    const tspan = document.createElementNS(SVG_NS, 'tspan');
    tspan.setAttribute('class', `code-tok code-tok-${tok.type}`);
    tspan.textContent = tok.value.replace(/ /g, '\u00A0');
    svgTextEl.appendChild(tspan);
  }
}

/**
 * Creates an SVG element safely with attributes and optional textContent.
 */
export function createSvgEl(tag, attrs = {}, text) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) {
      el.setAttribute(k, String(v));
    }
  }
  if (text !== undefined && text !== null) {
    el.textContent = String(text);
  }
  return el;
}

/**
 * Gently constrains SVG <text> width only when estimated glyph width exceeds maxWidthPx,
 * ensuring zero clipping/bleed on stress-test strings while keeping natural kerning otherwise.
 */
export function fitSvgTextBox(textEl, rawText, maxWidthPx, fontSizePx, isMono = false) {
  if (!textEl) return;
  const str = String(rawText ?? '');
  const ratio = isMono ? 0.62 : 0.57;
  const estWidth = str.length * fontSizePx * ratio;
  if (maxWidthPx > 12 && estWidth > maxWidthPx) {
    textEl.setAttribute('textLength', String(Math.floor(maxWidthPx)));
    textEl.setAttribute('lengthAdjust', 'spacingAndGlyphs');
  } else if (typeof textEl.removeAttribute === 'function') {
    textEl.removeAttribute('textLength');
    textEl.removeAttribute('lengthAdjust');
  }
}

/**
 * Resolves the active step index (0 .. stepsLength - 1) deterministically from
 * ctx.lineTimings (when synchronized with voice lines) or uniform scene window fallback.
 *
 * @param {number} stepsLength
 * @param {number} localT
 * @param {number} duration
 * @param {Array<{ lineId?: string, index?: number, startSec: number, endSec: number }>} [lineTimings]
 * @returns {number}
 */
export function resolveActiveStepIndex(stepsLength, localT, duration, lineTimings) {
  return resolveStepProgress(stepsLength, localT, duration, lineTimings).index;
}

/**
 * Resolves active step index along with local progress within the active step (0..1)
 * and overall trace progress (0..1).
 */
export function resolveStepProgress(stepsLength, localT, duration, lineTimings) {
  const count = Math.max(0, Math.floor(Number(stepsLength) || 0));
  if (count <= 0) {
    return { index: 0, stepProgress: 1, overallProgress: 1 };
  }

  const t = Math.max(0, Number(localT) || 0);
  const hasExplicitDur = Number.isFinite(Number(duration)) && Number(duration) > 0;
  const dur = hasExplicitDur ? Math.max(0.5, Number(duration)) : 4;

  if (Array.isArray(lineTimings) && lineTimings.length > 0) {
    const valid = lineTimings
      .filter((item) => item && Number.isFinite(Number(item.startSec)) && Number.isFinite(Number(item.endSec)))
      .slice()
      .sort((a, b) => Number(a.startSec) - Number(b.startSec));

    if (valid.length > 0) {
      if (count === valid.length) {
        let activeIdx = 0;
        for (let i = 0; i < valid.length; i += 1) {
          if (t >= Number(valid[i].startSec) - 0.01) {
            activeIdx = i;
          }
        }
        const cur = valid[activeIdx];
        const sStart = Number(cur.startSec);
        const sEnd = Math.max(sStart + 0.12, Number(cur.endSec));
        const stepProgress = Math.max(0, Math.min(1, (t - sStart) / (sEnd - sStart)));
        const firstStart = Number(valid[0].startSec);
        const lastEnd = Math.max(firstStart + 0.2, Number(valid[valid.length - 1].endSec));
        const overallProgress = Math.max(0, Math.min(1, (t - firstStart) / (lastEnd - firstStart)));
        return { index: activeIdx, stepProgress, overallProgress };
      }

      const rawFirstStart = Math.max(0, Number(valid[0].startSec));
      const rawLastEnd = Number(valid[valid.length - 1].endSec);
      const firstStart = hasExplicitDur
        ? Math.min(rawFirstStart, Math.max(0, dur - 0.25))
        : rawFirstStart;
      const targetEnd = hasExplicitDur
        ? Math.min(dur, Math.max(rawLastEnd, dur - 0.25))
        : rawLastEnd;
      const lastEnd = Math.max(firstStart + 0.2, targetEnd);
      const span = lastEnd - firstStart;
      if (t <= firstStart) {
        return { index: 0, stepProgress: 0, overallProgress: 0 };
      }
      const overallProgress = Math.max(0, Math.min(1, (t - firstStart) / span));
      if (overallProgress >= 1) {
        return { index: count - 1, stepProgress: 1, overallProgress: 1 };
      }
      const scaled = overallProgress * count;
      const index = Math.max(0, Math.min(count - 1, Math.floor(scaled)));
      const stepProgress = Math.max(0, Math.min(1, scaled - index));
      return { index, stepProgress, overallProgress };
    }
  }

  // Fallback window [0.15, Math.max(0.5, duration - 0.35)]
  const winStart = 0.15;
  const winEnd = Math.max(0.5, dur - 0.35);
  const span = Math.max(0.2, winEnd - winStart);
  if (t <= winStart) {
    return { index: 0, stepProgress: Math.max(0, t / winStart), overallProgress: 0 };
  }
  const rel = Math.max(0, Math.min(0.999999, (t - winStart) / span));
  const scaled = rel * count;
  const index = Math.max(0, Math.min(count - 1, Math.floor(scaled)));
  const stepProgress = Math.max(0, Math.min(1, scaled - index));
  const overallProgress = Math.max(0, Math.min(1, (t - winStart) / span));
  return { index, stepProgress, overallProgress };
}

const INIT_HINT_RE = /^(khởi\s*tạo|init(?:ialize|ial)?|ban\s*đầu|setup|bước\s*0|step\s*0)\b/iu;
const STEP_ONE_RE = /^(bước|step)\s*1\b/iu;
const LEADING_STEP_PREFIX_RE = /^(?:bước|step)\s*\d+\s*[:.\-–—]\s*/iu;

/**
 * Formats a synchronized badge label and cleaned step caption/note so initialization
 * steps ("Khởi tạo...") don't shift step numbers off-by-one relative to "Bước 1: ...".
 */
export function formatTraceStepPresentation(steps, stepIdx, rawText, lang = 'vi') {
  const list = Array.isArray(steps) ? steps : [];
  const total = Math.max(1, list.length);
  const idx = Math.max(0, Math.min(total - 1, Math.floor(Number(stepIdx) || 0)));
  const isEn = lang === 'en';

  let hasInitStep = false;
  if (total > 1) {
    const s0Text = String(list[0]?.caption ?? list[0]?.note ?? '').trim();
    const s0Badge = String(list[0]?.statusBadge ?? '').trim();
    const s1Text = String(list[1]?.caption ?? list[1]?.note ?? '').trim();
    if (
      INIT_HINT_RE.test(s0Text) ||
      INIT_HINT_RE.test(s0Badge) ||
      (STEP_ONE_RE.test(s1Text) && !STEP_ONE_RE.test(s0Text))
    ) {
      hasInitStep = true;
    }
  }

  let badgeLabel;
  if (hasInitStep) {
    if (idx === 0) {
      badgeLabel = isEn ? 'INIT' : 'KHỞI TẠO';
    } else {
      badgeLabel = isEn
        ? `STEP ${idx} / ${total - 1}`
        : `BƯỚC ${idx} / ${total - 1}`;
    }
  } else {
    badgeLabel = isEn
      ? `STEP ${idx + 1} / ${total}`
      : `BƯỚC ${idx + 1} / ${total}`;
  }

  const rawStr = String(rawText ?? '').trim();
  const stripped = rawStr.replace(LEADING_STEP_PREFIX_RE, '').trim();
  const cleanText = stripped.length > 0 ? stripped : rawStr;

  return { badgeLabel, cleanText, hasInitStep };
}
