import React, { useEffect, useRef, useState } from 'react';
import { CURVE_PRESETS } from '../data/presets';
import { buildCurveLut, clamp } from '../engine/colorMath';
import type { CurveChannel, CurvePoint, ToneCurvesState } from '../types/studio';

interface ToneCurveEditorProps {
  curves: ToneCurvesState;
  onChange: (next: ToneCurvesState) => void;
}

const CHANNEL_COLOR: Record<CurveChannel, string> = {
  rgb: '#f4f5f7',
  r: '#e25f5f',
  g: '#52b788',
  b: '#5ea4e6',
};

export const ToneCurveEditor: React.FC<ToneCurveEditorProps> = ({ curves, onChange }) => {
  const [channel, setChannel] = useState<CurveChannel>('rgb');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragIdxRef = useRef<number | null>(null);

  const pts = curves[channel];

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const size = 240;
    ctx.clearRect(0, 0, size, size);

    // Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const p = (size / 4) * i;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    }

    // Diagonal reference
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(0, size); ctx.lineTo(size, 0); ctx.stroke();
    ctx.setLineDash([]);

    // Active spline
    const lut = buildCurveLut(pts);
    ctx.strokeStyle = CHANNEL_COLOR[channel];
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * size;
      const y = size - (lut[i] / 255) * size;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Control handles
    pts.forEach((p, idx) => {
      const x = p.x * size;
      const y = (1 - p.y) * size;
      ctx.fillStyle = idx === 0 || idx === pts.length - 1 ? '#e5a93c' : '#0a0b0d';
      ctx.strokeStyle = CHANNEL_COLOR[channel];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
  }, [pts, channel]);

  const getNormCoords = (ev: React.PointerEvent<HTMLCanvasElement>): CurvePoint => {
    const rect = ev.currentTarget.getBoundingClientRect();
    return {
      x: clamp((ev.clientX - rect.left) / rect.width, 0, 1),
      y: clamp(1 - (ev.clientY - rect.top) / rect.height, 0, 1),
    };
  };

  const handlePointerDown = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const p = getNormCoords(ev);
    let best = 0;
    let bestDist = Infinity;
    pts.forEach((pt, idx) => {
      const d = Math.hypot(pt.x - p.x, pt.y - p.y);
      if (d < bestDist) {
        bestDist = d;
        best = idx;
      }
    });
    dragIdxRef.current = best;
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const handlePointerMove = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const idx = dragIdxRef.current;
    if (idx === null) return;
    const p = getNormCoords(ev);
    const nextPts = pts.map((pt) => ({ ...pt }));
    if (idx === 0) {
      nextPts[idx].x = 0;
      nextPts[idx].y = p.y;
    } else if (idx === nextPts.length - 1) {
      nextPts[idx].x = 1;
      nextPts[idx].y = p.y;
    } else {
      const minX = nextPts[idx - 1].x + 0.04;
      const maxX = nextPts[idx + 1].x - 0.04;
      nextPts[idx].x = clamp(p.x, minX, maxX);
      nextPts[idx].y = p.y;
    }
    onChange({ ...curves, [channel]: nextPts });
  };

  const handlePointerUp = () => {
    dragIdxRef.current = null;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="segmented" role="tablist" aria-label="Tone curve channel">
        {(['rgb', 'r', 'g', 'b'] as CurveChannel[]).map((ch) => (
          <button
            key={ch}
            type="button"
            role="tab"
            aria-selected={channel === ch}
            className={`seg-btn ${channel === ch ? 'active' : ''}`}
            onClick={() => setChannel(ch)}
          >
            {ch.toUpperCase()}
          </button>
        ))}
      </div>

      <div className="curve-box">
        <canvas
          ref={canvasRef}
          width={240}
          height={240}
          style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          aria-label={`Interactive ${channel.toUpperCase()} tone curve editor`}
        />
      </div>

      <div className="chip-row">
        {CURVE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="chip"
            onClick={() =>
              onChange({
                ...curves,
                [channel]: preset.points.map((pt) => ({ ...pt })),
              })
            }
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
};
