import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  NormalizedScriptLine,
  RenderRecordSummary,
  StoryboardGetResult,
} from '@shared/ipc-contract';
import type { AspectRatio, AssetRef } from '@shared/schemas/common';
import type { SceneTypeId, Storyboard, StoryboardScene } from '@shared/schemas/script-storyboard';
import { useT } from '../../i18n';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';
import { hasSceneOverflow as _hasSceneOverflow, getStoryboardOverflows } from '../storyboard-review/slotLimits';
import { buildDefaultScene, getCatalogEntry } from './sceneCatalogData';

export function useStudioBoard(activeProjectId: string | null) {
  const { t, tError } = useT();
  const refreshProjects = useAppStore((s) => s.refreshProjects);
  const addToast = useAppStore((s) => s.addToast);
  const openProjectWorkspace = useAppStore((s) => s.openProjectWorkspace);

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<StoryboardGetResult | null>(null);
  const [normalizedLines, setNormalizedLines] = useState<NormalizedScriptLine[]>([]);
  const [renders, setRenders] = useState<RenderRecordSummary[]>([]);
  const [uploadedAssets, setUploadedAssets] = useState<AssetRef[]>([]);
  const [editedBoard, setEditedBoard] = useState<Storyboard | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [aspect, setAspect] = useState<AspectRatio>('9:16');
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState('');
  const [busyAction, setBusyAction] = useState<'save' | 'rewrite' | 'approve' | null>(null);
  const [error, setError] = useState<UiErrorInfo | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!activeProjectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const [sbRes, scriptRes, renderRes] = await Promise.all([
      ipc.getStoryboard(activeProjectId),
      ipc.getScript(activeProjectId),
      ipc.listRenders(activeProjectId),
    ]);
    setLoading(false);
    if (!sbRes.ok) {
      setError(extractFailure(sbRes));
      return;
    }
    setData(sbRes.data);
    setEditedBoard(sbRes.data.storyboard);
    setAspect(sbRes.data.storyboard?.formats[0] ?? '9:16');
    setDirty(false);
    setSelectedIdx(0);
    if (scriptRes.ok) setNormalizedLines(scriptRes.data.normalizedLines);
    if (renderRes.ok) setRenders(renderRes.data.renders);
  }, [activeProjectId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const assets = useMemo(() => {
    const map = new Map<string, AssetRef>();
    for (const a of uploadedAssets) map.set(a.id, a);
    for (const sc of editedBoard?.scenes ?? []) {
      for (const id of sc.assetIds) {
        if (!map.has(id)) map.set(id, { id, kind: 'other', path: id });
      }
    }
    return [...map.values()];
  }, [editedBoard, uploadedAssets]);

  const script = data?.script ?? null;
  const version = data?.version ?? null;
  const review = data?.review ?? null;
  const approval = data?.approval ?? null;
  const projectAssets = data?.assets ?? [];
  const selectedScene = editedBoard?.scenes[selectedIdx] ?? null;

  void _hasSceneOverflow;
  const overflows = editedBoard ? getStoryboardOverflows(editedBoard) : [];
  const anyOverflow = overflows.length > 0;
  const blockingIssuesCount = review
    ? review.issues.filter((i) => i.severity === 'blocker' || i.severity === 'major').length
    : 0;
  const hasBlockingIssues = Boolean(review && (!review.passed || blockingIssuesCount > 0));
  const canApprove = Boolean(
    editedBoard && version !== null && !dirty && !anyOverflow && !hasBlockingIssues,
  );

  const updateSelectedScene = (updater: (scene: StoryboardScene) => StoryboardScene) => {
    setEditedBoard((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        scenes: prev.scenes.map((scene, idx) => (idx === selectedIdx ? updater(scene) : scene)),
      };
    });
    setDirty(true);
  };

  const handleSaveEdits = async () => {
    if (!activeProjectId || !editedBoard) return;
    setBusyAction('save');
    const res = await ipc.updateStoryboard({ projectId: activeProjectId, storyboard: editedBoard });
    setBusyAction(null);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    setData((prev) =>
      prev
        ? { ...prev, storyboard: res.data.storyboard, version: res.data.version, review: res.data.review, approval: null }
        : prev,
    );
    setEditedBoard(res.data.storyboard);
    setDirty(false);
  };

  const handleRequestChanges = async () => {
    if (!activeProjectId || version === null) return;
    if (!note.trim()) {
      addToast({ tone: 'warning', title: t('review.script.noteRequired') });
      return;
    }
    setBusyAction('rewrite');
    const res = await ipc.requestStoryboardChanges(activeProjectId, version, note.trim());
    setBusyAction(null);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    setNote('');
    addToast({ tone: 'info', title: t('review.scenes.changesRequestedToast') });
    await loadWorkspace();
    await refreshProjects();
  };

  const handleApprove = useCallback(async () => {
    if (!activeProjectId || version === null || !canApprove) return;
    setBusyAction('approve');
    const res = await ipc.approveStoryboard(activeProjectId, version);
    setBusyAction(null);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    addToast({ tone: 'success', title: t('review.scenes.approvedToast') });
    await refreshProjects();
    // Pipeline tự chạy tiếp (giọng đọc → dựng → xuất); chuyển sang màn Tiến trình.
    await openProjectWorkspace(activeProjectId, 'workflow');
  }, [activeProjectId, addToast, canApprove, openProjectWorkspace, refreshProjects, t, version]);

  const handleAddImage = async () => {
    if (!activeProjectId) return;
    const picked = await ipc.pickFiles({ multi: false });
    if (!picked.ok || picked.data.filePaths.length === 0) return;
    const res = await ipc.addImage({
      projectId: activeProjectId,
      filePath: picked.data.filePaths[0]!,
      kind: 'product_image',
    });
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    setUploadedAssets((prev) => [...prev, ...res.data.assets]);
  };

  const handleAddScene = (sceneType: SceneTypeId = 'ProductHero') => {
    const fallbackLineId = script?.lines[0]?.id ?? editedBoard?.scenes[0]?.lineIds[0] ?? 's1';
    const nextIdx = editedBoard?.scenes.length ?? 0;
    setEditedBoard((prev) => {
      if (!prev) return prev;
      const nextScene = buildDefaultScene(sceneType, fallbackLineId, prev.scenes.length);
      return { ...prev, scenes: [...prev.scenes, nextScene] };
    });
    setSelectedIdx(nextIdx);
    setDirty(true);
  };

  const handleReplaceScene = (sceneType: SceneTypeId) => {
    const entry = getCatalogEntry(sceneType);
    updateSelectedScene((curr) => ({
      ...curr,
      sceneType,
      minSec: entry.minSec,
      props: structuredClone(entry.defaultProps),
    }));
  };

  const handleMoveScene = (delta: -1 | 1) => {
    setEditedBoard((prev) => {
      if (!prev) return prev;
      const target = selectedIdx + delta;
      if (target < 0 || target >= prev.scenes.length) return prev;
      const next = [...prev.scenes];
      const [moved] = next.splice(selectedIdx, 1);
      next.splice(target, 0, moved!);
      return { ...prev, scenes: next };
    });
    setSelectedIdx((prev) => prev + delta);
    setDirty(true);
  };

  const handleDeleteScene = () => {
    if (!editedBoard || editedBoard.scenes.length <= 3) return;
    setEditedBoard((prev) =>
      prev ? { ...prev, scenes: prev.scenes.filter((_, idx) => idx !== selectedIdx) } : prev,
    );
    setSelectedIdx((prev) => Math.max(0, prev - 1));
    setDirty(true);
  };

  const handleToggleAssetOnScene = (assetId: string) => {
    updateSelectedScene((curr) => ({
      ...curr,
      assetIds: curr.assetIds.includes(assetId)
        ? curr.assetIds.filter((id) => id !== assetId)
        : [...curr.assetIds, assetId],
    }));
  };

  const handleThemeChange = (themeId: string) => {
    setEditedBoard((prev) => (prev ? { ...prev, themeId } : prev));
    setDirty(true);
  };

  return {
    loading,
    error,
    setError,
    script,
    normalizedLines,
    renders,
    assets,
    editedBoard,
    selectedIdx,
    setSelectedIdx,
    selectedScene,
    aspect,
    setAspect,
    dirty,
    note,
    setNote,
    busyAction,
    review,
    approval,
    projectAssets,
    overflows,
    anyOverflow,
    hasBlockingIssues,
    blockingIssuesCount,
    canApprove,
    loadWorkspace,
    updateSelectedScene,
    handleSaveEdits,
    handleRequestChanges,
    handleApprove,
    handleAddImage,
    handleAddScene,
    handleReplaceScene,
    handleMoveScene,
    handleDeleteScene,
    handleToggleAssetOnScene,
    handleThemeChange,
  };
}
