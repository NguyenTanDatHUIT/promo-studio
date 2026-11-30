import { describe, expect, it } from 'vitest';
import {
  alignAsrWordsToSpoken,
  alignLineWords,
  alignSpokenBoundariesToDisplay,
  evenWordTimingsFallback,
} from '../../../src/main/media/whisperAlign';

describe('Word-level alignment', () => {
  it('maps multi-word spoken expansions like "AI" ("ây ai") back onto original display tokens', () => {
    const displayTokens = ['Dùng', 'AI', 'ngay'];
    const spokenWordCounts = [1, 2, 1];
    const spokenBoundaries = [
      { word: 'dùng', startMs: 0, endMs: 300 },
      { word: 'ây', startMs: 320, endMs: 520 },
      { word: 'ai', startMs: 530, endMs: 780 },
      { word: 'ngay', startMs: 800, endMs: 1100 },
    ];

    const mapped = alignSpokenBoundariesToDisplay(
      displayTokens,
      spokenWordCounts,
      spokenBoundaries,
      1200,
    );

    expect(mapped).toHaveLength(3);
    expect(mapped[0]).toMatchObject({ word: 'Dùng', startMs: 0, endMs: 300 });
    expect(mapped[1]).toMatchObject({ word: 'AI', startMs: 320, endMs: 780 });
    expect(mapped[2]).toMatchObject({ word: 'ngay', startMs: 800, endMs: 1100 });
  });

  it('aligns recognized ASR words to spoken text via DP and falls back cleanly with approx:true', async () => {
    const asr = [
      { word: 'dung', startMs: 50, endMs: 280 },
      { word: 'ay', startMs: 300, endMs: 500 },
      { word: 'ai', startMs: 510, endMs: 760 },
      { word: 'ngay', startMs: 800, endMs: 1050 },
    ];

    const dp = alignAsrWordsToSpoken('dùng ây ai ngay', asr, 1200);
    expect(dp.confidence).toBe(1);
    expect(dp.boundaries).toHaveLength(4);
    expect(dp.boundaries[1]?.startMs).toBe(300);

    const even = evenWordTimingsFallback(['Một', 'hai', 'ba'], 1500);
    expect(even).toHaveLength(3);
    expect(even.every((w) => w.approx === true)).toBe(true);
    expect(even[2]?.endMs).toBe(1500);

    const fallback = await alignLineWords({
      displayTokens: ['Một', 'hai'],
      spokenText: 'một hai',
      spokenWordCounts: [1, 1],
      durationMs: 1000,
    });
    expect(fallback.approx).toBe(true);
    expect(fallback.warning).toBe('ALIGN_FAILED');
  });
});
