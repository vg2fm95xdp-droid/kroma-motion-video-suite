import React, { useEffect, useRef } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { formatDurationShort } from '../engine/colorMath';
import type { ScopeData, VideoClip } from '../types/studio';
import { useDialogLightDismiss } from './dialogUtils';

interface ClipInspectorDialogProps {
  open: boolean;
  clips: VideoClip[];
  selectedClip: VideoClip | null;
  scopes: ScopeData | null;
  onRestoreDemos: () => void;
  onClose: () => void;
}

export const ClipInspectorDialog: React.FC<ClipInspectorDialogProps> = ({
  open,
  clips,
  selectedClip,
  scopes,
  onRestoreDemos,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  useDialogLightDismiss(dialogRef);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open || !scopes || !waveCanvasRef.current) return;
    const c = waveCanvasRef.current;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (h / 4) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    ctx.strokeStyle = '#e5a93c';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    scopes.waveform.forEach((v, idx) => {
      const x = (idx / (scopes.waveform.length - 1)) * w;
      const y = h - v * (h - 6) - 3;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }, [open, scopes]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="inspector-dialog-title"
      className="studio-dialog"
      onClose={onClose}
      {...({ closedby: 'any' } as React.DialogHTMLAttributes<HTMLDialogElement>)}
    >
      <div className="dialog-head">
        <h2 id="inspector-dialog-title">Media Specs & Scopes</h2>
        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close inspector dialog"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body">
        {selectedClip && (
          <div className="panel-section">
            <h3 className="section-title">Selected Clip Specs</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: '0.8rem' }}>
              <div><span style={{ color: 'var(--text-muted)' }}>Name: </span>{selectedClip.name}</div>
              <div><span style={{ color: 'var(--text-muted)' }}>Source: </span>{selectedClip.sourceType === 'demo' ? 'Cinema Demo' : 'Local Video'}</div>
              <div className="mono"><span style={{ color: 'var(--text-muted)' }}>Resolution: </span>{selectedClip.naturalWidth}×{selectedClip.naturalHeight}</div>
              <div className="mono"><span style={{ color: 'var(--text-muted)' }}>Duration: </span>{formatDurationShort(selectedClip.sourceDuration)}</div>
              <div className="mono"><span style={{ color: 'var(--text-muted)' }}>Speed: </span>{selectedClip.speed}× {selectedClip.reversed ? '(Rev)' : ''}</div>
              <div><span style={{ color: 'var(--text-muted)' }}>Transition: </span>{selectedClip.transitionIn}</div>
            </div>
          </div>
        )}

        {scopes && (
          <div className="panel-section">
            <div className="section-header">
              <h3 className="section-title">Luma Waveform Monitor</h3>
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                BLK {scopes.shadowClipPct}% · WHT {scopes.highlightClipPct}%
              </span>
            </div>
            <canvas
              ref={waveCanvasRef}
              width={460}
              height={110}
              style={{
                width: '100%',
                height: 110,
                background: '#08090c',
                borderRadius: 6,
                border: '1px solid var(--border-subtle)',
              }}
            />
          </div>
        )}

        <div className="panel-section">
          <div className="section-header">
            <h3 className="section-title">Timeline Clips ({clips.length})</h3>
            <button type="button" className="btn btn-sm" onClick={() => { onRestoreDemos(); dialogRef.current?.close(); }}>
              <RotateCcw size={13} aria-hidden="true" />
              <span>Load Demo Reel</span>
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {clips.map((c, idx) => (
              <div
                key={c.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '0.78rem',
                  padding: '6px 8px',
                  borderRadius: 6,
                  background: 'var(--bg-obsidian)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <span>
                  <strong className="mono" style={{ color: 'var(--accent-amber)', marginRight: 6 }}>
                    {String(idx + 1).padStart(2, '0')}
                  </strong>
                  {c.name}
                </span>
                <span className="mono" style={{ color: 'var(--text-muted)' }}>
                  {formatDurationShort((c.trimEnd - c.trimStart) / c.speed)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </dialog>
  );
};
