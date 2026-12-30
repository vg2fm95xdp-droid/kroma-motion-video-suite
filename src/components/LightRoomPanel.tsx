import React, { useRef } from 'react';
import { Pipette } from 'lucide-react';
import { KELVIN_PRESETS } from '../data/presets';
import { clamp } from '../engine/colorMath';
import type {
  BlendModeOption,
  LightLeakMode,
  LightRoomState,
  RelightMode,
  TextureMode,
} from '../types/studio';
import { SliderControl } from './SliderControl';

interface LightRoomPanelProps {
  light: LightRoomState;
  eyedropperActive: boolean;
  onPatchLight: (patch: Partial<LightRoomState>) => void;
  onToggleEyedropper: () => void;
}

const RELIGHT_MODES: Array<{ id: RelightMode; label: string }> = [
  { id: 'none', label: 'Off' },
  { id: 'golden-rim', label: 'Golden Rim' },
  { id: 'studio-key', label: 'Studio Key' },
  { id: 'anamorphic-streak', label: 'Anamorphic' },
  { id: 'window-beam', label: 'Window Beam' },
  { id: 'duotone-neon', label: 'Neon Dual' },
  { id: 'spotlight', label: 'Spotlight' },
];

const LEAK_MODES: Array<{ id: LightLeakMode; label: string }> = [
  { id: 'none', label: 'Off' },
  { id: 'prism-amber', label: 'Prism Amber' },
  { id: 'edge-burn', label: 'Edge Burn' },
  { id: 'sunburst', label: 'Sunburst' },
  { id: 'anamorphic-blue', label: 'Blue Flare' },
  { id: 'crimson-leak', label: 'Crimson' },
];

const TEXTURE_MODES: Array<{ id: TextureMode; label: string }> = [
  { id: 'none', label: 'Off' },
  { id: 'vhs-scan', label: 'VHS Scan' },
  { id: 'cotton-paper', label: 'Cotton Paper' },
  { id: 'woven-canvas', label: 'Canvas' },
  { id: 'edge-frost', label: 'Edge Frost' },
  { id: 'cinema-bars-239', label: '2.39:1 Bars' },
  { id: 'cinema-bars-185', label: '1.85:1 Bars' },
];

export const LightRoomPanel: React.FC<LightRoomPanelProps> = ({
  light,
  eyedropperActive,
  onPatchLight,
  onToggleEyedropper,
}) => {
  const draggingRef = useRef(false);

  const updateXy = (ev: React.PointerEvent<HTMLDivElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const x = clamp((ev.clientX - rect.left) / rect.width, 0, 1);
    const y = clamp((ev.clientY - rect.top) / rect.height, 0, 1);
    onPatchLight({ relightX: Number(x.toFixed(3)), relightY: Number(y.toFixed(3)) });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="panel-section">
        <div className="section-header">
          <h2 className="section-title">Temperature & White Balance</h2>
          <button
            type="button"
            className={`btn btn-sm ${eyedropperActive ? 'btn-primary' : ''}`}
            onClick={onToggleEyedropper}
          >
            <Pipette size={13} aria-hidden="true" />
            <span>{eyedropperActive ? 'Tap Frame' : 'WB Picker'}</span>
          </button>
        </div>
        <SliderControl
          id="lr-kelvin"
          label="Color Temperature"
          value={light.kelvin}
          min={2000}
          max={10000}
          step={50}
          defaultValue={5600}
          onChange={(v) => onPatchLight({ kelvin: v })}
          formatValue={(v) => `${Math.round(v)}K`}
        />
        <SliderControl
          id="lr-tint"
          label="Green / Magenta Tint"
          value={light.tint}
          min={-100}
          max={100}
          defaultValue={0}
          onChange={(v) => onPatchLight({ tint: v })}
          formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v)}`}
        />
        <div className="chip-row">
          {KELVIN_PRESETS.map((kp) => (
            <button
              key={kp.label}
              type="button"
              className={`chip ${light.kelvin === kp.kelvin ? 'active' : ''}`}
              onClick={() => onPatchLight({ kelvin: kp.kelvin, tint: kp.tint })}
            >
              {kp.label}
            </button>
          ))}
        </div>
      </div>

      <div className="panel-section">
        <h2 className="section-title">Directional Studio Relight</h2>
        <div className="chip-row">
          {RELIGHT_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`chip ${light.relightMode === m.id ? 'active' : ''}`}
              onClick={() => onPatchLight({ relightMode: m.id })}
            >
              {m.label}
            </button>
          ))}
        </div>
        {light.relightMode !== 'none' && (
          <>
            <div
              className="xy-pad"
              role="application"
              aria-label="Drag to position virtual studio light"
              style={
                {
                  '--lx': `${Math.round(light.relightX * 100)}%`,
                  '--ly': `${Math.round(light.relightY * 100)}%`,
                } as React.CSSProperties
              }
              onPointerDown={(e) => {
                draggingRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                updateXy(e);
              }}
              onPointerMove={(e) => {
                if (draggingRef.current) updateXy(e);
              }}
              onPointerUp={() => { draggingRef.current = false; }}
              onPointerCancel={() => { draggingRef.current = false; }}
            >
              <div
                className="xy-pad-thumb"
                style={{
                  left: `${light.relightX * 100}%`,
                  top: `${light.relightY * 100}%`,
                }}
              />
            </div>
            <SliderControl id="lr-rel-int" label="Relight Intensity" value={light.relightIntensity} min={0} max={100} unit="%" defaultValue={48} onChange={(v) => onPatchLight({ relightIntensity: v })} />
            <div className="grid-2">
              <SliderControl id="lr-rel-warm" label="Warmth" value={light.relightWarmth} min={-100} max={100} defaultValue={28} onChange={(v) => onPatchLight({ relightWarmth: v })} />
              <SliderControl id="lr-rel-rad" label="Spread" value={light.relightRadius} min={20} max={120} unit="%" defaultValue={70} onChange={(v) => onPatchLight({ relightRadius: v })} />
            </div>
          </>
        )}
      </div>

      <div className="panel-section">
        <h2 className="section-title">3-Way Color Grading (Split Tone)</h2>
        <div className="grid-2">
          <SliderControl id="st-sh-h" label="Shadows Hue" value={light.splitShadowsHue} min={0} max={360} unit="°" defaultValue={210} onChange={(v) => onPatchLight({ splitShadowsHue: v })} />
          <SliderControl id="st-sh-s" label="Shadows Sat" value={light.splitShadowsSat} min={0} max={100} unit="%" defaultValue={0} onChange={(v) => onPatchLight({ splitShadowsSat: v })} />
          <SliderControl id="st-md-h" label="Midtones Hue" value={light.splitMidtonesHue} min={0} max={360} unit="°" defaultValue={38} onChange={(v) => onPatchLight({ splitMidtonesHue: v })} />
          <SliderControl id="st-md-s" label="Midtones Sat" value={light.splitMidtonesSat} min={0} max={100} unit="%" defaultValue={0} onChange={(v) => onPatchLight({ splitMidtonesSat: v })} />
          <SliderControl id="st-hi-h" label="Highlights Hue" value={light.splitHighlightsHue} min={0} max={360} unit="°" defaultValue={42} onChange={(v) => onPatchLight({ splitHighlightsHue: v })} />
          <SliderControl id="st-hi-s" label="Highlights Sat" value={light.splitHighlightsSat} min={0} max={100} unit="%" defaultValue={0} onChange={(v) => onPatchLight({ splitHighlightsSat: v })} />
        </div>
        <SliderControl id="st-bal" label="Zone Balance" value={light.splitBalance} min={-100} max={100} defaultValue={0} onChange={(v) => onPatchLight({ splitBalance: v })} />
      </div>

      <div className="panel-section">
        <h2 className="section-title">Animated Light Leaks & Optics</h2>
        <div className="chip-row">
          {LEAK_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`chip ${light.leakMode === m.id ? 'active' : ''}`}
              onClick={() => onPatchLight({ leakMode: m.id })}
            >
              {m.label}
            </button>
          ))}
        </div>
        {light.leakMode !== 'none' && (
          <SliderControl id="lr-leak-int" label="Leak Intensity" value={light.leakIntensity} min={0} max={100} unit="%" defaultValue={45} onChange={(v) => onPatchLight({ leakIntensity: v })} />
        )}
        <SliderControl id="lr-hal" label="Optical Halation Glow" value={light.halation} min={0} max={100} unit="%" defaultValue={0} onChange={(v) => onPatchLight({ halation: v })} />
        <SliderControl id="lr-ca" label="Chromatic Aberration" value={light.chromaticAberration} min={0} max={100} unit="%" defaultValue={0} onChange={(v) => onPatchLight({ chromaticAberration: v })} />
      </div>

      <div className="panel-section">
        <h2 className="section-title">Moving Film Grain & Textures</h2>
        <div className="grid-2">
          <SliderControl id="lr-grain" label="35mm Grain" value={light.grainAmount} min={0} max={100} unit="%" defaultValue={0} onChange={(v) => onPatchLight({ grainAmount: v })} />
          <SliderControl id="lr-gsize" label="Grain Size" value={light.grainSize} min={1} max={3} step={0.25} unit="×" defaultValue={1.5} onChange={(v) => onPatchLight({ grainSize: v })} />
        </div>
        <div className="chip-row">
          <label className="check-label">
            <input type="checkbox" checked={light.grainAnimated} onChange={(e) => onPatchLight({ grainAnimated: e.target.checked })} />
            <span>Animate Grain Per Frame</span>
          </label>
        </div>
        <SliderControl id="lr-dust" label="Dust & Micro-Scratches" value={light.dustScratches} min={0} max={100} unit="%" defaultValue={0} onChange={(v) => onPatchLight({ dustScratches: v })} />

        <div className="field">
          <span className="field-label">Texture Overlay & Aspect Matte</span>
          <div className="chip-row">
            {TEXTURE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`chip ${light.textureMode === m.id ? 'active' : ''}`}
                onClick={() => onPatchLight({ textureMode: m.id })}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        {light.textureMode !== 'none' && (
          <div className="grid-2">
            <SliderControl id="lr-tex-op" label="Opacity" value={light.textureOpacity} min={0} max={100} unit="%" defaultValue={50} onChange={(v) => onPatchLight({ textureOpacity: v })} />
            <div className="field">
              <label htmlFor="lr-tex-blend" className="field-label">Blend Mode</label>
              <select
                id="lr-tex-blend"
                className="select"
                value={light.textureBlend}
                onChange={(e) => onPatchLight({ textureBlend: e.target.value as BlendModeOption })}
              >
                <option value="overlay">Overlay</option>
                <option value="soft-light">Soft Light</option>
                <option value="screen">Screen</option>
                <option value="multiply">Multiply</option>
              </select>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
