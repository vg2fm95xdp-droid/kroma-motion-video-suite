import React, { useEffect, useRef } from 'react';
import {
  Activity,
  Columns2,
  Eye,
  Grid3x3,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatTimecode } from '../engine/colorMath';
import type { MonitorOverlayOptions, ScopeData } from '../types/studio';

interface VideoMonitorProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  isPlaying: boolean;
  isLooping: boolean;
  muted: boolean;
  playhead: number;
  totalDuration: number;
  vuLevel: number;
  overlays: MonitorOverlayOptions;
  scopes: ScopeData | null;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onToggleMute: () => void;
  onStepFrame: (deltaSec: number) => void;
  onSeekStart: () => void;
  onUpdateOverlays: (patch: Partial<MonitorOverlayOptions>) => void;
  onSampleCanvasPixel: (r: number, g: number, b: number) => void;
}

export const VideoMonitor: React.FC<VideoMonitorProps> = ({
  canvasRef,
  isPlaying,
  isLooping,
  muted,
  playhead,
  totalDuration,
  vuLevel,
  overlays,
  scopes,
  onTogglePlay,
  onToggleLoop,
  onToggleMute,
  onStepFrame,
  onSeekStart,
  onUpdateOverlays,
  onSampleCanvasPixel,
}) => {
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!overlays.showScopesOverlay || !scopes || !scopeCanvasRef.current) return;
    const c = scopeCanvasRef.current;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);

    const drawLine = (arr: number[], color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      arr.forEach((v, idx) => {
        const x = (idx / (arr.length - 1)) * w;
        const y = h - v * (h - 2);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };

    drawLine(scopes.r, 'rgba(229,95,95,0.85)');
    drawLine(scopes.g, 'rgba(82,183,136,0.85)');
    drawLine(scopes.b, 'rgba(94,164,230,0.85)');
    drawLine(scopes.luma, 'rgba(244,245,247,0.6)');
  }, [overlays.showScopesOverlay, scopes]);

  const handleCanvasPointerDown = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = (ev.clientX - rect.left) / rect.width;
    const ny = (ev.clientY - rect.top) / rect.height;

    if (overlays.eyedropperActive) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        const px = Math.max(0, Math.min(canvas.width - 1, Math.floor(nx * canvas.width)));
        const py = Math.max(0, Math.min(canvas.height - 1, Math.floor(ny * canvas.height)));
        const d = ctx.getImageData(px, py, 1, 1).data;
        onSampleCanvasPixel(d[0], d[1], d[2]);
      }
      return;
    }

    if (overlays.splitCompare) {
      onUpdateOverlays({ splitPosition: Math.max(0.05, Math.min(0.95, nx)) });
    }
  };

  const handleCanvasPointerMove = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (!overlays.splitCompare || ev.buttons !== 1) return;
    const rect = ev.currentTarget.getBoundingClientRect();
    const nx = (ev.clientX - rect.left) / rect.width;
    onUpdateOverlays({ splitPosition: Math.max(0.05, Math.min(0.95, nx)) });
  };

  return (
    <section className="monitor-wrap" aria-label="Video preview monitor">
      <div className="monitor-canvas-frame">
        <canvas
          ref={canvasRef}
          width={640}
          height={360}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          style={{
            cursor: overlays.eyedropperActive
              ? 'crosshair'
              : overlays.splitCompare
                ? 'ew-resize'
                : 'default',
          }}
        />
        {overlays.ruleOfThirds && <div className="guide-overlay guide-thirds" aria-hidden="true" />}
        {overlays.safeMargins && <div className="guide-overlay guide-safe" aria-hidden="true" />}

        {overlays.showScopesOverlay && scopes && (
          <div className="scopes-overlay" aria-label="Live RGB histogram scopes">
            <canvas ref={scopeCanvasRef} width={120} height={44} />
            <div className="scopes-flags">
              <span>BLK {scopes.shadowClipPct}%</span>
              <span>WHT {scopes.highlightClipPct}%</span>
            </div>
          </div>
        )}
      </div>

      <div className="monitor-hud-bar">
        <div className="transport-group">
          <button
            type="button"
            className="btn btn-icon btn-sm btn-ghost"
            onClick={onSeekStart}
            aria-label="Jump to start"
          >
            <SkipBack size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-play btn-sm"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause playback' : 'Play video'}
          >
            {isPlaying ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="btn btn-icon btn-sm btn-ghost"
            onClick={() => onStepFrame(1 / 24)}
            aria-label="Step forward one frame"
          >
            <SkipForward size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`btn btn-icon btn-sm ${isLooping ? 'btn-active' : 'btn-ghost'}`}
            onClick={onToggleLoop}
            aria-label="Toggle loop playback"
            aria-pressed={isLooping}
          >
            <Repeat size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="timecode-readout mono" aria-live="off">
          {formatTimecode(playhead, 24)}{' '}
          <span className="timecode-total">/ {formatTimecode(totalDuration, 24)}</span>
        </div>

        <div className="transport-group">
          <div className="vu-meter" aria-hidden="true">
            <div className="vu-track">
              <div className="vu-fill" style={{ width: `${Math.round(vuLevel * 100)}%` }} />
            </div>
          </div>
          <button
            type="button"
            className={`btn btn-icon btn-sm ${muted ? 'btn-danger' : 'btn-ghost'}`}
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={`btn btn-icon btn-sm ${overlays.splitCompare ? 'btn-active' : 'btn-ghost'}`}
            onClick={() => onUpdateOverlays({ splitCompare: !overlays.splitCompare })}
            aria-label="Toggle before and after split view"
            title="Before / After Split"
          >
            <Columns2 size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`btn btn-icon btn-sm ${overlays.peekOriginal ? 'btn-active' : 'btn-ghost'}`}
            onPointerDown={() => onUpdateOverlays({ peekOriginal: true })}
            onPointerUp={() => onUpdateOverlays({ peekOriginal: false })}
            onPointerLeave={() => onUpdateOverlays({ peekOriginal: false })}
            aria-label="Hold to peek original"
            title="Hold to Peek Original"
          >
            <Eye size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`btn btn-icon btn-sm ${overlays.ruleOfThirds ? 'btn-active' : 'btn-ghost'}`}
            onClick={() =>
              onUpdateOverlays({
                ruleOfThirds: !overlays.ruleOfThirds,
                safeMargins: !overlays.ruleOfThirds,
              })
            }
            aria-label="Toggle composition guides"
            title="Guides & Safe Margins"
          >
            <Grid3x3 size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`btn btn-icon btn-sm ${overlays.showScopesOverlay ? 'btn-active' : 'btn-ghost'}`}
            onClick={() => onUpdateOverlays({ showScopesOverlay: !overlays.showScopesOverlay })}
            aria-label="Toggle live RGB histogram scopes"
            title="Live RGB Scopes"
          >
            <Activity size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
};
