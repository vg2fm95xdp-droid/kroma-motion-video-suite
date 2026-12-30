import React, { useMemo, useState } from 'react';
import { BookmarkPlus, Star, Trash2 } from 'lucide-react';
import { FILTER_PRESETS } from '../data/presets';
import type {
  CustomPreset,
  FilterCategory,
  FilterState,
} from '../types/studio';
import { SliderControl } from './SliderControl';

interface FiltersPanelProps {
  filter: FilterState;
  favoriteIds: string[];
  customPresets: CustomPreset[];
  thumbnails: Record<string, string>;
  onPatchFilter: (patch: Partial<FilterState>) => void;
  onToggleFavorite: (id: string) => void;
  onSavePreset: (name: string) => void;
  onApplyPreset: (preset: CustomPreset) => void;
  onDeletePreset: (id: string) => void;
}

const CATEGORIES: FilterCategory[] = [
  'All',
  'Favorites',
  'Cinema',
  'Film Stock',
  'Editorial',
  'Retro',
  'B&W',
  'My LUTs',
];

export const FiltersPanel: React.FC<FiltersPanelProps> = ({
  filter,
  favoriteIds,
  customPresets,
  thumbnails,
  onPatchFilter,
  onToggleFavorite,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
}) => {
  const [category, setCategory] = useState<FilterCategory>('All');
  const [presetName, setPresetName] = useState('');

  const filtered = useMemo(() => {
    if (category === 'All') return FILTER_PRESETS;
    if (category === 'Favorites') return FILTER_PRESETS.filter((p) => favoriteIds.includes(p.id));
    if (category === 'My LUTs') return [];
    return FILTER_PRESETS.filter((p) => p.category === category);
  }, [category, favoriteIds]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="panel-section">
        <div className="section-header">
          <h2 className="section-title">Film & Cinema Filters ({FILTER_PRESETS.length})</h2>
          {filter.activeFilterId !== 'none' && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => onPatchFilter({ activeFilterId: 'none' })}
            >
              Clear
            </button>
          )}
        </div>
        <SliderControl
          id="filter-strength"
          label="LUT Intensity"
          value={filter.intensity}
          min={0}
          max={100}
          unit="%"
          defaultValue={85}
          onChange={(v) => onPatchFilter({ intensity: v })}
        />
        <div className="chip-row">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`chip ${category === cat ? 'active' : ''}`}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {category === 'My LUTs' ? (
        <div className="panel-section">
          <h2 className="section-title">Save Current Look as Custom LUT</h2>
          <form
            style={{ display: 'flex', gap: 6 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (presetName.trim()) {
                onSavePreset(presetName);
                setPresetName('');
              }
            }}
          >
            <input
              className="input"
              placeholder="e.g. Sunset 35mm Warm"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              aria-label="Custom LUT preset name"
            />
            <button type="submit" className="btn btn-primary" disabled={!presetName.trim()}>
              <BookmarkPlus size={15} aria-hidden="true" />
              <span>Save</span>
            </button>
          </form>

          {customPresets.length === 0 ? (
            <p className="section-note">No saved looks yet. Dial in your color, Light Room, or Art settings and save them here.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {customPresets.map((cp) => (
                <div
                  key={cp.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 6,
                    background: 'var(--bg-obsidian)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ flex: 1, justifyContent: 'flex-start' }}
                    onClick={() => onApplyPreset(cp)}
                  >
                    {cp.name}
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon btn-sm btn-danger"
                    onClick={() => onDeletePreset(cp.id)}
                    aria-label={`Delete preset ${cp.name}`}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="panel-section">
          <div className="filter-grid">
            {filtered.map((preset) => {
              const active = filter.activeFilterId === preset.id;
              const isFav = favoriteIds.includes(preset.id);
              const thumb = thumbnails[preset.id];
              return (
                <div key={preset.id} style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className={`filter-card ${active ? 'active' : ''}`}
                    style={{ width: '100%' }}
                    onClick={() => onPatchFilter({ activeFilterId: active ? 'none' : preset.id })}
                    title={preset.description}
                  >
                    {thumb ? (
                      <img src={thumb} alt={`${preset.name} preview`} className="filter-thumb" />
                    ) : (
                      <div
                        className="filter-thumb"
                        style={{
                          background: `linear-gradient(135deg, ${preset.swatches[0]} 0%, ${preset.swatches[1]} 52%, ${preset.swatches[2]} 100%)`,
                        }}
                      />
                    )}
                    <div className="filter-card-meta">
                      <span className="filter-card-name">{preset.name}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`filter-fav-btn ${isFav ? 'is-fav' : ''}`}
                    onClick={() => onToggleFavorite(preset.id)}
                    aria-label={isFav ? `Remove ${preset.name} from favorites` : `Favorite ${preset.name}`}
                    aria-pressed={isFav}
                  >
                    <Star size={12} fill={isFav ? 'currentColor' : 'none'} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
          {filtered.length === 0 && (
            <p className="section-note">No favorites yet. Tap the star icon on any filter to pin it here.</p>
          )}
        </div>
      )}
    </div>
  );
};
