import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import { countGraphemes, graphemeString, type SceneMeta } from '../../../scenes/_shared/schemaHelpers';
import { SceneTypeId } from '../../../src/shared/schemas/script-storyboard';

const SCENES_DIR = path.resolve(process.cwd(), 'scenes');

interface LoadedSceneModule {
  SCENE_ID: SceneTypeId;
  DURATION_BOUNDS: { minSec: number; maxSec: number };
  SLOT_LIMITS: Record<string, number>;
  PropsSchema: ZodType<unknown>;
  SCENE_META: SceneMeta;
}

interface MockElement {
  tagName: string;
  attributes: Map<string, string>;
  style: Record<string, string>;
  classList: {
    set: Set<string>;
    add: (...cls: string[]) => void;
    remove: (...cls: string[]) => void;
    contains: (cls: string) => boolean;
  };
  children: MockElement[];
  textContent: string;
  offsetHeight: number;
  clientHeight: number;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  hasAttribute: (k: string) => boolean;
  appendChild: (child: MockElement) => MockElement;
  querySelector: (selector: string) => MockElement | null;
  querySelectorAll: (selector: string) => MockElement[];
  animate: (keyframes: unknown, opts: unknown) => { currentTime: number; pause: () => void };
}

function createMockElement(tagName = 'div', attrs: Record<string, string> = {}): MockElement {
  const attributes = new Map<string, string>(Object.entries(attrs));
  const classSet = new Set<string>((attrs.class ?? '').split(/\s+/).filter(Boolean));
  const children: MockElement[] = [];

  const el: MockElement = {
    tagName,
    attributes,
    style: {},
    classList: {
      set: classSet,
      add: (...cls) => cls.forEach((c) => classSet.add(c)),
      remove: (...cls) => cls.forEach((c) => classSet.delete(c)),
      contains: (c) => classSet.has(c),
    },
    children,
    textContent: '',
    offsetHeight: 1400,
    clientHeight: 700,
    setAttribute(k, v) {
      attributes.set(k, v);
      if (k === 'class') {
        classSet.clear();
        v.split(/\s+/).filter(Boolean).forEach((c) => classSet.add(c));
      }
    },
    getAttribute(k) {
      return attributes.get(k) ?? null;
    },
    hasAttribute(k) {
      return attributes.has(k);
    },
    appendChild(child) {
      children.push(child);
      return child;
    },
    querySelector(selector) {
      return el.querySelectorAll(selector)[0] ?? null;
    },
    querySelectorAll(selector) {
      const results: MockElement[] = [];
      const visit = (node: MockElement): void => {
        for (const child of node.children) {
          if (matchesSelector(child, selector)) {
            results.push(child);
          }
          visit(child);
        }
      };
      visit(el);
      return results;
    },
    animate() {
      return { currentTime: 0, pause() {} };
    },
  };

  return el;
}

function matchesSelector(el: MockElement, selector: string): boolean {
  const trimmed = selector.trim();
  if (trimmed.startsWith('.')) {
    return el.classList.contains(trimmed.slice(1));
  }
  const attrValMatch = /^\[([^=\]]+)="([^"]+)"\]$/.exec(trimmed);
  if (attrValMatch) {
    return el.getAttribute(attrValMatch[1]!) === attrValMatch[2];
  }
  const attrPresenceMatch = /^\[([^=\]]+)\]$/.exec(trimmed);
  if (attrPresenceMatch) {
    return el.hasAttribute(attrPresenceMatch[1]!);
  }
  return el.tagName.toLowerCase() === trimmed.toLowerCase();
}

function buildDomFromHtmlStub(html: string): MockElement {
  const root = createMockElement('div');
  const attrRegex = /([a-zA-Z0-9_-]+)(?:="([^"]*)")?/g;
  const tagRegex = /<([a-zA-Z0-9]+)([^>]*)>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(html)) !== null) {
    const tag = m[1]!;
    if (tag.startsWith('/')) continue;
    const rawAttrs = m[2] ?? '';
    const attrs: Record<string, string> = {};
    attrRegex.lastIndex = 0;
    let am: RegExpExecArray | null;
    while ((am = attrRegex.exec(rawAttrs)) !== null) {
      attrs[am[1]!] = am[2] ?? '';
    }
    root.appendChild(createMockElement(tag, attrs));
  }
  return root;
}

describe('Scene shared helpers, schemas, samples, and deterministic timelines', () => {
  it('counts Vietnamese grapheme clusters accurately and enforces SLOT_LIMITS', () => {
    // Precomposed + combining acute accent should both count cleanly as user-perceived graphemes.
    expect(countGraphemes('Nguyễn')).toBe(6);
    expect(countGraphemes('e\u0301')).toBe(1);

    const schema = graphemeString(5);
    expect(schema.safeParse('Sạch').success).toBe(true);
    expect(schema.safeParse('Quá dài rồi').success).toBe(false);
  });

  it('validates shared timeline seek, locale formatting, and karaoke fallback', async () => {
    const timelineMod = (await import(
      pathToFileURL(path.join(SCENES_DIR, '_shared', 'timeline.js')).href
    )) as {
      createTimeline: (d: number) => {
        duration: number;
        animate: (el: MockElement, kf: unknown, opts: unknown) => { currentTime: number };
        onSeek: (fn: (t: number) => void) => void;
        seek: (t: number, ctx?: unknown) => void;
      };
      formatLocaleNumber: (v: number, lang: string) => string;
    };

    const karaokeMod = (await import(
      pathToFileURL(path.join(SCENES_DIR, '_shared', 'karaoke-caption.js')).href
    )) as {
      distributeCaptionWordsFallback: (
        text: string,
        startMs: number,
        endMs: number,
      ) => Array<{ word: string; startMs: number; endMs: number }>;
    };

    expect(timelineMod.formatLocaleNumber(1000, 'vi')).toBe('1.000');
    expect(timelineMod.formatLocaleNumber(1000, 'en')).toBe('1,000');

    const tl = timelineMod.createTimeline(4);
    const box = createMockElement('div');
    const anim = tl.animate(box, [{ opacity: 0 }, { opacity: 1 }], { duration: 500 });
    const ticks: number[] = [];
    tl.onSeek((t) => ticks.push(t));

    tl.seek(2.5);
    expect(anim.currentTime).toBe(2500);
    expect(ticks).toEqual([2.5]);

    const fallbackWords = karaokeMod.distributeCaptionWordsFallback('Một hai ba bốn', 0, 2000);
    expect(fallbackWords).toHaveLength(4);
    expect(fallbackWords[0]?.startMs).toBe(0);
    expect(fallbackWords[3]?.endMs).toBe(2000);
  });

  it.each(SceneTypeId.options)('scene %s has all 6 files, valid schema, and passing vi/en/stressVi samples', async (sceneId) => {
    const dir = path.join(SCENES_DIR, sceneId);
    for (const file of ['template.html', 'style.css', 'timeline.js', 'schema.ts', 'sample.json', 'README.md']) {
      expect(existsSync(path.join(dir, file)), `missing ${sceneId}/${file}`).toBe(true);
    }

    const schemaMod = (await import(
      pathToFileURL(path.join(dir, 'schema.ts')).href
    )) as LoadedSceneModule;
    expect(schemaMod.SCENE_ID).toBe(sceneId);
    expect(schemaMod.DURATION_BOUNDS.minSec).toBeGreaterThan(0);
    expect(schemaMod.DURATION_BOUNDS.maxSec).toBeGreaterThanOrEqual(schemaMod.DURATION_BOUNDS.minSec);
    expect(schemaMod.SCENE_META.id).toBe(sceneId);

    const sample = JSON.parse(readFileSync(path.join(dir, 'sample.json'), 'utf8')) as {
      vi: unknown;
      en: unknown;
      stressVi?: unknown;
    };

    expect(() => schemaMod.PropsSchema.parse(sample.vi)).not.toThrow();
    expect(() => schemaMod.PropsSchema.parse(sample.en)).not.toThrow();
    if (sample.stressVi) {
      expect(() => schemaMod.PropsSchema.parse(sample.stressVi)).not.toThrow();
    }

    // Verify deterministic timeline.js execution across seeks.
    const prevDocument = (globalThis as { document?: unknown }).document;
    (globalThis as { document: unknown }).document = {
      createElement: (tag: string) => createMockElement(tag),
      createElementNS: (_ns: string, tag: string) => createMockElement(tag),
    };
    try {
      const timelineJsMod = (await import(
        pathToFileURL(path.join(dir, 'timeline.js')).href
      )) as {
        build: (tl: unknown, ctx: unknown) => void;
      };
      const sharedTimeline = (await import(
        pathToFileURL(path.join(SCENES_DIR, '_shared', 'timeline.js')).href
      )) as {
        createTimeline: (d: number) => { seek: (t: number, ctx?: unknown) => void };
      };

      const html = readFileSync(path.join(dir, 'template.html'), 'utf8');
      expect(html).toContain(`data-scene="${sceneId}"`);
      const stubRoot = buildDomFromHtmlStub(html);
      const sectionEl = stubRoot.querySelector(`[data-scene="${sceneId}"]`) ?? stubRoot;

      const tl = sharedTimeline.createTimeline(schemaMod.DURATION_BOUNDS.maxSec);
      const ctx = {
        rootEl: sectionEl,
        props: sample.vi,
        duration: schemaMod.DURATION_BOUNDS.maxSec,
        format: '9:16',
        lang: 'vi',
        assets: {},
        transitionIn: 'fade',
      };
      timelineJsMod.build(tl, ctx);
      tl.seek(0, ctx);
      tl.seek(schemaMod.DURATION_BOUNDS.maxSec / 2, ctx);
      tl.seek(schemaMod.DURATION_BOUNDS.maxSec, ctx);
    } finally {
      if (prevDocument === undefined) {
        delete (globalThis as { document?: unknown }).document;
      } else {
        (globalThis as { document: unknown }).document = prevDocument;
      }
    }
  });
});
