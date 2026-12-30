import React, { useRef, useState } from 'react';
import { Download, Film, Mail, Share2, Square } from 'lucide-react';
import { formatBytes, formatDurationShort } from '../engine/colorMath';
import { downloadBlob, shareFileNative } from '../engine/emailShare';
import { generateVideoGif } from '../engine/gifEngine';
import type {
  GifConfig,
  GifDirection,
  GifResult,
  VideoClip,
  VideoRecipe,
} from '../types/studio';
import { SliderControl } from './SliderControl';

interface GifStudioPanelProps {
  clips: VideoClip[];
  recipe: VideoRecipe;
  totalDuration: number;
  videoElementsRef: React.RefObject<Record<string, HTMLVideoElement | null>>;
  latestGif: GifResult | null;
  onGifCreated: (result: GifResult) => void;
  onEmailGif: () => void;
  onToast: (msg: string) => void;
}

export const GifStudioPanel: React.FC<GifStudioPanelProps> = ({
  clips,
  recipe,
  totalDuration,
  videoElementsRef,
  latestGif,
  onGifCreated,
  onEmailGif,
  onToast,
}) => {
  const [config, setConfig] = useState<GifConfig>({
    startTime: 0,
    endTime: Math.min(3.0, Math.max(0.5, totalDuration)),
    fps: 10,
    width: 320,
    maxColors: 128,
    speed: 1,
    direction: 'forward',
    loopForever: true,
  });
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const handleGenerate = async () => {
    setIsGenerating(true);
    setProgress(2);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const result = await generateVideoGif({
        clips,
        recipe,
        config,
        videoElements: videoElementsRef.current,
        signal: ctrl.signal,
        onProgress: setProgress,
      });
      onGifCreated(result);
      onToast(`GIF ready (${result.frameCount} frames, ${formatBytes(result.sizeBytes)})`);
    } catch (err) {
      if (err instanceof Error && err.message.includes('cancelled')) {
        onToast('GIF creation cancelled');
      } else {
        onToast('Could not generate GIF. Try a shorter range.');
      }
    } finally {
      setIsGenerating(false);
      abortRef.current = null;
    }
  };

  const handleShareGif = async () => {
    if (!latestGif) return;
    const status = await shareFileNative({
      blob: latestGif.blob,
      filename: 'kroma-motion.gif',
      title: 'Kroma Motion GIF',
      text: 'Animated GIF exported from Kroma Motion.',
    });
    if (status === 'unsupported') {
      downloadBlob(latestGif.blob, 'kroma-motion.gif');
      onToast('Saved GIF (native Share Sheet available on iPhone Safari)');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="panel-section">
        <h2 className="section-title">Video → Animated GIF Studio</h2>
        <p className="section-note">
          Exports a real looping GIF89a with all active Color, Filter, Light Room, Pencil/Anime Art, and Title effects baked in.
        </p>

        <div className="grid-2">
          <SliderControl
            id="gif-start"
            label="Start"
            value={Math.min(config.startTime, Math.max(0, totalDuration - 0.2))}
            min={0}
            max={Math.max(0.2, totalDuration - 0.2)}
            step={0.1}
            unit="s"
            defaultValue={0}
            onChange={(v) =>
              setConfig((c) => ({
                ...c,
                startTime: v,
                endTime: Math.max(v + 0.3, Math.min(totalDuration, c.endTime)),
              }))
            }
          />
          <SliderControl
            id="gif-end"
            label="End"
            value={Math.min(config.endTime, totalDuration)}
            min={Math.min(totalDuration, config.startTime + 0.25)}
            max={Math.max(0.5, totalDuration)}
            step={0.1}
            unit="s"
            defaultValue={Math.min(3, totalDuration)}
            onChange={(v) => setConfig((c) => ({ ...c, endTime: v }))}
          />
        </div>

        <div className="field">
          <span className="field-label">Playback Direction</span>
          <div className="chip-row">
            {(['forward', 'reverse', 'boomerang'] as GifDirection[]).map((dir) => (
              <button
                key={dir}
                type="button"
                className={`chip ${config.direction === dir ? 'active' : ''}`}
                onClick={() => setConfig((c) => ({ ...c, direction: dir }))}
              >
                {dir === 'forward' ? 'Forward' : dir === 'reverse' ? 'Reverse' : 'Boomerang'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="gif-fps" className="field-label">Frame Rate</label>
            <select id="gif-fps" className="select" value={config.fps} onChange={(e) => setConfig((c) => ({ ...c, fps: Number(e.target.value) }))}>
              <option value={6}>6 fps (Tiny)</option>
              <option value={10}>10 fps (Balanced)</option>
              <option value={12}>12 fps (Anime)</option>
              <option value={15}>15 fps (Smooth)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="gif-width" className="field-label">Width</label>
            <select id="gif-width" className="select" value={config.width} onChange={(e) => setConfig((c) => ({ ...c, width: Number(e.target.value) }))}>
              <option value={240}>240px (Email Safe)</option>
              <option value={320}>320px (Social)</option>
              <option value={420}>420px (Crisp)</option>
              <option value={480}>480px (HD GIF)</option>
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="gif-speed" className="field-label">Speed</label>
            <select id="gif-speed" className="select" value={config.speed} onChange={(e) => setConfig((c) => ({ ...c, speed: Number(e.target.value) }))}>
              <option value={0.5}>0.5× Slow</option>
              <option value={1}>1× Normal</option>
              <option value={1.5}>1.5× Fast</option>
              <option value={2}>2× Timelapse</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="gif-colors" className="field-label">Palette</label>
            <select id="gif-colors" className="select" value={config.maxColors} onChange={(e) => setConfig((c) => ({ ...c, maxColors: Number(e.target.value) as 64 | 128 | 256 }))}>
              <option value={64}>64 Colors</option>
              <option value={128}>128 Colors</option>
              <option value={256}>256 Colors</option>
            </select>
          </div>
        </div>

        <label className="check-label">
          <input
            type="checkbox"
            checked={config.loopForever}
            onChange={(e) => setConfig((c) => ({ ...c, loopForever: e.target.checked }))}
          />
          <span>Loop infinitely</span>
        </label>

        {isGenerating ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <progress max={100} value={progress} style={{ width: '100%' }}>
              {progress}%
            </progress>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-amber)' }}>
                Encoding GIF… {progress}%
              </span>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => abortRef.current?.abort()}
              >
                <Square size={12} aria-hidden="true" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-primary" onClick={handleGenerate}>
            <Film size={15} aria-hidden="true" />
            <span>Generate Animated GIF</span>
          </button>
        )}
      </div>

      {latestGif && (
        <div className="panel-section">
          <div className="section-header">
            <h2 className="section-title">Live GIF Preview</h2>
            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
              {latestGif.width}×{latestGif.height} · {latestGif.frameCount}f · {formatBytes(latestGif.sizeBytes)}
            </span>
          </div>
          <div className="gif-preview-box">
            <img src={latestGif.url} alt="Generated animated GIF preview" />
          </div>
          <p className="section-note">
            Loop duration: {formatDurationShort(latestGif.durationSec)}
          </p>
          <div className="grid-2">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => downloadBlob(latestGif.blob, 'kroma-motion.gif')}
            >
              <Download size={14} aria-hidden="true" />
              <span>Save GIF</span>
            </button>
            <button type="button" className="btn btn-sm" onClick={handleShareGif}>
              <Share2 size={14} aria-hidden="true" />
              <span>iOS Share</span>
            </button>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onEmailGif}>
            <Mail size={14} aria-hidden="true" />
            <span>Send GIF via Email</span>
          </button>
        </div>
      )}
    </div>
  );
};
