import React from 'react';
import {
  FlipHorizontal2,
  FlipVertical2,
  RotateCw,
  Sparkles,
} from 'lucide-react';
import { formatDurationShort } from '../engine/colorMath';
import type {
  AudioMixState,
  ColorGradeState,
  CropAspect,
  EditSubTab,
  TitleFont,
  TitleOverlayState,
  TitlePosition,
  TitleStyle,
  TransitionType,
  VideoClip,
} from '../types/studio';
import { SliderControl } from './SliderControl';
import { ToneCurveEditor } from './ToneCurveEditor';

interface EditPanelProps {
  subTab: EditSubTab;
  onSubTabChange: (t: EditSubTab) => void;
  selectedClip: VideoClip | null;
  totalDuration: number;
  color: ColorGradeState;
  audio: AudioMixState;
  titles: TitleOverlayState;
  onUpdateClip: (clipId: string, patch: Partial<VideoClip>) => void;
  onSetTransition: (clipId: string, type: TransitionType, duration?: number) => void;
  onPatchColor: (patch: Partial<ColorGradeState>) => void;
  onPatchAudio: (patch: Partial<AudioMixState>) => void;
  onPatchTitles: (patch: Partial<TitleOverlayState>) => void;
  onAutoColor: () => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 1.5, 2, 4];
const TRANSITIONS: Array<{ id: TransitionType; label: string }> = [
  { id: 'cut', label: 'Cut' },
  { id: 'dissolve', label: 'Dissolve' },
  { id: 'dip-black', label: 'Dip Black' },
  { id: 'dip-white', label: 'Dip White' },
  { id: 'wipe', label: 'Wipe' },
];
const ASPECTS: CropAspect[] = ['original', '16:9', '9:16', '1:1', '4:5', '2.39:1'];
const TITLE_STYLES: Array<{ id: TitleStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'lower-third', label: 'Lower Third' },
  { id: 'subtitle', label: 'Subtitle' },
  { id: 'vhs-stamp', label: 'VHS Stamp' },
  { id: 'timecode', label: 'Timecode' },
];

export const EditPanel: React.FC<EditPanelProps> = ({
  subTab,
  onSubTabChange,
  selectedClip,
  totalDuration,
  color,
  audio,
  titles,
  onUpdateClip,
  onSetTransition,
  onPatchColor,
  onPatchAudio,
  onPatchTitles,
  onAutoColor,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="segmented" role="tablist" aria-label="Edit tools">
        {(['timeline', 'color', 'audio', 'titles'] as EditSubTab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={subTab === tab}
            className={`seg-btn ${subTab === tab ? 'active' : ''}`}
            onClick={() => onSubTabChange(tab)}
          >
            {tab === 'timeline' ? 'Clip' : tab === 'color' ? 'Color' : tab === 'audio' ? 'Audio' : 'Titles'}
          </button>
        ))}
      </div>

      {subTab === 'timeline' && selectedClip && (
        <>
          <div className="panel-section">
            <div className="section-header">
              <h2 className="section-title">Trim & Speed — {selectedClip.name}</h2>
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-amber)' }}>
                {formatDurationShort((selectedClip.trimEnd - selectedClip.trimStart) / selectedClip.speed)}
              </span>
            </div>
            <SliderControl
              id="clip-trim-in"
              label="Trim In"
              value={selectedClip.trimStart}
              min={0}
              max={Math.max(0.25, selectedClip.sourceDuration - 0.25)}
              step={0.05}
              unit="s"
              defaultValue={0}
              onChange={(val) => onUpdateClip(selectedClip.id, { trimStart: val })}
            />
            <SliderControl
              id="clip-trim-out"
              label="Trim Out"
              value={selectedClip.trimEnd}
              min={0.25}
              max={Math.max(0.5, selectedClip.sourceDuration)}
              step={0.05}
              unit="s"
              defaultValue={selectedClip.sourceDuration}
              onChange={(val) => onUpdateClip(selectedClip.id, { trimEnd: val })}
            />
            <div className="field">
              <span className="field-label">Playback Speed</span>
              <div className="chip-row">
                {SPEED_OPTIONS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    className={`chip ${selectedClip.speed === spd ? 'active' : ''}`}
                    onClick={() => onUpdateClip(selectedClip.id, { speed: spd })}
                  >
                    {spd}×
                  </button>
                ))}
              </div>
            </div>
            <div className="chip-row">
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={selectedClip.reversed}
                  onChange={(e) => onUpdateClip(selectedClip.id, { reversed: e.target.checked })}
                />
                <span>Reverse Playback</span>
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={selectedClip.muted}
                  onChange={(e) => onUpdateClip(selectedClip.id, { muted: e.target.checked })}
                />
                <span>Mute Clip Audio</span>
              </label>
            </div>
          </div>

          <div className="panel-section">
            <h2 className="section-title">Transition In</h2>
            <p className="section-note">Applies smoothly when entering this clip from the previous clip.</p>
            <div className="chip-row">
              {TRANSITIONS.map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  className={`chip ${selectedClip.transitionIn === tr.id ? 'active' : ''}`}
                  onClick={() => onSetTransition(selectedClip.id, tr.id)}
                >
                  {tr.label}
                </button>
              ))}
            </div>
            {selectedClip.transitionIn !== 'cut' && (
              <SliderControl
                id="clip-trans-dur"
                label="Transition Duration"
                value={selectedClip.transitionDuration}
                min={0.2}
                max={2.0}
                step={0.05}
                unit="s"
                defaultValue={0.6}
                onChange={(v) => onSetTransition(selectedClip.id, selectedClip.transitionIn, v)}
              />
            )}
          </div>

          <div className="panel-section">
            <div className="section-header">
              <h2 className="section-title">Frame & Geometry</h2>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  onClick={() => onPatchColor({ rotation: (color.rotation + 90) % 360 })}
                  aria-label="Rotate 90 degrees"
                  title="Rotate 90°"
                >
                  <RotateCw size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`btn btn-icon btn-sm ${color.flipH ? 'btn-active' : ''}`}
                  onClick={() => onPatchColor({ flipH: !color.flipH })}
                  aria-label="Flip horizontally"
                  title="Flip Horizontal"
                >
                  <FlipHorizontal2 size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`btn btn-icon btn-sm ${color.flipV ? 'btn-active' : ''}`}
                  onClick={() => onPatchColor({ flipV: !color.flipV })}
                  aria-label="Flip vertically"
                  title="Flip Vertical"
                >
                  <FlipVertical2 size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="chip-row">
              {ASPECTS.map((asp) => (
                <button
                  key={asp}
                  type="button"
                  className={`chip ${color.cropAspect === asp ? 'active' : ''}`}
                  onClick={() => onPatchColor({ cropAspect: asp })}
                >
                  {asp === 'original' ? 'Original' : asp}
                </button>
              ))}
            </div>
            <SliderControl id="crop-zoom" label="Zoom" value={color.zoom} min={1} max={3} step={0.02} unit="×" defaultValue={1} onChange={(v) => onPatchColor({ zoom: v })} />
            <SliderControl id="crop-straighten" label="Straighten" value={color.straighten} min={-15} max={15} step={0.5} unit="°" defaultValue={0} onChange={(v) => onPatchColor({ straighten: v })} />
            <div className="grid-2">
              <SliderControl id="crop-panx" label="Pan X" value={color.panX} min={-100} max={100} defaultValue={0} onChange={(v) => onPatchColor({ panX: v })} />
              <SliderControl id="crop-pany" label="Pan Y" value={color.panY} min={-100} max={100} defaultValue={0} onChange={(v) => onPatchColor({ panY: v })} />
            </div>
          </div>
        </>
      )}

      {subTab === 'color' && (
        <>
          <div className="panel-section">
            <div className="section-header">
              <h2 className="section-title">Primary Color Grade</h2>
              <button type="button" className="btn btn-sm btn-primary" onClick={onAutoColor}>
                <Sparkles size={13} aria-hidden="true" />
                <span>Auto Color</span>
              </button>
            </div>
            <SliderControl id="c-exp" label="Exposure" value={color.exposure} min={-2} max={2} step={0.05} unit=" EV" defaultValue={0} onChange={(v) => onPatchColor({ exposure: v })} formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} EV`} />
            <SliderControl id="c-con" label="Contrast" value={color.contrast} min={-100} max={100} defaultValue={0} onChange={(v) => onPatchColor({ contrast: v })} />
            <SliderControl id="c-hi" label="Highlights" value={color.highlights} min={-100} max={100} defaultValue={0} onChange={(v) => onPatchColor({ highlights: v })} />
            <SliderControl id="c-sh" label="Shadows" value={color.shadows} min={-100} max={100} defaultValue={0} onChange={(v) => onPatchColor({ shadows: v })} />
            <SliderControl id="c-wh" label="Whites" value={color.whites} min={-100} max={100} defaultValue={0} onChange={(v) => onPatchColor({ whites: v })} />
            <SliderControl id="c-bl" label="Blacks" value={color.blacks} min={-100} max={100} defaultValue={0} onChange={(v) => onPatchColor({ blacks: v })} />
          </div>

          <div className="panel-section">
            <h2 className="section-title">Color & Detail</h2>
            <SliderControl id="c-vib" label="Vibrance (Skin-Safe)" value={color.vibrance} min={-100} max={100} defaultValue={0} onChange={(v) => onPatchColor({ vibrance: v })} />
            <SliderControl id="c-sat" label="Saturation" value={color.saturation} min={-100} max={100} defaultValue={0} onChange={(v) => onPatchColor({ saturation: v })} />
            <SliderControl id="c-cla" label="Clarity" value={color.clarity} min={-100} max={100} defaultValue={0} onChange={(v) => onPatchColor({ clarity: v })} />
            <SliderControl id="c-shp" label="Sharpen" value={color.sharpen} min={0} max={100} defaultValue={0} onChange={(v) => onPatchColor({ sharpen: v })} />
            <SliderControl id="c-vig" label="Vignette" value={color.vignette} min={0} max={100} defaultValue={0} onChange={(v) => onPatchColor({ vignette: v })} />
          </div>

          <div className="panel-section">
            <h2 className="section-title">Tone Curves</h2>
            <ToneCurveEditor curves={color.curves} onChange={(curves) => onPatchColor({ curves })} />
          </div>
        </>
      )}

      {subTab === 'audio' && (
        <div className="panel-section">
          <h2 className="section-title">Master Audio & 3-Band EQ</h2>
          <p className="section-note">Audio processing applies live to imported iPhone clips and mixes into video exports.</p>
          <SliderControl id="a-vol" label="Master Volume" value={audio.masterVolume} min={0} max={150} unit="%" defaultValue={100} onChange={(v) => onPatchAudio({ masterVolume: v })} />
          <label className="check-label">
            <input type="checkbox" checked={audio.voiceClarity} onChange={(e) => onPatchAudio({ voiceClarity: e.target.checked })} />
            <span>Voice Clarity (95 Hz High-Pass Filter)</span>
          </label>
          <SliderControl id="a-fadein" label="Fade In" value={audio.fadeIn} min={0} max={3} step={0.1} unit="s" defaultValue={0} onChange={(v) => onPatchAudio({ fadeIn: v })} />
          <SliderControl id="a-fadeout" label="Fade Out" value={audio.fadeOut} min={0} max={3} step={0.1} unit="s" defaultValue={0} onChange={(v) => onPatchAudio({ fadeOut: v })} />
          <SliderControl id="a-bass" label="Low Shelf (120 Hz)" value={audio.bassDb} min={-12} max={12} step={0.5} unit=" dB" defaultValue={0} onChange={(v) => onPatchAudio({ bassDb: v })} />
          <SliderControl id="a-mid" label="Presence (1.8 kHz)" value={audio.midDb} min={-12} max={12} step={0.5} unit=" dB" defaultValue={0} onChange={(v) => onPatchAudio({ midDb: v })} />
          <SliderControl id="a-treb" label="Air / Treble (8 kHz)" value={audio.trebleDb} min={-12} max={12} step={0.5} unit=" dB" defaultValue={0} onChange={(v) => onPatchAudio({ trebleDb: v })} />
        </div>
      )}

      {subTab === 'titles' && (
        <div className="panel-section">
          <h2 className="section-title">Titles & Timecode Overlay</h2>
          <div className="chip-row">
            {TITLE_STYLES.map((ts) => (
              <button
                key={ts.id}
                type="button"
                className={`chip ${titles.style === ts.id ? 'active' : ''}`}
                onClick={() => onPatchTitles({ style: ts.id })}
              >
                {ts.label}
              </button>
            ))}
          </div>
          <label className="check-label">
            <input
              type="checkbox"
              checked={titles.showTimecodeBurnIn}
              onChange={(e) => onPatchTitles({ showTimecodeBurnIn: e.target.checked })}
            />
            <span>Burn-In SMPTE Timecode</span>
          </label>
          {titles.style !== 'none' && titles.style !== 'timecode' && (
            <>
              <div className="field">
                <label htmlFor="title-text" className="field-label">Headline</label>
                <input id="title-text" className="input" value={titles.text} onChange={(e) => onPatchTitles({ text: e.target.value })} placeholder="Enter title text..." />
              </div>
              <div className="field">
                <label htmlFor="title-sub" className="field-label">Subtext / Subtitle</label>
                <input id="title-sub" className="input" value={titles.subtext} onChange={(e) => onPatchTitles({ subtext: e.target.value })} placeholder="Optional caption..." />
              </div>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="title-pos" className="field-label">Position</label>
                  <select id="title-pos" className="select" value={titles.position} onChange={(e) => onPatchTitles({ position: e.target.value as TitlePosition })}>
                    <option value="top">Top</option>
                    <option value="center">Center</option>
                    <option value="bottom">Bottom</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="title-font" className="field-label">Font</label>
                  <select id="title-font" className="select" value={titles.font} onChange={(e) => onPatchTitles({ font: e.target.value as TitleFont })}>
                    <option value="sans">Modern Sans</option>
                    <option value="mono">Cinema Mono</option>
                    <option value="serif">Editorial Serif</option>
                  </select>
                </div>
              </div>
              <div className="grid-2">
                <SliderControl id="t-scale" label="Scale" value={titles.scale} min={60} max={160} unit="%" defaultValue={100} onChange={(v) => onPatchTitles({ scale: v })} />
                <SliderControl id="t-op" label="Opacity" value={titles.opacity} min={10} max={100} unit="%" defaultValue={92} onChange={(v) => onPatchTitles({ opacity: v })} />
              </div>
              <div className="grid-2">
                <SliderControl id="t-start" label="Start Time" value={titles.startTime} min={0} max={Math.max(1, totalDuration)} step={0.1} unit="s" defaultValue={0} onChange={(v) => onPatchTitles({ startTime: v })} />
                <SliderControl id="t-end" label="End Time" value={titles.endTime} min={0.5} max={Math.max(1, totalDuration)} step={0.1} unit="s" defaultValue={Math.min(10, totalDuration)} onChange={(v) => onPatchTitles({ endTime: v })} />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
