import { describe, expect, it } from 'vitest';
import type { SpeechTag } from '@shared/schemas';
import {
  buildEdgeSsml,
  buildElevenLabsTextAndParams,
  buildVieNeuSegments,
  escapeXmlForSsml,
  formatEdgeRatePercent,
  sanitizeSpeechTags,
} from '../../../src/main/media/ssml';

describe('SSML & SpeechTag mapping', () => {
  it('escapes XML special characters safely in Edge SSML', () => {
    expect(escapeXmlForSsml('A & B < C > "D" \'E\'')).toBe(
      'A &amp; B &lt; C &gt; &quot;D&quot; &apos;E&apos;',
    );

    const ssml = buildEdgeSsml({
      text: 'Giá < 4 triệu & freeship, bảo hành 24 tháng.',
      voice: 'vi-VN-HoaiMyNeural',
      lang: 'vi',
      rate: 1.0,
      tags: [
        { t: 'pause', ms: 300 },
        { t: 'emphasis', word: 'freeship', level: 'moderate' },
        { t: 'rate', value: 'normal' },
      ],
    });

    expect(ssml).toBe(
      '<speak version="1.0" xml:lang="vi-VN"><voice name="vi-VN-HoaiMyNeural"><prosody rate="+0%">Giá &lt; 4 triệu &amp; <emphasis level="moderate">freeship</emphasis>,<break time="300ms"/> bảo hành 24 tháng.</prosody></voice></speak>',
    );
  });

  it('drops invalid speech tags and handles strong emphasis + VieNeu/ElevenLabs mappings', () => {
    const dirtyTags = [
      { t: 'pause', ms: 50 }, // below 100ms
      { t: 'pause', ms: 9999 }, // above 1500ms
      { t: 'emphasis', word: '', level: 'strong' },
      { t: 'unknown', foo: 'bar' },
      { t: 'emphasis', word: 'giảm', level: 'strong' },
      { t: 'pause', ms: 400 },
      { t: 'rate', value: 'fast' },
    ];

    const sanitized = sanitizeSpeechTags(dirtyTags);
    expect(sanitized.pausesMs).toEqual([400]);
    expect(sanitized.emphases).toEqual([{ word: 'giảm', level: 'strong' }]);
    expect(sanitized.rateValue).toBe('fast');
    expect(sanitized.droppedWarnings).toHaveLength(4);

    const edge = buildEdgeSsml({
      text: 'Ưu đãi giảm ngay, mua hôm nay.',
      voice: 'vi-VN-NamMinhNeural',
      lang: 'vi',
      rate: 1.0,
      tags: dirtyTags as unknown as SpeechTag[],
    });
    expect(edge).toContain('<prosody rate="-12%" pitch="+12%" volume="+3dB">giảm</prosody>');
    expect(edge).toContain('<break time="400ms"/>');

    const vieneu = buildVieNeuSegments({
      text: 'Ưu đãi giảm ngay, mua hôm nay.',
      rate: 1.0,
      tags: dirtyTags as unknown as SpeechTag[],
    });
    expect(vieneu.chunks).toHaveLength(2);
    expect(vieneu.chunks[0]?.pauseAfterMs).toBe(400);
    expect(vieneu.warnings.some((w) => w.includes('VieNeu'))).toBe(true);

    const eleven = buildElevenLabsTextAndParams({
      text: 'Ưu đãi giảm ngay, mua hôm nay.',
      rate: 1.0,
      tags: dirtyTags as unknown as SpeechTag[],
    });
    expect(eleven.text).toContain('<break time="0.40s"/>');
    expect(eleven.stability).toBeLessThan(0.48);
    expect(formatEdgeRatePercent(1.1)).toBe('+10%');
  });
});
