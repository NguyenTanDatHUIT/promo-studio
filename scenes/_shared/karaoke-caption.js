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

export function createKaraokeCaption(zoneEl, words = [], opts = {}) {
  if (!zoneEl) {
    return { seek() {} };
  }

  const chunkSize = Math.max(4, Math.min(6, opts.chunkSize || 5));
  const chunks = [];
  for (let i = 0; i < words.length; i += chunkSize) {
    chunks.push(words.slice(i, i + chunkSize));
  }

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

      renderChunk(chunkIdx);

      for (const item of activeItems) {
        item.el.classList.remove('is-spoken', 'is-past');
        if (tMs >= item.word.startMs && tMs <= item.word.endMs) {
          item.el.classList.add('is-spoken');
        } else if (tMs > item.word.endMs) {
          item.el.classList.add('is-past');
        }
      }
    },
  };
}
