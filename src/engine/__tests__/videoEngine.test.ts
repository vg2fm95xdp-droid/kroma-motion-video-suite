import { describe, expect, it } from 'vitest';
import { DEFAULT_RECIPE, DEMO_CLIPS } from '../../data/presets';
import {
  buildCurveLut,
  computeAutoColorGrade,
  formatTimecode,
  kelvinToRgbGains,
  sampleWhiteBalanceFromRgb,
} from '../colorMath';
import {
  buildGmailComposeUrl,
  buildMailtoUrl,
  formatTechnicalEmailFooter,
  getEmailSizeAdvice,
} from '../emailShare';
import { buildGifFrameTimestamps, encodeRgbaFramesToGif } from '../gifEngine';
import {
  clampTrim,
  getClipEffectiveDuration,
  getTimelineTotalDuration,
  resolveTimelinePosition,
  splitClipAtTime,
} from '../timelineMath';
import {
  applyArtStylePipeline,
  applyPixelColorPipeline,
  computeVideoScopes,
} from '../videoPipeline';
import type { ArtStyleMode, VideoRecipe } from '../../types/studio';

function makeSyntheticImageData(width: number, height: number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const checker = ((x >> 2) + (y >> 2)) % 2 === 0;
      data[i] = checker ? Math.min(255, Math.round((x / width) * 235) + 15) : 35;
      data[i + 1] = Math.round((y / height) * 210) + 20;
      data[i + 2] = checker ? 185 : Math.min(255, 40 + (x * 2));
      data[i + 3] = 255;
    }
  }
  return { data, width, height, colorSpace: 'srgb' } as ImageData;
}

function cloneRecipe(): VideoRecipe {
  return JSON.parse(JSON.stringify(DEFAULT_RECIPE)) as VideoRecipe;
}

describe('colorMath', () => {
  it('computes warmer red gain for higher Kelvin and cooler blue for lower Kelvin', () => {
    const neutral = kelvinToRgbGains(5600, 0);
    const warm = kelvinToRgbGains(8000, 0);
    const cool = kelvinToRgbGains(3200, 0);
    expect(warm[0]).toBeGreaterThan(neutral[0]);
    expect(warm[2]).toBeLessThan(neutral[2]);
    expect(cool[2]).toBeGreaterThan(neutral[2]);
    expect(cool[0]).toBeLessThan(neutral[0]);
  });

  it('builds a monotonic bounded 256-entry spline LUT', () => {
    const lut = buildCurveLut([
      { x: 0, y: 0.05 },
      { x: 0.25, y: 0.2 },
      { x: 0.5, y: 0.55 },
      { x: 0.75, y: 0.85 },
      { x: 1, y: 0.98 },
    ]);
    expect(lut.length).toBe(256);
    expect(lut[0]).toBeGreaterThanOrEqual(0);
    expect(lut[255]).toBeLessThanOrEqual(255);
    for (let i = 1; i < 256; i++) {
      expect(lut[i]).toBeGreaterThanOrEqual(lut[i - 1]);
    }
  });

  it('calibrates white balance from sampled RGB pixels', () => {
    const tooBlue = sampleWhiteBalanceFromRgb(120, 140, 210);
    const tooOrange = sampleWhiteBalanceFromRgb(220, 150, 90);
    expect(tooBlue.kelvin).toBeGreaterThan(5600);
    expect(tooOrange.kelvin).toBeLessThan(5600);
  });

  it('computes auto-color adjustments for dark footage', () => {
    const img = makeSyntheticImageData(40, 30);
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = 32;
      img.data[i + 1] = 28;
      img.data[i + 2] = 40;
    }
    const auto = computeAutoColorGrade(img.data, img.width, img.height);
    expect(auto.exposure).toBeGreaterThan(0);
    expect(auto.shadows).toBeGreaterThan(0);
  });

  it('formats SMPTE timecodes accurately', () => {
    expect(formatTimecode(0, 24)).toBe('00:00:00:00');
    expect(formatTimecode(65.5, 24)).toBe('00:01:05:12');
    expect(formatTimecode(3661, 24)).toBe('01:01:01:00');
  });
});

describe('timelineMath', () => {
  it('computes effective duration and total timeline length', () => {
    const fast = { ...DEMO_CLIPS[0], trimStart: 1, trimEnd: 5, speed: 2 };
    expect(getClipEffectiveDuration(fast)).toBeCloseTo(2, 4);
    expect(getTimelineTotalDuration(DEMO_CLIPS)).toBeCloseTo(17.5, 4);
  });

  it('clamps invalid trims cleanly', () => {
    const clamped = clampTrim(DEMO_CLIPS[0], 5.95, 6.0);
    expect(clamped.trimEnd - clamped.trimStart).toBeGreaterThanOrEqual(0.25);
    expect(clamped.trimEnd).toBeLessThanOrEqual(DEMO_CLIPS[0].sourceDuration);
  });

  it('resolves reversed local time and dissolve transitions accurately', () => {
    const c1 = { ...DEMO_CLIPS[0], trimStart: 0, trimEnd: 4, speed: 1, reversed: true };
    const c2 = { ...DEMO_CLIPS[1], trimStart: 0, trimEnd: 4, transitionIn: 'dissolve' as const, transitionDuration: 1 };
    const startPos = resolveTimelinePosition([c1, c2], 0.5);
    expect(startPos?.activeLocalTime).toBeCloseTo(3.5, 2);
    expect(startPos?.transition).toBeNull();

    const transPos = resolveTimelinePosition([c1, c2], 4.5);
    expect(transPos?.activeClip.id).toBe(c2.id);
    expect(transPos?.transition?.type).toBe('dissolve');
    expect(transPos?.transition?.weight).toBeGreaterThan(0.1);
    expect(transPos?.transition?.weight).toBeLessThan(0.9);
  });

  it('splits a clip preserving total timeline duration', () => {
    const beforeTotal = getTimelineTotalDuration(DEMO_CLIPS);
    const res = splitClipAtTime(DEMO_CLIPS, DEMO_CLIPS[0].id, 2.5, () => 'split-part-2');
    expect(res).not.toBeNull();
    expect(res!.clips.length).toBe(DEMO_CLIPS.length + 1);
    expect(res!.newClipId).toBe('split-part-2');
    expect(getTimelineTotalDuration(res!.clips)).toBeCloseTo(beforeTotal, 3);
  });
});

describe('videoPipeline', () => {
  it('applies filter LUT and Light Room grading measurably', () => {
    const img = makeSyntheticImageData(48, 32);
    const before = new Uint8ClampedArray(img.data);
    const recipe = cloneRecipe();
    recipe.filter.activeFilterId = 'cinema-teal-orange';
    recipe.filter.intensity = 90;
    recipe.light.kelvin = 7200;
    recipe.color.exposure = 0.4;

    applyPixelColorPipeline(img, recipe, 1.2);
    let diff = 0;
    for (let i = 0; i < img.data.length; i += 4) {
      diff += Math.abs(img.data[i] - before[i]) + Math.abs(img.data[i + 1] - before[i + 1]);
    }
    expect(diff).toBeGreaterThan(5000);
  });

  it('transforms frames across all 8 Art Studio drawing and anime modes', () => {
    const modes: ArtStyleMode[] = [
      'graphite-pencil',
      'charcoal',
      'color-pencil',
      'anime-cel',
      'manga-ink',
      'comic-pop',
      'watercolor',
      'blueprint',
    ];

    for (const mode of modes) {
      const img = makeSyntheticImageData(40, 28);
      const before = new Uint8ClampedArray(img.data);
      applyArtStylePipeline(
        img,
        {
          mode,
          strength: 100,
          inkWeight: 60,
          detail: 60,
          celLevels: 4,
          paperTooth: 40,
          frameBoil: '12fps',
        },
        1.5,
      );
      let diff = 0;
      for (let i = 0; i < img.data.length; i += 4) {
        diff += Math.abs(img.data[i] - before[i]);
      }
      expect(diff, `Art mode "${mode}" should transform image pixels`).toBeGreaterThan(500);
    }
  });

  it('computes RGB scopes and detects clipping percentages', () => {
    const img = makeSyntheticImageData(32, 24);
    for (let i = 0; i < 40 * 4; i += 4) {
      img.data[i] = 0; img.data[i + 1] = 0; img.data[i + 2] = 0;
    }
    for (let i = 40 * 4; i < 80 * 4; i += 4) {
      img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255;
    }
    const scopes = computeVideoScopes(img);
    expect(scopes.r.length).toBe(64);
    expect(scopes.waveform.length).toBe(64);
    expect(scopes.shadowClipPct).toBeGreaterThan(0);
    expect(scopes.highlightClipPct).toBeGreaterThan(0);
  });
});

describe('gifEngine', () => {
  it('builds forward, reverse, and boomerang frame timestamps', () => {
    const fwd = buildGifFrameTimestamps(0, 1.0, 10, 1, 'forward');
    const rev = buildGifFrameTimestamps(0, 1.0, 10, 1, 'reverse');
    const boom = buildGifFrameTimestamps(0, 1.0, 10, 1, 'boomerang');
    expect(fwd[0]).toBe(0);
    expect(rev[0]).toBeGreaterThan(rev[rev.length - 1]);
    expect(boom.length).toBe(fwd.length * 2 - 2);
    expect(boom[0]).toBe(fwd[0]);
    expect(boom[fwd.length - 1]).toBe(fwd[fwd.length - 1]);
    expect(boom[boom.length - 1]).toBe(fwd[1]);
  });

  it('encodes synthetic RGBA frames into a valid GIF89a binary', () => {
    const frameA = makeSyntheticImageData(16, 12).data;
    const frameB = makeSyntheticImageData(16, 12).data;
    for (let i = 0; i < frameB.length; i += 4) {
      frameB[i] = 255 - frameB[i];
    }
    const gif = encodeRgbaFramesToGif([frameA, frameB], 16, 12, 100, 64, true);
    expect(gif.length).toBeGreaterThan(40);
    const header = String.fromCharCode(...gif.slice(0, 6));
    expect(header).toBe('GIF89a');
  });
});

describe('emailShare', () => {
  it('builds valid mailto and Gmail compose URLs with technical footer', () => {
    const draft = {
      to: 'client@studio.com',
      cc: 'producer@studio.com',
      subject: 'Final Cut',
      body: 'Ready for review.',
      includeSpecsFooter: true,
    };
    const footer = formatTechnicalEmailFooter(DEMO_CLIPS, DEFAULT_RECIPE);
    const mailto = buildMailtoUrl(draft, footer);
    const gmail = buildGmailComposeUrl(draft, footer);
    expect(mailto.startsWith('mailto:client%40studio.com?')).toBe(true);
    expect(mailto).toContain('Kroma%20Motion%20Edit%20Specs');
    expect(gmail).toContain('https://mail.google.com/mail/');
    expect(gmail).toContain('to=client%40studio.com');
  });

  it('advises on 20 MB email attachment guardrails', () => {
    expect(getEmailSizeAdvice(4 * 1024 * 1024).status).toBe('ok');
    expect(getEmailSizeAdvice(15 * 1024 * 1024).status).toBe('warning');
    expect(getEmailSizeAdvice(24 * 1024 * 1024).status).toBe('oversize');
  });
});
