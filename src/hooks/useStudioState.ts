import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_RECIPE, DEMO_CLIPS } from '../data/presets';
import { computeAutoColorGrade } from '../engine/colorMath';
import {
  clampTrim,
  getTimelineTotalDuration,
  resolveTimelinePosition,
  splitClipAtTime,
} from '../engine/timelineMath';
import type {
  ActiveTab,
  ArtStudioState,
  AudioMixState,
  ColorGradeState,
  CustomPreset,
  EditSubTab,
  FilterState,
  GifResult,
  LightRoomState,
  MonitorOverlayOptions,
  TitleOverlayState,
  TransitionType,
  VideoClip,
  VideoRecipe,
} from '../types/studio';

const LS_PRESETS = 'kroma_motion_presets_v1';
const LS_FAVS = 'kroma_motion_favorites_v1';
const LS_RECIPIENTS = 'kroma_motion_recipients_v1';
const MAX_HISTORY = 40;

function cloneRecipe(r: VideoRecipe): VideoRecipe {
  return JSON.parse(JSON.stringify(r)) as VideoRecipe;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function useStudioState() {
  const [clips, setClips] = useState<VideoClip[]>(DEMO_CLIPS);
  const [selectedClipId, setSelectedClipId] = useState<string>(DEMO_CLIPS[0].id);
  const [recipe, setRecipe] = useState<VideoRecipe>(() => cloneRecipe(DEFAULT_RECIPE));
  const [history, setHistory] = useState<VideoRecipe[]>([]);
  const [future, setFuture] = useState<VideoRecipe[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('edit');
  const [editSubTab, setEditSubTab] = useState<EditSubTab>('timeline');

  const [isPlaying, setIsPlaying] = useState(true);
  const [isLooping, setIsLooping] = useState(true);
  const [playhead, setPlayhead] = useState(0);

  const [overlays, setOverlays] = useState<MonitorOverlayOptions>({
    ruleOfThirds: false,
    safeMargins: false,
    splitCompare: false,
    splitPosition: 0.5,
    peekOriginal: false,
    eyedropperActive: false,
    showScopesOverlay: false,
  });

  const [customPresets, setCustomPresets] = useState<CustomPreset[]>(() =>
    readJson<CustomPreset[]>(LS_PRESETS, []),
  );
  const [favoriteFilters, setFavoriteFilters] = useState<string[]>(() =>
    readJson<string[]>(LS_FAVS, ['cinema-teal-orange', 'film-portra-400', 'bw-trix-400']),
  );
  const [recentRecipients, setRecentRecipients] = useState<string[]>(() =>
    readJson<string[]>(LS_RECIPIENTS, []),
  );

  const [latestGif, setLatestGif] = useState<GifResult | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const videoElementsRef = useRef<Record<string, HTMLVideoElement | null>>({});
  const playheadRef = useRef(0);
  playheadRef.current = playhead;

  const totalDuration = useMemo(() => getTimelineTotalDuration(clips), [clips]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  // Persist localStorage caches
  useEffect(() => {
    try { localStorage.setItem(LS_PRESETS, JSON.stringify(customPresets)); } catch { /* ignore */ }
  }, [customPresets]);
  useEffect(() => {
    try { localStorage.setItem(LS_FAVS, JSON.stringify(favoriteFilters)); } catch { /* ignore */ }
  }, [favoriteFilters]);
  useEffect(() => {
    try { localStorage.setItem(LS_RECIPIENTS, JSON.stringify(recentRecipients)); } catch { /* ignore */ }
  }, [recentRecipients]);

  // Keep playhead within totalDuration
  useEffect(() => {
    if (playhead > totalDuration && totalDuration > 0) {
      setPlayhead(totalDuration);
    }
  }, [totalDuration, playhead]);

  // History helper
  const updateRecipe = useCallback(
    (updater: (prev: VideoRecipe) => VideoRecipe, recordUndo = true) => {
      setRecipe((prev) => {
        const next = updater(prev);
        if (recordUndo) {
          setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), cloneRecipe(prev)]);
          setFuture([]);
        }
        return next;
      });
    },
    [],
  );

  const patchColor = useCallback(
    (patch: Partial<ColorGradeState>) =>
      updateRecipe((r) => ({ ...r, color: { ...r.color, ...patch } })),
    [updateRecipe],
  );
  const patchFilter = useCallback(
    (patch: Partial<FilterState>) =>
      updateRecipe((r) => ({ ...r, filter: { ...r.filter, ...patch } })),
    [updateRecipe],
  );
  const patchLight = useCallback(
    (patch: Partial<LightRoomState>) =>
      updateRecipe((r) => ({ ...r, light: { ...r.light, ...patch } })),
    [updateRecipe],
  );
  const patchArt = useCallback(
    (patch: Partial<ArtStudioState>) =>
      updateRecipe((r) => ({ ...r, art: { ...r.art, ...patch } })),
    [updateRecipe],
  );
  const patchAudio = useCallback(
    (patch: Partial<AudioMixState>) =>
      updateRecipe((r) => ({ ...r, audio: { ...r.audio, ...patch } })),
    [updateRecipe],
  );
  const patchTitles = useCallback(
    (patch: Partial<TitleOverlayState>) =>
      updateRecipe((r) => ({ ...r, titles: { ...r.titles, ...patch } })),
    [updateRecipe],
  );

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setFuture((f) => [cloneRecipe(recipe), ...f.slice(0, MAX_HISTORY - 1)]);
      setRecipe(previous);
      showToast('Undid last change');
      return h.slice(0, -1);
    });
  }, [recipe, showToast]);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), cloneRecipe(recipe)]);
      setRecipe(next);
      showToast('Redid change');
      return f.slice(1);
    });
  }, [recipe, showToast]);

  const resetRecipe = useCallback(() => {
    updateRecipe(() => {
      const fresh = cloneRecipe(DEFAULT_RECIPE);
      fresh.titles.endTime = Math.max(4, Math.min(10, totalDuration));
      return fresh;
    });
    showToast('Reset all edits');
  }, [updateRecipe, totalDuration, showToast]);

  // Auto-color grade from current frame pixel buffer
  const runAutoColor = useCallback(
    (imageData: ImageData | null) => {
      if (!imageData) return;
      const auto = computeAutoColorGrade(imageData.data, imageData.width, imageData.height);
      updateRecipe((r) => ({
        ...r,
        color: {
          ...r.color,
          exposure: auto.exposure,
          contrast: auto.contrast,
          highlights: auto.highlights,
          shadows: auto.shadows,
          whites: auto.whites,
          blacks: auto.blacks,
          vibrance: auto.vibrance,
        },
        light: {
          ...r.light,
          kelvin: auto.kelvin,
          tint: auto.tint,
        },
      }));
      showToast(`Auto-Color applied (${auto.kelvin}K)`);
    },
    [updateRecipe, showToast],
  );

  // Favorites & Custom LUT Presets
  const toggleFavoriteFilter = useCallback((id: string) => {
    setFavoriteFilters((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }, []);

  const saveCustomPreset = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      const preset: CustomPreset = {
        id: `custom-${Date.now()}`,
        name: clean,
        createdAt: Date.now(),
        recipe: cloneRecipe(recipe),
      };
      setCustomPresets((prev) => [preset, ...prev]);
      showToast(`Saved "${clean}" to My LUTs`);
    },
    [recipe, showToast],
  );

  const deleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const applyCustomPreset = useCallback(
    (preset: CustomPreset) => {
      updateRecipe(() => cloneRecipe(preset.recipe));
      showToast(`Applied "${preset.name}"`);
    },
    [updateRecipe, showToast],
  );

  const addRecentRecipient = useCallback((email: string) => {
    const clean = email.trim().toLowerCase();
    if (!clean || !clean.includes('@')) return;
    setRecentRecipients((prev) => [clean, ...prev.filter((e) => e !== clean)].slice(0, 8));
  }, []);

  // Timeline Clip Actions
  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null,
    [clips, selectedClipId],
  );

  const updateClip = useCallback((clipId: string, patch: Partial<VideoClip>) => {
    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        const next = { ...c, ...patch };
        if (patch.trimStart !== undefined || patch.trimEnd !== undefined) {
          const clamped = clampTrim(next, next.trimStart, next.trimEnd);
          next.trimStart = clamped.trimStart;
          next.trimEnd = clamped.trimEnd;
        }
        return next;
      }),
    );
  }, []);

  const setClipTransition = useCallback(
    (clipId: string, type: TransitionType, duration?: number) => {
      updateClip(clipId, {
        transitionIn: type,
        ...(duration !== undefined ? { transitionDuration: duration } : {}),
      });
    },
    [updateClip],
  );

  const splitAtPlayhead = useCallback(() => {
    const resolved = resolveTimelinePosition(clips, playheadRef.current);
    if (!resolved) return;
    const res = splitClipAtTime(clips, resolved.activeClip.id, playheadRef.current);
    if (!res) {
      showToast('Move playhead away from clip edge to split');
      return;
    }
    setClips(res.clips);
    setSelectedClipId(res.newClipId);
    showToast('Split clip at playhead');
  }, [clips, showToast]);

  const duplicateClip = useCallback(
    (clipId: string) => {
      const idx = clips.findIndex((c) => c.id === clipId);
      if (idx === -1) return;
      const src = clips[idx];
      const copy: VideoClip = {
        ...src,
        id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${src.name} Copy`,
      };
      const next = [...clips];
      next.splice(idx + 1, 0, copy);
      setClips(next);
      setSelectedClipId(copy.id);
      showToast('Clip duplicated');
    },
    [clips, showToast],
  );

  const deleteClip = useCallback(
    (clipId: string) => {
      if (clips.length <= 1) {
        showToast('Keep at least one clip on the timeline');
        return;
      }
      const next = clips.filter((c) => c.id !== clipId);
      setClips(next);
      if (selectedClipId === clipId) {
        setSelectedClipId(next[0].id);
      }
      showToast('Clip removed');
    },
    [clips, selectedClipId, showToast],
  );

  const moveClip = useCallback((clipId: string, dir: -1 | 1) => {
    setClips((prev) => {
      const idx = prev.findIndex((c) => c.id === clipId);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  }, []);

  const restoreDemoReel = useCallback(() => {
    setClips(DEMO_CLIPS);
    setSelectedClipId(DEMO_CLIPS[0].id);
    setPlayhead(0);
    setIsPlaying(true);
    showToast('Loaded Cinema Demo Reel');
  }, [showToast]);

  // Import local video file (iPhone Photos / Files .mov / .mp4 / .webm)
  const importVideoFile = useCallback(
    async (file: File, replaceDemoOnly = false) => {
      const objectUrl = URL.createObjectURL(file);
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.playsInline = true;
      probe.muted = true;
      probe.src = objectUrl;

      const meta = await new Promise<{ duration: number; w: number; h: number }>((resolve) => {
        const done = () => {
          resolve({
            duration: Number.isFinite(probe.duration) && probe.duration > 0.2 ? probe.duration : 5,
            w: probe.videoWidth || 1280,
            h: probe.videoHeight || 720,
          });
        };
        probe.addEventListener('loadedmetadata', done, { once: true });
        probe.addEventListener('error', done, { once: true });
        window.setTimeout(done, 2500);
      });

      const colors = ['#e5a93c', '#4da3c4', '#52b788', '#e5534b', '#c48f6e'];
      const newClip: VideoClip = {
        id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.[^/.]+$/, '').slice(0, 24) || 'Video Clip',
        sourceType: 'file',
        objectUrl,
        mimeType: file.type || 'video/mp4',
        naturalWidth: meta.w,
        naturalHeight: meta.h,
        sourceDuration: Number(meta.duration.toFixed(2)),
        trimStart: 0,
        trimEnd: Number(meta.duration.toFixed(2)),
        speed: 1,
        reversed: false,
        transitionIn: 'dissolve',
        transitionDuration: 0.6,
        muted: false,
        volume: 100,
        accentColor: colors[Math.floor(Math.random() * colors.length)],
      };

      setClips((prev) => {
        if (replaceDemoOnly && prev.every((c) => c.sourceType === 'demo')) {
          return [{ ...newClip, transitionIn: 'cut' }];
        }
        return [...prev, newClip];
      });
      setSelectedClipId(newClip.id);
      setPlayhead(0);
      setIsPlaying(true);
      showToast(`Imported "${newClip.name}"`);
      return newClip;
    },
    [showToast],
  );

  // Playback timer driving global playhead
  useEffect(() => {
    if (!isPlaying || totalDuration <= 0) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.08, (now - lastTs) / 1000);
      lastTs = now;
      setPlayhead((prev) => {
        const next = prev + dt;
        if (next >= totalDuration) {
          if (isLooping) return next % totalDuration;
          setIsPlaying(false);
          return totalDuration;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isLooping, totalDuration]);

  return {
    clips,
    selectedClip,
    selectedClipId,
    setSelectedClipId,
    totalDuration,
    recipe,
    canUndo: history.length > 0,
    canRedo: future.length > 0,
    activeTab,
    setActiveTab,
    editSubTab,
    setEditSubTab,
    isPlaying,
    setIsPlaying,
    isLooping,
    setIsLooping,
    playhead,
    setPlayhead,
    overlays,
    setOverlays,
    customPresets,
    favoriteFilters,
    recentRecipients,
    latestGif,
    setLatestGif,
    toastMsg,
    showToast,
    videoElementsRef,
    patchColor,
    patchFilter,
    patchLight,
    patchArt,
    patchAudio,
    patchTitles,
    undo,
    redo,
    resetRecipe,
    runAutoColor,
    toggleFavoriteFilter,
    saveCustomPreset,
    deleteCustomPreset,
    applyCustomPreset,
    addRecentRecipient,
    updateClip,
    setClipTransition,
    splitAtPlayhead,
    duplicateClip,
    deleteClip,
    moveClip,
    restoreDemoReel,
    importVideoFile,
  };
}
