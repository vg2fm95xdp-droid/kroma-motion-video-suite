import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Film,
  Scissors,
  Trash2,
} from 'lucide-react';
import { formatDurationShort } from '../engine/colorMath';
import { buildTimelineSlots } from '../engine/timelineMath';
import type { VideoClip } from '../types/studio';

interface TimelineStripProps {
  clips: VideoClip[];
  selectedClipId: string;
  playhead: number;
  totalDuration: number;
  onSelectClip: (clipId: string) => void;
  onSeek: (time: number) => void;
  onSplit: () => void;
  onDuplicate: (clipId: string) => void;
  onDelete: (clipId: string) => void;
  onMove: (clipId: string, dir: -1 | 1) => void;
}

export const TimelineStrip: React.FC<TimelineStripProps> = ({
  clips,
  selectedClipId,
  playhead,
  totalDuration,
  onSelectClip,
  onSeek,
  onSplit,
  onDuplicate,
  onDelete,
  onMove,
}) => {
  const slots = buildTimelineSlots(clips);
  const progressPct = totalDuration > 0 ? Math.min(100, (playhead / totalDuration) * 100) : 0;

  return (
    <section className="timeline-strip" aria-label="Multi-clip timeline">
      <div className="timeline-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Film size={14} color="#e5a93c" aria-hidden="true" />
          <span className="section-title" style={{ fontSize: '0.7rem' }}>
            Timeline ({clips.length} {clips.length === 1 ? 'Clip' : 'Clips'})
          </span>
        </div>

        <div className="transport-group">
          <button
            type="button"
            className="btn btn-sm"
            onClick={onSplit}
            title="Split clip at playhead"
          >
            <Scissors size={13} aria-hidden="true" />
            <span>Split</span>
          </button>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            onClick={() => onMove(selectedClipId, -1)}
            aria-label="Move selected clip left"
            title="Move Left"
          >
            <ArrowLeft size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            onClick={() => onMove(selectedClipId, 1)}
            aria-label="Move selected clip right"
            title="Move Right"
          >
            <ArrowRight size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            onClick={() => onDuplicate(selectedClipId)}
            aria-label="Duplicate selected clip"
            title="Duplicate Clip"
          >
            <Copy size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-icon btn-sm btn-danger"
            onClick={() => onDelete(selectedClipId)}
            disabled={clips.length <= 1}
            aria-label="Delete selected clip"
            title="Remove Clip"
          >
            <Trash2 size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="timeline-scrub-wrap">
        <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)', minWidth: 34 }}>
          {formatDurationShort(playhead)}
        </span>
        <input
          type="range"
          min={0}
          max={Math.max(0.1, totalDuration)}
          step={0.02}
          value={playhead}
          aria-label="Timeline playhead scrubber"
          style={{ '--progress': `${progressPct}%` } as React.CSSProperties}
          onChange={(e) => onSeek(Number(e.target.value))}
        />
        <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)', minWidth: 34, textAlign: 'right' }}>
          {formatDurationShort(totalDuration)}
        </span>
      </div>

      <div className="timeline-tracks" role="region" aria-label="Clip sequence" tabIndex={0}>
        {slots.map((slot) => {
          const isSelected = slot.clip.id === selectedClipId;
          const isPlayheadInside = playhead >= slot.start && playhead <= slot.end;
          return (
            <button
              key={slot.clip.id}
              type="button"
              className={`clip-pill ${isSelected ? 'selected' : ''}`}
              onClick={() => {
                onSelectClip(slot.clip.id);
                onSeek(slot.start + 0.01);
              }}
              style={{
                flexGrow: Math.max(1, Math.round(slot.duration)),
                boxShadow: isPlayheadInside ? 'inset 0 -2px 0 #e5a93c' : undefined,
              }}
            >
              <div className="clip-pill-top">
                <span className="clip-swatch" style={{ background: slot.clip.accentColor }} aria-hidden="true" />
                <span className="clip-name">{slot.clip.name}</span>
              </div>
              <div className="clip-meta mono">
                <span>{formatDurationShort(slot.duration)}</span>
                {slot.clip.speed !== 1 && <span>· {slot.clip.speed}×</span>}
                {slot.clip.reversed && <span>· REV</span>}
                {slot.index > 0 && slot.clip.transitionIn !== 'cut' && (
                  <span style={{ color: '#e5a93c' }}>· {slot.clip.transitionIn}</span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
