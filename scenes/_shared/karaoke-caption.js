/**
 * Shared karaoke caption renderer (`components/karaoke-caption` equivalent).
 * Displays 4-6 word groups inside the platform-safe caption zone.
 */
export function distributeCaptionWordsFallback(text, startMs, endMs) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  const safeStart = Math.max(0, Number(startMs) || 0);
  const safeEnd = Math.max(safeStart + 200, Number(endMs) || safeStart + 2000);
  const slot = (safeEnd - safeStart) / words.length;
  return words.map((word, idx) => ({
    word,
    startMs: Math.round(safeStart + idx * slot),
    endMs: Math.round(safeStart + (idx + 1) * slot),
  }));
}

const SENTENCE_END = /[.!?…]+["'”’)\]]*$/;
const CLAUSE_END = /[,;:，；：–—-]+["'”’)\]]*$/;

/**
 * Chia danh sách từ thành các cụm phụ đề theo dấu câu:
 * - luôn ngắt sau dấu kết câu (. ! ? …);
 * - nếu câu dài hơn maxWords thì ưu tiên ngắt ở dấu phẩy/chấm phẩy (cụm >= minWords);
 * - không có dấu phẩy phù hợp thì ngắt ở maxWords; tránh để cụm cuối chỉ còn 1 từ.
 */
export function chunkCaptionWords(words, opts = {}) {
  const maxWords = Math.max(3, opts.maxWords || 6);
  const minWords = Math.max(2, Math.min(opts.minWords || 3, maxWords - 1));

  // 1) tách theo câu
  const sentences = [];
  let cur = [];
  for (const w of words) {
    cur.push(w);
    if (SENTENCE_END.test(String(w.word || '').trim())) {
      sentences.push(cur);
      cur = [];
    }
  }
  if (cur.length) sentences.push(cur);

  // 2) tách câu dài thành các cụm
  const chunks = [];
  for (const sentence of sentences) {
    let start = 0;
    while (sentence.length - start > maxWords) {
      const limit = start + maxWords;
      let cut = -1;
      for (let i = limit - 1; i >= start + minWords - 1; i--) {
        if (CLAUSE_END.test(String(sentence[i].word || '').trim())) {
          cut = i + 1;
          break;
        }
      }
      if (cut === -1) {
        // chia cân bằng để không dư lại 1 từ lẻ
        const remaining = sentence.length - start;
        const parts = Math.ceil(remaining / maxWords);
        cut = start + Math.ceil(remaining / parts);
      }
      chunks.push(sentence.slice(start, cut));
      start = cut;
    }
    const tail = sentence.slice(start);
    if (tail.length === 1 && chunks.length > 0 && chunks[chunks.length - 1].length < maxWords + 1) {
      const prev = chunks[chunks.length - 1];
      // chỉ gộp nếu cụm trước cùng câu (không kết thúc bằng dấu kết câu)
      if (!SENTENCE_END.test(String(prev[prev.length - 1].word || '').trim())) {
        prev.push(tail[0]);
        continue;
      }
    }
    if (tail.length) chunks.push(tail);
  }
  return chunks;
}

export function createKaraokeCaption(zoneEl, words = [], opts = {}) {
  if (!zoneEl) {
    return { seek() {} };
  }

  const chunks = chunkCaptionWords(words, { maxWords: opts.maxWordsVisible || 6 });

  zoneEl.textContent = '';
  const pillEl = document.createElement('div');
  pillEl.className = 'karaoke-pill';
  zoneEl.appendChild(pillEl);

  let activeChunkIndex = -2;
  let activeItems = [];

  function renderChunk(chunkIdx) {
    if (chunkIdx === activeChunkIndex) return;
    activeChunkIndex = chunkIdx;
    pillEl.textContent = '';
    activeItems = [];

    if (chunkIdx < 0 || chunkIdx >= chunks.length) {
      pillEl.style.visibility = 'hidden';
      return;
    }

    pillEl.style.visibility = 'visible';
    for (const item of chunks[chunkIdx]) {
      const span = document.createElement('span');
      span.className = 'karaoke-word';
      span.textContent = item.word;
      pillEl.appendChild(span);
      activeItems.push({ el: span, word: item });
    }
  }

  return {
    seek(globalTSec) {
      const tMs = Math.max(0, (Number(globalTSec) || 0) * 1000);
      let chunkIdx = -1;

      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const first = chunk[0];
        const last = chunk[chunk.length - 1];
        const nextFirst = i + 1 < chunks.length ? chunks[i + 1][0] : null;
        const chunkEndMs = nextFirst ? nextFirst.startMs : last.endMs + 400;
        if (tMs >= first.startMs && tMs < chunkEndMs) {
          chunkIdx = i;
          break;
        }
      }

      if (chunkIdx === -1 && chunks.length > 0 && tMs >= chunks[chunks.length - 1][0].startMs) {
        chunkIdx = chunks.length - 1;
      }

      // Phụ đề hiển thị theo cụm từ cố định, không tô sáng chữ đang đọc.
      renderChunk(chunkIdx);
    },
  };
}
