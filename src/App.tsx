import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Film,
  Palette,
  SlidersHorizontal,
  SunMedium,
} from 'lucide-react';
import { ArtStudioPanel } from './components/ArtStudioPanel';
import { CameraRecordDialog } from './components/CameraRecordDialog';
import { ClipInspectorDialog } from './components/ClipInspectorDialog';
import { EditPanel } from './components/EditPanel';
import { ExportEmailDialog } from './components/ExportEmailDialog';
import { FiltersPanel } from './components/FiltersPanel';
import { GifStudioPanel } from './components/GifStudioPanel';
import { LightRoomPanel } from './components/LightRoomPanel';
import { TimelineStrip } from './components/TimelineStrip';
import { TopBar } from './components/TopBar';
import { VideoMonitor } from './components/VideoMonitor';
import { FILTER_PRESETS } from './data/presets';
import { VideoAudioEngine } from './engine/audioEngine';
import { sampleWhiteBalanceFromRgb } from './engine/colorMath';
import { renderDemoScene } from './engine/demoVideoGenerator';
import { resolveTimelinePosition } from './engine/timelineMath';
import {
  computeVideoScopes,
  getCropRatio,
  renderFilterThumbnail,
  renderVideoFrame,
} from './engine/videoPipeline';
import { useStudioState } from './hooks/useStudioState';
import type { ActiveTab, ScopeData } from './types/studio';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ size?: number; 'aria-hidden'?: boolean }> }> = [
  { id: 'edit', label: 'Edit', icon: SlidersHorizontal },
  { id: 'filters', label: 'Filters', icon: Palette },
  { id: 'light', label: 'Light', icon: SunMedium },
  { id: 'art', label: 'Art', icon: Clapperboard },
  { id: 'gif', label: 'GIF', icon: Film },
];

export default function App() {
  const studio = useStudioState();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const demoCanvasARef = useRef<HTMLCanvasElement | null>(null);
  const demoCanvasBRef = useRef<HTMLCanvasElement | null>(null);
  const lastImageDataRef = useRef<ImageData | null>(null);
  const audioEngineRef = useRef<VideoAudioEngine | null>(null);
  const lastScopeTsRef = useRef(0);

  const [scopes, setScopes] = useState<ScopeData | null>(null);
  const [vuLevel, setVuLevel] = useState(0);
  const [filterThumbs, setFilterThumbs] = useState<Record<string, string>>({});
  const [exportOpen, setExportOpen] = useState(false);
  const [exportInitialMode, setExportInitialMode] = useState<'export' | 'email'>('export');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  // Lazy-init audio engine & scratch demo canvases
  useEffect(() => {
    audioEngineRef.current = new VideoAudioEngine();
    demoCanvasARef.current = document.createElement('canvas');
    demoCanvasARef.current.width = 640;
    demoCanvasARef.current.height = 360;
    demoCanvasBRef.current = document.createElement('canvas');
    demoCanvasBRef.current.width = 640;
    demoCanvasBRef.current.height = 360;
    return () => {
      audioEngineRef.current?.dispose();
    };
  }, []);

  // File-based hidden video elements for zero-latency scrubbing & playback
  const fileClips = useMemo(
    () => studio.clips.filter((c) => c.sourceType === 'file' && c.objectUrl),
    [studio.clips],
  );

  // Render active frame whenever playhead, clips, recipe, or overlays change
  useEffect(() => {
    const canvas = canvasRef.current;
    const demoA = demoCanvasARef.current;
    const demoB = demoCanvasBRef.current;
    if (!canvas || !demoA || !demoB) return;

    const pos = resolveTimelinePosition(studio.clips, studio.playhead);
    if (!pos) return;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    // Adapt monitor canvas aspect ratio to selected crop
    const ratio = getCropRatio(
      studio.recipe.color.cropAspect,
      pos.activeClip.naturalWidth,
      pos.activeClip.naturalHeight,
    );
    const targetW = ratio >= 1 ? 640 : Math.max(240, Math.round(360 * ratio));
    const targetH = ratio >= 1 ? Math.max(200, Math.round(640 / ratio)) : 360;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    let activeSrc: CanvasImageSource | null = null;
    let activeW = 640;
    let activeH = 360;

    if (pos.activeClip.sourceType === 'demo' && pos.activeClip.demoScene) {
      const dCtx = demoA.getContext('2d');
      if (dCtx) {
        renderDemoScene(dCtx, pos.activeClip.demoScene, 640, 360, pos.activeLocalTime);
        activeSrc = demoA;
      }
    } else {
      const vEl = studio.videoElementsRef.current[pos.activeClip.id];
      if (vEl && vEl.readyState >= 1) {
        if (Math.abs(vEl.currentTime - pos.activeLocalTime) > 0.14) {
          try { vEl.currentTime = pos.activeLocalTime; } catch { /* ignore */ }
        }
        if (studio.isPlaying && vEl.paused) {
          vEl.playbackRate = pos.activeClip.speed || 1;
          vEl.play().catch(() => {});
        } else if (!studio.isPlaying && !vEl.paused) {
          vEl.pause();
        }
        audioEngineRef.current?.attachVideoElement(vEl);
        audioEngineRef.current?.applyMix(
          studio.recipe.audio,
          pos.globalTime,
          studio.totalDuration,
          pos.activeClip.muted,
          pos.activeClip.volume,
        );
        activeSrc = vEl;
        activeW = vEl.videoWidth || pos.activeClip.naturalWidth;
        activeH = vEl.videoHeight || pos.activeClip.naturalHeight;
      }
    }

    // Pause non-active file video elements
    fileClips.forEach((fc) => {
      if (fc.id !== pos.activeClip.id && fc.id !== pos.transition?.prevClip.id) {
        const el = studio.videoElementsRef.current[fc.id];
        if (el && !el.paused) el.pause();
      }
    });

    let prevSrc: CanvasImageSource | null = null;
    let prevW = 640;
    let prevH = 360;
    if (pos.transition) {
      const pc = pos.transition.prevClip;
      if (pc.sourceType === 'demo' && pc.demoScene) {
        const dCtxB = demoB.getContext('2d');
        if (dCtxB) {
          renderDemoScene(dCtxB, pc.demoScene, 640, 360, pos.transition.prevLocalTime);
          prevSrc = demoB;
        }
      } else {
        const pEl = studio.videoElementsRef.current[pc.id];
        if (pEl && pEl.readyState >= 1) {
          prevSrc = pEl;
          prevW = pEl.videoWidth || pc.naturalWidth;
          prevH = pEl.videoHeight || pc.naturalHeight;
        }
      }
    }

    if (!activeSrc) return;

    const isHeavyArt = studio.recipe.art.mode !== 'none';
    const maxEdge = studio.isPlaying ? (isHeavyArt ? 380 : 480) : 640;

    const processed = renderVideoFrame({
      targetCtx: ctx,
      targetWidth: canvas.width,
      targetHeight: canvas.height,
      activeSource: activeSrc,
      activeSourceW: activeW,
      activeSourceH: activeH,
      prevSource: prevSrc,
      prevSourceW: prevW,
      prevSourceH: prevH,
      transitionType: pos.transition?.type ?? 'cut',
      transitionWeight: pos.transition?.weight ?? 1,
      recipe: studio.recipe,
      globalTime: pos.globalTime,
      processMaxEdge: maxEdge,
      bypassEffects: studio.overlays.peekOriginal,
      splitCompare: studio.overlays.splitCompare,
      splitPosition: studio.overlays.splitPosition,
    });

    if (processed) {
      lastImageDataRef.current = processed;
      const now = performance.now();
      if (
        now - lastScopeTsRef.current > 180 &&
        (studio.overlays.showScopesOverlay || inspectorOpen)
      ) {
        lastScopeTsRef.current = now;
        setScopes(computeVideoScopes(processed));
      }
    }

    setVuLevel(
      studio.recipe.audio.muted
        ? 0
        : (audioEngineRef.current?.getMeterLevel(studio.isPlaying, pos.globalTime) ?? 0),
    );
  }, [
    studio.clips,
    studio.playhead,
    studio.recipe,
    studio.overlays,
    studio.isPlaying,
    studio.totalDuration,
    studio.videoElementsRef,
    fileClips,
    inspectorOpen,
  ]);

  // Generate miniature live Filter thumbnails when switching to Filters tab
  useEffect(() => {
    if (studio.activeTab !== 'filters') return;
    const srcCanvas = demoCanvasARef.current;
    if (!srcCanvas) return;
    const pos = resolveTimelinePosition(studio.clips, studio.playhead);
    const snap = document.createElement('canvas');
    snap.width = 96;
    snap.height = 60;
    const sCtx = snap.getContext('2d');
    if (!sCtx || !pos) return;
    if (pos.activeClip.sourceType === 'demo' && pos.activeClip.demoScene) {
      renderDemoScene(sCtx, pos.activeClip.demoScene, 96, 60, pos.activeLocalTime);
    } else if (canvasRef.current) {
      sCtx.drawImage(canvasRef.current, 0, 0, 96, 60);
    }
    const next: Record<string, string> = {};
    FILTER_PRESETS.forEach((p) => {
      next[p.id] = renderFilterThumbnail(snap, p, studio.recipe);
    });
    setFilterThumbs(next);
    // Regenerate when tab opens or selected clip changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio.activeTab, studio.selectedClipId]);

  const handleImportFiles = useCallback(
    async (files: FileList) => {
      for (let i = 0; i < files.length; i++) {
        await studio.importVideoFile(files[i], i === 0);
      }
    },
    [studio],
  );

  const handleSampleWb = useCallback(
    (r: number, g: number, b: number) => {
      const wb = sampleWhiteBalanceFromRgb(r, g, b);
      studio.patchLight({ kelvin: wb.kelvin, tint: wb.tint });
      studio.setOverlays((o) => ({ ...o, eyedropperActive: false }));
      studio.showToast(`White Balance calibrated: ${wb.kelvin}K`);
    },
    [studio],
  );

  const handleTabClick = (tab: ActiveTab) => {
    studio.setActiveTab(tab);
  };

  return (
    <div className="studio-shell">
      {/* Hidden <video> elements driving imported clips */}
      {fileClips.map((fc) => (
        <video
          key={fc.id}
          ref={(el) => {
            studio.videoElementsRef.current[fc.id] = el;
          }}
          src={fc.objectUrl}
          playsInline
          crossOrigin="anonymous"
          preload="auto"
          className="visually-hidden"
          muted={studio.recipe.audio.muted || fc.muted}
          {...({ 'webkit-playsinline': 'true' } as React.VideoHTMLAttributes<HTMLVideoElement>)}
        />
      ))}

      <TopBar
        canUndo={studio.canUndo}
        canRedo={studio.canRedo}
        onUndo={studio.undo}
        onRedo={studio.redo}
        onReset={studio.resetRecipe}
        onImportFiles={handleImportFiles}
        onOpenCamera={() => setCameraOpen(true)}
        onOpenInspector={() => setInspectorOpen(true)}
        onOpenExport={() => {
          setExportInitialMode('export');
          setExportOpen(true);
        }}
      />

      <main className="workspace">
        <div className="stage-column">
          <VideoMonitor
            canvasRef={canvasRef}
            isPlaying={studio.isPlaying}
            isLooping={studio.isLooping}
            muted={studio.recipe.audio.muted}
            playhead={studio.playhead}
            totalDuration={studio.totalDuration}
            vuLevel={vuLevel}
            overlays={studio.overlays}
            scopes={scopes}
            onTogglePlay={() => {
              audioEngineRef.current?.ensureContext();
              studio.setIsPlaying((p) => !p);
            }}
            onToggleLoop={() => studio.setIsLooping((l) => !l)}
            onToggleMute={() => studio.patchAudio({ muted: !studio.recipe.audio.muted })}
            onStepFrame={(dt) => {
              studio.setIsPlaying(false);
              studio.setPlayhead((t) => Math.max(0, Math.min(studio.totalDuration, t + dt)));
            }}
            onSeekStart={() => studio.setPlayhead(0)}
            onUpdateOverlays={(patch) => studio.setOverlays((o) => ({ ...o, ...patch }))}
            onSampleCanvasPixel={handleSampleWb}
          />

          <TimelineStrip
            clips={studio.clips}
            selectedClipId={studio.selectedClipId}
            playhead={studio.playhead}
            totalDuration={studio.totalDuration}
            onSelectClip={studio.setSelectedClipId}
            onSeek={(t) => studio.setPlayhead(t)}
            onSplit={studio.splitAtPlayhead}
            onDuplicate={studio.duplicateClip}
            onDelete={studio.deleteClip}
            onMove={studio.moveClip}
          />
        </div>

        <aside className="inspector-column" aria-label="Editing controls">
          <nav className="inspector-tabs-desktop" aria-label="Studio tools">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = studio.activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-tab ${active ? 'active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleTabClick(item.id)}
                >
                  <Icon size={17} aria-hidden={true} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="inspector-scroll">
            {studio.activeTab === 'edit' && (
              <EditPanel
                subTab={studio.editSubTab}
                onSubTabChange={studio.setEditSubTab}
                selectedClip={studio.selectedClip}
                totalDuration={studio.totalDuration}
                color={studio.recipe.color}
                audio={studio.recipe.audio}
                titles={studio.recipe.titles}
                onUpdateClip={studio.updateClip}
                onSetTransition={studio.setClipTransition}
                onPatchColor={studio.patchColor}
                onPatchAudio={studio.patchAudio}
                onPatchTitles={studio.patchTitles}
                onAutoColor={() => studio.runAutoColor(lastImageDataRef.current)}
              />
            )}

            {studio.activeTab === 'filters' && (
              <FiltersPanel
                filter={studio.recipe.filter}
                favoriteIds={studio.favoriteFilters}
                customPresets={studio.customPresets}
                thumbnails={filterThumbs}
                onPatchFilter={studio.patchFilter}
                onToggleFavorite={studio.toggleFavoriteFilter}
                onSavePreset={studio.saveCustomPreset}
                onApplyPreset={studio.applyCustomPreset}
                onDeletePreset={studio.deleteCustomPreset}
              />
            )}

            {studio.activeTab === 'light' && (
              <LightRoomPanel
                light={studio.recipe.light}
                eyedropperActive={studio.overlays.eyedropperActive}
                onPatchLight={studio.patchLight}
                onToggleEyedropper={() => {
                  studio.setOverlays((o) => ({ ...o, eyedropperActive: !o.eyedropperActive }));
                  studio.showToast('Tap any neutral gray/white area on the video frame');
                }}
              />
            )}

            {studio.activeTab === 'art' && (
              <ArtStudioPanel
                art={studio.recipe.art}
                onPatchArt={studio.patchArt}
                onOpenGifBridge={() => studio.setActiveTab('gif')}
              />
            )}

            {studio.activeTab === 'gif' && (
              <GifStudioPanel
                clips={studio.clips}
                recipe={studio.recipe}
                totalDuration={studio.totalDuration}
                videoElementsRef={studio.videoElementsRef}
                latestGif={studio.latestGif}
                onGifCreated={studio.setLatestGif}
                onEmailGif={() => {
                  setExportInitialMode('email');
                  setExportOpen(true);
                }}
                onToast={studio.showToast}
              />
            )}
          </div>
        </aside>
      </main>

      {/* Fixed Bottom Navigation for iPhone / Mobile */}
      <nav className="bottom-nav" aria-label="Studio navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = studio.activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-tab ${active ? 'active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => handleTabClick(item.id)}
            >
              <Icon size={18} aria-hidden={true} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <ExportEmailDialog
        open={exportOpen}
        initialMode={exportInitialMode}
        clips={studio.clips}
        recipe={studio.recipe}
        canvasRef={canvasRef}
        videoElementsRef={studio.videoElementsRef}
        audioStream={audioEngineRef.current?.getCaptureStream() ?? null}
        latestGif={studio.latestGif}
        recentRecipients={studio.recentRecipients}
        onSaveRecipient={studio.addRecentRecipient}
        onClose={() => setExportOpen(false)}
        onToast={studio.showToast}
      />

      <CameraRecordDialog
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onRecordedFile={(file) => studio.importVideoFile(file, true)}
        onToast={studio.showToast}
      />

      <ClipInspectorDialog
        open={inspectorOpen}
        clips={studio.clips}
        selectedClip={studio.selectedClip}
        scopes={scopes}
        onRestoreDemos={studio.restoreDemoReel}
        onClose={() => setInspectorOpen(false)}
      />

      {studio.toastMsg && (
        <div className="toast" role="status" aria-live="polite">
          {studio.toastMsg}
        </div>
      )}
    </div>
  );
}
