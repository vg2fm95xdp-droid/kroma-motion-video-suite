import React from 'react';
import { Clapperboard } from 'lucide-react';
import type { ArtStudioState, ArtStyleMode, FrameBoilRate } from '../types/studio';
import { SliderControl } from './SliderControl';

interface ArtStudioPanelProps {
  art: ArtStudioState;
  onPatchArt: (patch: Partial<ArtStudioState>) => void;
  onOpenGifBridge: () => void;
}

const ART_STYLES: Array<{
  id: ArtStyleMode;
  label: string;
  gradient: string;
}> = [
  { id: 'none', label: 'Original', gradient: 'linear-gradient(135deg,#2b3340,#727e91,#d4a96c)' },
  { id: 'graphite-pencil', label: 'Graphite Pencil', gradient: 'linear-gradient(135deg,#232322,#9e9c96,#f5f2ea)' },
  { id: 'charcoal', label: 'Charcoal', gradient: 'linear-gradient(135deg,#0c0c0c,#474542,#dcd8d0)' },
  { id: 'color-pencil', label: 'Color Pencil', gradient: 'linear-gradient(135deg,#d97b4c,#e5c063,#5da8c4)' },
  { id: 'anime-cel', label: 'Anime Cel', gradient: 'linear-gradient(135deg,#1d2d50,#f08a5d,#ffd460)' },
  { id: 'manga-ink', label: 'Manga Tone', gradient: 'linear-gradient(135deg,#111,#a8a49c,#f7f3e8)' },
  { id: 'comic-pop', label: 'Comic Pop', gradient: 'linear-gradient(135deg,#e5534b,#f4c430,#3da5d9)' },
  { id: 'watercolor', label: 'Watercolor', gradient: 'linear-gradient(135deg,#6699b3,#d4a5a5,#f3e1c7)' },
  { id: 'blueprint', label: 'Blueprint', gradient: 'linear-gradient(135deg,#0d3266,#2268a8,#d8ecff)' },
];

const BOIL_RATES: Array<{ id: FrameBoilRate; label: string }> = [
  { id: 'off', label: 'Off (Smooth)' },
  { id: '12fps', label: '12 fps Boil' },
  { id: '8fps', label: '8 fps Hand-Drawn' },
];

export const ArtStudioPanel: React.FC<ArtStudioPanelProps> = ({
  art,
  onPatchArt,
  onOpenGifBridge,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="panel-section">
        <div className="section-header">
          <h2 className="section-title">Pencil Sketch & Anime Video Studio</h2>
        </div>
        <p className="section-note">
          Transform every frame of your video into hand-drawn graphite pencil, charcoal, cel-shaded anime, manga halftone, comic pop, watercolor, or blueprint art.
        </p>

        <div className="art-grid">
          {ART_STYLES.map((style) => (
            <button
              key={style.id}
              type="button"
              className={`art-card ${art.mode === style.id ? 'active' : ''}`}
              onClick={() => onPatchArt({ mode: style.id })}
            >
              <div className="art-swatch-bar" style={{ background: style.gradient }} aria-hidden="true" />
              <span className="art-card-title">{style.label}</span>
            </button>
          ))}
        </div>
      </div>

      {art.mode !== 'none' && (
        <div className="panel-section">
          <h2 className="section-title">Brush & Animation Controls</h2>
          <SliderControl id="art-str" label="Effect Blend" value={art.strength} min={0} max={100} unit="%" defaultValue={100} onChange={(v) => onPatchArt({ strength: v })} />
          <SliderControl id="art-ink" label="Ink / Line Weight" value={art.inkWeight} min={0} max={100} unit="%" defaultValue={55} onChange={(v) => onPatchArt({ inkWeight: v })} />
          <SliderControl id="art-det" label="Hatching & Detail" value={art.detail} min={0} max={100} unit="%" defaultValue={60} onChange={(v) => onPatchArt({ detail: v })} />
          <SliderControl id="art-paper" label="Paper Tooth Texture" value={art.paperTooth} min={0} max={100} unit="%" defaultValue={40} onChange={(v) => onPatchArt({ paperTooth: v })} />
          {(art.mode === 'anime-cel' || art.mode === 'comic-pop') && (
            <SliderControl id="art-cel" label="Cel Color Levels" value={art.celLevels} min={2} max={8} step={1} defaultValue={4} onChange={(v) => onPatchArt({ celLevels: v })} />
          )}

          <div className="field">
            <span className="field-label">Hand-Drawn Frame Boil</span>
            <div className="chip-row">
              {BOIL_RATES.map((br) => (
                <button
                  key={br.id}
                  type="button"
                  className={`chip ${art.frameBoil === br.id ? 'active' : ''}`}
                  onClick={() => onPatchArt({ frameBoil: br.id })}
                >
                  {br.label}
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="btn btn-primary" onClick={onOpenGifBridge}>
            <Clapperboard size={15} aria-hidden="true" />
            <span>Create Animated {art.mode === 'anime-cel' ? 'Anime' : 'Sketch'} GIF</span>
          </button>
        </div>
      )}
    </div>
  );
};
