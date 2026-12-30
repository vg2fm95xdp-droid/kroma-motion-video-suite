import type { CurvePoint } from '../types/studio';

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

/**
 * Convert a color temperature in Kelvin (2000K-10000K) and green/magenta tint (-100..100)
 * into normalized multiplicative RGB gains anchored around D56 (5600K) neutral daylight.
 */
export function kelvinToRgbGains(kelvin: number, tint = 0): [number, number, number] {
  const k = clamp(kelvin, 2000, 10000);
  // Shift warm when slider > 5600K (intuitive editing convention: right = warmer, left = cooler)
  const tempNorm = (k - 5600) / 4400; // -0.82 .. +1.0
  const tintNorm = clamp(tint, -100, 100) / 100;

  let r = 1 + tempNorm * 0.34 + tintNorm * 0.09;
  let g = 1 + tempNorm * 0.04 - tintNorm * 0.16;
  let b = 1 - tempNorm * 0.36 + tintNorm * 0.09;

  // Keep midtone luminance balanced
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const inv = luma > 0.01 ? 1 / luma : 1;
  r *= inv;
  g *= inv;
  b *= inv;

  return [clamp(r, 0.55, 1.55), clamp(g, 0.65, 1.45), clamp(b, 0.55, 1.6)];
}

/**
 * Compute Kelvin & Tint deltas that neutralize a sampled RGB gray/white reference pixel.
 */
export function sampleWhiteBalanceFromRgb(
  r: number,
  g: number,
  b: number,
): { kelvin: number; tint: number } {
  const sr = Math.max(8, r);
  const sg = Math.max(8, g);
  const sb = Math.max(8, b);

  // If sampled pixel looks too blue (cool), warm up Kelvin; if too orange, cool down
  const rbRatio = Math.log2(sb / sr); // positive when cool -> add warmth
  const gmRatio = Math.log2(sg / ((sr + sb) * 0.5)); // positive when green -> add magenta (+tint)

  const kelvin = Math.round(clamp(5600 + rbRatio * 2400, 2000, 10000) / 50) * 50;
  const tint = Math.round(clamp(gmRatio * 95, -100, 100));
  return { kelvin, tint };
}

/**
 * Build a 256-entry monotone cubic Hermite spline LUT from ordered control points in [0,1].
 */
export function buildCurveLut(rawPoints: CurvePoint[]): Uint8Array {
  const lut = new Uint8Array(256);
  const pts = [...rawPoints]
    .map((p) => ({ x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) }))
    .sort((a, b) => a.x - b.x);

  if (pts.length === 0) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }

  // Deduplicate identical x coordinates
  const unique: CurvePoint[] = [];
  for (const p of pts) {
    if (unique.length === 0 || p.x - unique[unique.length - 1].x > 1e-4) {
      unique.push(p);
    } else {
      unique[unique.length - 1] = p;
    }
  }

  const n = unique.length;
  if (n === 1) {
    const val = Math.round(unique[0].y * 255);
    lut.fill(val);
    return lut;
  }

  const xs = unique.map((p) => p.x);
  const ys = unique.map((p) => p.y);
  const dx: number[] = new Array(n - 1);
  const dy: number[] = new Array(n - 1);
  const m: number[] = new Array(n - 1);

  for (let i = 0; i < n - 1; i++) {
    dx[i] = xs[i + 1] - xs[i];
    dy[i] = ys[i + 1] - ys[i];
    m[i] = dy[i] / dx[i];
  }

  const t: number[] = new Array(n);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      t[i] = 0;
    } else {
      t[i] = (m[i - 1] + m[i]) * 0.5;
    }
  }

  // Fritsch-Carlson monotonicity clamp
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      t[i] = 0;
      t[i + 1] = 0;
    } else {
      const a = t[i] / m[i];
      const b = t[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) {
        const scale = 3 / Math.sqrt(s);
        t[i] = scale * a * m[i];
        t[i + 1] = scale * b * m[i];
      }
    }
  }

  let seg = 0;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    if (x <= xs[0]) {
      lut[i] = Math.round(clamp(ys[0], 0, 1) * 255);
      continue;
    }
    if (x >= xs[n - 1]) {
      lut[i] = Math.round(clamp(ys[n - 1], 0, 1) * 255);
      continue;
    }
    while (seg < n - 2 && x > xs[seg + 1]) {
      seg++;
    }
    const h = dx[seg];
    const u = (x - xs[seg]) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const y = h00 * ys[seg] + h10 * h * t[seg] + h01 * ys[seg + 1] + h11 * h * t[seg + 1];
    lut[i] = Math.round(clamp(y, 0, 1) * 255);
  }

  return lut;
}

/**
 * Convert HSL hue (0-360) and saturation (0-1) into RGB unit vector offset centered around 0.
 */
export function hslToRgb(h: number, s: number, l = 0.5): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * clamp(s, 0, 1);
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c; g = x; b = 0;
  } else if (hue < 120) {
    r = x; g = c; b = 0;
  } else if (hue < 180) {
    r = 0; g = c; b = x;
  } else if (hue < 240) {
    r = 0; g = x; b = c;
  } else if (hue < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

/**
 * Percentile luminance & gray-world calibration for one-tap Auto-Color grading.
 */
export function computeAutoColorGrade(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  vibrance: number;
  kelvin: number;
  tint: number;
} {
  const hist = new Uint32Array(256);
  const stride = Math.max(1, Math.floor((width * height) / 12000));
  let count = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumL = 0;

  for (let i = 0; i < data.length; i += 4 * stride) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const l = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    hist[clamp(l, 0, 255)]++;
    sumR += r;
    sumG += g;
    sumB += b;
    sumL += l;
    count++;
  }

  if (count === 0) {
    return {
      exposure: 0,
      contrast: 0,
      highlights: 0,
      shadows: 0,
      whites: 0,
      blacks: 0,
      vibrance: 0,
      kelvin: 5600,
      tint: 0,
    };
  }

  const percentile = (p: number): number => {
    const target = count * p;
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= target) return i;
    }
    return 255;
  };

  const p2 = percentile(0.02);
  const p98 = percentile(0.98);
  const meanL = sumL / count;
  const avgR = sumR / count;
  const avgG = sumG / count;
  const avgB = sumB / count;

  const exposure = clamp((124 - meanL) / 155, -0.75, 0.75);
  const span = Math.max(40, p98 - p2);
  const contrast = clamp((185 - span) * 0.28, -10, 32);
  const blacks = clamp((14 - p2) * -0.9, -28, 12);
  const whites = clamp((242 - p98) * 0.65, -20, 28);
  const shadows = meanL < 95 ? 18 : 6;
  const highlights = p98 > 235 ? -18 : -4;
  const vibrance = 14;

  // Mild gray-world balance correction (damped to avoid stripping intentional mood)
  const wbRaw = sampleWhiteBalanceFromRgb(avgR, avgG, avgB);
  const kelvin = Math.round((5600 + (wbRaw.kelvin - 5600) * 0.32) / 50) * 50;
  const tint = Math.round(wbRaw.tint * 0.25);

  return {
    exposure: Number(exposure.toFixed(2)),
    contrast: Math.round(contrast),
    highlights: Math.round(highlights),
    shadows: Math.round(shadows),
    whites: Math.round(whites),
    blacks: Math.round(blacks),
    vibrance,
    kelvin: clamp(kelvin, 3200, 8200),
    tint: clamp(tint, -25, 25),
  };
}

export function formatTimecode(seconds: number, fps = 24): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe - Math.floor(safe)) * fps) % fps;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

export function formatDurationShort(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins > 0) {
    return `${mins}:${secs.toFixed(1).padStart(4, '0')}`;
  }
  return `${secs.toFixed(1)}s`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
