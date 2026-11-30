import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScriptLine } from '@shared/schemas/script-storyboard';
import type { Lang } from '@shared/schemas/common';
import { useT } from '../../i18n';
import { extractFailure, ipc } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';

export function toAudioSource(audioPath: string): string {
  if (/^(data:|blob:|https?:|file:)/i.test(audioPath)) {
    return audioPath;
  }
  const normalized = audioPath.replace(/\\/g, '/');
  return normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`;
}

export function useAudioPreview(projectId: string | null, language: Lang | undefined) {
  const { tError } = useT();
  const addToast = useAppStore((s) => s.addToast);
  const [playingLineId, setPlayingLineId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingLineId(null);
  }, []);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  const toggleLinePreview = useCallback(
    async (line: ScriptLine, editedText?: string) => {
      if (!projectId) return;
      if (playingLineId === line.id) {
        stopAudio();
        return;
      }
      stopAudio();
      setLoadingAudioId(line.id);
      const text = (editedText ?? line.text).trim() || line.text;
      const res = await ipc.previewVoice({
        projectId,
        lineId: line.id,
        text,
        tags: line.tags,
        language,
      });
      setLoadingAudioId(null);
      if (!res.ok) {
        const err = extractFailure(res);
        addToast({
          tone: 'error',
          title: tError(err.code, err.params),
          description: err.code,
        });
        return;
      }

      const audio = new Audio(toAudioSource(res.data.audioPath));
      audioRef.current = audio;
      setPlayingLineId(line.id);
      audio.onended = () => setPlayingLineId(null);
      audio.onerror = () => {
        setPlayingLineId(null);
        addToast({ tone: 'error', title: tError('TTS_PROVIDER_FAILED') });
      };
      try {
        await audio.play();
      } catch {
        setPlayingLineId(null);
      }
    },
    [addToast, language, playingLineId, projectId, stopAudio, tError],
  );

  return { playingLineId, loadingAudioId, toggleLinePreview, stopAudio };
}
