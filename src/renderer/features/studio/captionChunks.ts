/**
 * Bản TS của chunkCaptionWords trong scenes/_shared/karaoke-caption.js.
 * Giữ hai bản đồng bộ: ngắt sau . ! ? …, ưu tiên dấu phẩy khi câu dài, tối đa maxWords từ/cụm.
 */
const SENTENCE_END = /[.!?…]+["'”’)\]]*$/;
const CLAUSE_END = /[,;:，；：–—-]+["'”’)\]]*$/;

export function chunkCaptionWords(words: string[], maxWords = 6, minWords = 3): string[][] {
  const sentences: string[][] = [];
  let cur: string[] = [];
  for (const w of words) {
    cur.push(w);
    if (SENTENCE_END.test(w.trim())) {
      sentences.push(cur);
      cur = [];
    }
  }
  if (cur.length) sentences.push(cur);

  const chunks: string[][] = [];
  for (const sentence of sentences) {
    let start = 0;
    while (sentence.length - start > maxWords) {
      const limit = start + maxWords;
      let cut = -1;
      for (let i = limit - 1; i >= start + minWords - 1; i--) {
        if (CLAUSE_END.test(sentence[i]!.trim())) {
          cut = i + 1;
          break;
        }
      }
      if (cut === -1) {
        const remaining = sentence.length - start;
        const parts = Math.ceil(remaining / maxWords);
        cut = start + Math.ceil(remaining / parts);
      }
      chunks.push(sentence.slice(start, cut));
      start = cut;
    }
    const tail = sentence.slice(start);
    const prev = chunks[chunks.length - 1];
    if (
      tail.length === 1 &&
      prev &&
      prev.length < maxWords + 1 &&
      !SENTENCE_END.test(prev[prev.length - 1]!.trim())
    ) {
      prev.push(tail[0]!);
      continue;
    }
    if (tail.length) chunks.push(tail);
  }
  return chunks;
}

/** Trả về cụm chứa từ có chỉ số wordIdx. */
export function chunkAtWord(words: string[], wordIdx: number): string {
  let offset = 0;
  for (const chunk of chunkCaptionWords(words)) {
    if (wordIdx < offset + chunk.length) return chunk.join(' ');
    offset += chunk.length;
  }
  return '';
}
