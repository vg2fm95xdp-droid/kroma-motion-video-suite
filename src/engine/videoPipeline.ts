import { FILTER_PRESETS } from '../data/presets';
import type {
  ArtStudioState,
  ColorGradeState,
  CropAspect,
  FilterPreset,
  LightRoomState,
  ScopeData,
  TitleOverlayState,
  VideoRecipe,
} from '../types/studio';
import { buildCurveLut, clamp, formatTimecode, hslToRgb, kelvinToRgbGains } from './colorMath';

// Cached procedural grain tiles for smooth 60fps animated 35mm film grain
let grainTiles: HTMLCanvasElement[] | null = null;
function getGrainTiles(): HTMLCanvasElement[] {
  if (grainTiles) return grainTiles;
  grainTiles = [];
  const size = 128;
  for (let t = 0; t < 4; t++) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (g) {
      const img = g.createImageData(size, size);
      let seed = 1337 + t * 7919;
      for (let i = 0; i < img.data.length; i += 4) {
        seed = (seed * 16807) % 2147483647;
        const n1 = (seed / 2147483647);
        seed = (seed * 16807) % 2147483647;
        const n2 = (seed / 2147483647);
        const v = Math.round(((n1 + n2) * 0.5) * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }
    grainTiles.push(c);
  }
  return grainTiles;
}

// Fast reusable offscreen canvases for compositing
let scratchA: HTMLCanvasElement | null = null;
let scratchB: HTMLCanvasElement | null = null;
function getScratchCanvas(which: 'a' | 'b', w: number, h: number): HTMLCanvasElement {
  const existing = which === 'a' ? scratchA : scratchB;
  const c = existing ?? document.createElement('canvas');
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  if (which === 'a') scratchA = c;
  else scratchB = c;
  return c;
}

// Simple hash for deterministic procedural art boil / dust scratches
function detHash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

// Crop aspect helper
export function getCropRatio(aspect: CropAspect, srcW: number, srcH: number): number {
  switch (aspect) {
    case '16:9': return 16 / 9;
    case '9:16': return 9 / 16;
    case '1:1': return 1;
    case '4:5': return 4 / 5;
    case '2.39:1': return 2.39;
    default: return srcH > 0 ? srcW / srcH : 16 / 9;
  }
}

export function drawCoverTransformed(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  color: ColorGradeState,
): void {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) return;
  ctx.save();
  ctx.fillStyle = '#07080a';
  ctx.fillRect(0, 0, dstW, dstH);

  ctx.translate(dstW * 0.5, dstH * 0.5);

  // Straighten corner protection auto-zoom
  const rad = ((color.rotation || 0) + (color.straighten || 0)) * (Math.PI / 180);
  const absAngle = Math.abs((color.straighten || 0) * (Math.PI / 180));
  const straightenBoost = absAngle > 0.001 ? 1 + Math.sin(absAngle) * 0.45 : 1;
  const userZoom = clamp(color.zoom || 1, 1, 3) * straightenBoost;

  const panOffsetX = (clamp(color.panX || 0, -100, 100) / 100) * dstW * 0.25;
  const panOffsetY = (clamp(color.panY || 0, -100, 100) / 100) * dstH * 0.25;
  ctx.translate(panOffsetX, panOffsetY);
  ctx.rotate(rad);
  ctx.scale(color.flipH ? -userZoom : userZoom, color.flipV ? -userZoom : userZoom);

  // Fit rotated dimensions with cover behavior
  const quarterTurn = Math.abs((color.rotation || 0) % 180) === 90;
  const effSrcW = quarterTurn ? srcH : srcW;
  const effSrcH = quarterTurn ? srcW : srcH;
  const srcRatio = effSrcW / effSrcH;
  const dstRatio = dstW / dstH;

  let drawW = dstW;
  let drawH = dstH;
  if (srcRatio > dstRatio) {
    drawH = dstH;
    drawW = dstH * srcRatio;
  } else {
    drawW = dstW;
    drawH = dstW / srcRatio;
  }

  if (quarterTurn) {
    ctx.drawImage(source, -drawH * 0.5, -drawW * 0.5, drawH, drawW);
  } else {
    ctx.drawImage(source, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
  }
  ctx.restore();
}

/**
 * Separable fast box blur on a single-channel luminance buffer (Float32Array or Uint8Array).
 */
function boxBlurGray(src: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const r = Math.max(1, Math.min(8, Math.round(radius)));
  const temp = new Uint8Array(w * h);
  const dst = new Uint8Array(w * h);
  const win = r * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += src[row + clamp(k, 0, w - 1)];
    }
    for (let x = 0; x < w; x++) {
      temp[row + x] = (sum / win) | 0;
      const rem = src[row + clamp(x - r, 0, w - 1)];
      const add = src[row + clamp(x + r + 1, 0, w - 1)];
      sum += add - rem;
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += temp[clamp(k, 0, h - 1) * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = (sum / win) | 0;
      const rem = temp[clamp(y - r, 0, h - 1) * w + x];
      const add = temp[clamp(y + r + 1, 0, h - 1) * w + x];
      sum += add - rem;
    }
  }
  return dst;
}

/**
 * Compute lightweight Sobel edge magnitude per pixel in [0..255].
 */
function computeSobelEdges(gray: Uint8Array, w: number, h: number): Uint8Array {
  const edges = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    const y0 = (y - 1) * w;
    const y1 = y * w;
    const y2 = (y + 1) * w;
    for (let x = 1; x < w - 1; x++) {
      const gx =
        -gray[y0 + x - 1] + gray[y0 + x + 1]
        - 2 * gray[y1 + x - 1] + 2 * gray[y1 + x + 1]
        - gray[y2 + x - 1] + gray[y2 + x + 1];
      const gy =
        -gray[y0 + x - 1] - 2 * gray[y0 + x] - gray[y0 + x + 1]
        + gray[y2 + x - 1] + 2 * gray[y2 + x] + gray[y2 + x + 1];
      const mag = Math.abs(gx) + Math.abs(gy);
      edges[y1 + x] = mag > 255 ? 255 : mag;
    }
  }
  return edges;
}

/**
 * Fast separable box blur on RGBA image data (for watercolor & anime smoothing).
 */
function boxBlurRgba(src: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
  const r = Math.max(1, Math.min(4, Math.round(radius)));
  const temp = new Uint8ClampedArray(src.length);
  const dst = new Uint8ClampedArray(src.length);
  const win = r * 2 + 1;

  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    let sr = 0, sg = 0, sb = 0;
    for (let k = -r; k <= r; k++) {
      const idx = row + clamp(k, 0, w - 1) * 4;
      sr += src[idx]; sg += src[idx + 1]; sb += src[idx + 2];
    }
    for (let x = 0; x < w; x++) {
      const out = row + x * 4;
      temp[out] = sr / win; temp[out + 1] = sg / win; temp[out + 2] = sb / win; temp[out + 3] = 255;
      const rIdx = row + clamp(x - r, 0, w - 1) * 4;
      const aIdx = row + clamp(x + r + 1, 0, w - 1) * 4;
      sr += src[aIdx] - src[rIdx];
      sg += src[aIdx + 1] - src[rIdx + 1];
      sb += src[aIdx + 2] - src[rIdx + 2];
    }
  }

  for (let x = 0; x < w; x++) {
    let sr = 0, sg = 0, sb = 0;
    for (let k = -r; k <= r; k++) {
      const idx = (clamp(k, 0, h - 1) * w + x) * 4;
      sr += temp[idx]; sg += temp[idx + 1]; sb += temp[idx + 2];
    }
    for (let y = 0; y < h; y++) {
      const out = (y * w + x) * 4;
      dst[out] = sr / win; dst[out + 1] = sg / win; dst[out + 2] = sb / win; dst[out + 3] = 255;
      const rIdx = (clamp(y - r, 0, h - 1) * w + x) * 4;
      const aIdx = (clamp(y + r + 1, 0, h - 1) * w + x) * 4;
      sr += temp[aIdx] - temp[rIdx];
      sg += temp[aIdx + 1] - temp[rIdx + 1];
      sb += temp[aIdx + 2] - temp[rIdx + 2];
    }
  }
  return dst;
}

/**
 * Pure pixel-level grading + filter + Light Room tone/split/chromatic pass.
 * Exported directly so unit tests can verify measurable transformations on synthetic ImageData.
 */
export function applyPixelColorPipeline(
  imageData: ImageData,
  recipe: VideoRecipe,
  timeSec = 0,
): ImageData {
  const { data, width, height } = imageData;
  const { color, filter, light } = recipe;

  const filterPreset: FilterPreset | undefined =
    filter.activeFilterId !== 'none'
      ? FILTER_PRESETS.find((f) => f.id === filter.activeFilterId)
      : undefined;
  const fStr = filterPreset ? clamp(filter.intensity, 0, 100) / 100 : 0;
  const fa = filterPreset?.adjust;

  const evMul = Math.pow(2, clamp(color.exposure + (fa?.exposure ?? 0) * fStr, -3, 3));
  const contrastVal = clamp(color.contrast + (fa?.contrast ?? 0) * fStr, -100, 100);
  const contrastFactor = (259 * (contrastVal + 127)) / (127 * (259 - contrastVal));
  const satVal = clamp(color.saturation + (fa?.saturation ?? 0) * fStr, -100, 100);
  const satFactor = 1 + satVal / 100;
  const vibFactor = clamp(color.vibrance, -100, 100) / 100;

  const [wbR, wbG, wbB] = kelvinToRgbGains(
    light.kelvin + (fa?.temperature ?? 0) * fStr * 1800,
    light.tint + (fa?.tint ?? 0) * fStr * 60,
  );
  const fRedGain = 1 + ((fa?.redGain ?? 1) - 1) * fStr;
  const fGreenGain = 1 + ((fa?.greenGain ?? 1) - 1) * fStr;
  const fBlueGain = 1 + ((fa?.blueGain ?? 1) - 1) * fStr;

  const fadeLift = (fa?.fade ?? 0) * fStr;
  const sepiaAmt = clamp((fa?.sepia ?? 0) * fStr, 0, 100) / 100;
  const grayAmt = fa?.grayscale ? fStr : 0;

  // Tone curve LUTs
  const lutRgb = buildCurveLut(color.curves.rgb);
  const lutR = buildCurveLut(color.curves.r);
  const lutG = buildCurveLut(color.curves.g);
  const lutB = buildCurveLut(color.curves.b);

  // Split toning vectors
  const hasSplitS = light.splitShadowsSat > 0;
  const hasSplitM = light.splitMidtonesSat > 0;
  const hasSplitH = light.splitHighlightsSat > 0;
  const sColor = hasSplitS ? hslToRgb(light.splitShadowsHue, 0.9, 0.5) : [128, 128, 128];
  const mColor = hasSplitM ? hslToRgb(light.splitMidtonesHue, 0.9, 0.5) : [128, 128, 128];
  const hColor = hasSplitH ? hslToRgb(light.splitHighlightsHue, 0.9, 0.5) : [128, 128, 128];
  const sStr = (light.splitShadowsSat / 100) * 0.34;
  const mStr = (light.splitMidtonesSat / 100) * 0.24;
  const hStr = (light.splitHighlightsSat / 100) * 0.32;
  const splitBal = clamp(light.splitBalance, -100, 100) / 200;

  // Chromatic aberration edge shift
  const chromaPx = light.chromaticAberration > 0 ? Math.round((light.chromaticAberration / 100) * 4) : 0;
  const srcCopy = chromaPx > 0 ? new Uint8ClampedArray(data) : null;

  const hlAmt = clamp(color.highlights, -100, 100) / 100;
  const shAmt = clamp(color.shadows, -100, 100) / 100;
  const whAmt = clamp(color.whites, -100, 100) / 100;
  const blAmt = clamp(color.blacks, -100, 100) / 100;
  const vigAmt = clamp(color.vignette + (fa?.vignette ?? 0) * fStr * 0.7, 0, 100) / 100;
  const clarityAmt = clamp(color.clarity, -100, 100) / 100;

  const invW = width > 1 ? 1 / width : 1;
  const invH = height > 1 ? 1 / height : 1;
  const shadowTint = fa?.shadowTint;
  const highlightTint = fa?.highlightTint;
  const boilTick = Math.sin(timeSec * 2) * 0.004;

  for (let y = 0; y < height; y++) {
    const ny = y * invH - 0.5;
    const ny2 = ny * ny;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      let r: number;
      let g: number;
      let b: number;

      if (srcCopy && chromaPx > 0) {
        const nx = x * invW - 0.5;
        const shift = Math.round(chromaPx * (Math.abs(nx) * 2 + 0.2));
        const rx = clamp(x + shift, 0, width - 1);
        const bx = clamp(x - shift, 0, width - 1);
        r = srcCopy[(y * width + rx) * 4];
        g = srcCopy[idx + 1];
        b = srcCopy[(y * width + bx) * 4 + 2];
      } else {
        r = data[idx];
        g = data[idx + 1];
        b = data[idx + 2];
      }

      // Exposure + White balance + Filter gains
      r = r * evMul * wbR * fRedGain;
      g = g * evMul * wbG * fGreenGain;
      b = b * evMul * wbB * fBlueGain;

      // Zone recovery (Blacks, Shadows, Highlights, Whites)
      const lum0 = clamp((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, 0, 1);
      if (shAmt !== 0 || hlAmt !== 0 || blAmt !== 0 || whAmt !== 0 || clarityAmt !== 0) {
        const shWeight = (1 - lum0) * (1 - lum0);
        const hlWeight = lum0 * lum0;
        const blWeight = Math.max(0, 1 - lum0 * 3);
        const whWeight = Math.max(0, (lum0 - 0.66) * 3);
        const midWeight = 4 * lum0 * (1 - lum0);
        const delta =
          shAmt * shWeight * 58 +
          hlAmt * hlWeight * 56 +
          blAmt * blWeight * 42 +
          whAmt * whWeight * 46 +
          clarityAmt * (lum0 - 0.5) * midWeight * 44;
        r += delta;
        g += delta;
        b += delta;
      }

      // Contrast
      r = (r - 128) * contrastFactor + 128;
      g = (g - 128) * contrastFactor + 128;
      b = (b - 128) * contrastFactor + 128;

      // Fade black point
      if (fadeLift > 0) {
        const lift = fadeLift + boilTick;
        r = r * (1 - lift / 255) + lift;
        g = g * (1 - lift / 255) + lift;
        b = b * (1 - lift / 255) + lift;
      }

      // Filter split tints
      if (shadowTint && fStr > 0) {
        const w = (1 - lum0) * (1 - lum0) * fStr * 0.24;
        r = r * (1 - w) + shadowTint[0] * w;
        g = g * (1 - w) + shadowTint[1] * w;
        b = b * (1 - w) + shadowTint[2] * w;
      }
      if (highlightTint && fStr > 0) {
        const w = lum0 * lum0 * fStr * 0.22;
        r = r * (1 - w) + highlightTint[0] * w;
        g = g * (1 - w) + highlightTint[1] * w;
        b = b * (1 - w) + highlightTint[2] * w;
      }

      // User 3-way split toning
      if (hasSplitS || hasSplitM || hasSplitH) {
        const adjL = clamp(lum0 + splitBal, 0, 1);
        if (hasSplitS) {
          const w = (1 - adjL) * (1 - adjL) * sStr;
          r += (sColor[0] - 128) * w;
          g += (sColor[1] - 128) * w;
          b += (sColor[2] - 128) * w;
        }
        if (hasSplitM) {
          const w = 4 * adjL * (1 - adjL) * mStr;
          r += (mColor[0] - 128) * w;
          g += (mColor[1] - 128) * w;
          b += (mColor[2] - 128) * w;
        }
        if (hasSplitH) {
          const w = adjL * adjL * hStr;
          r += (hColor[0] - 128) * w;
          g += (hColor[1] - 128) * w;
          b += (hColor[2] - 128) * w;
        }
      }

      // Saturation & skin-tone-protected Vibrance
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      let effectiveSat = satFactor;
      if (vibFactor !== 0) {
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const curSat = maxC > 1 ? (maxC - minC) / maxC : 0;
        const skinProtect = r > g && g > b && r - b > 18 ? 0.45 : 1;
        effectiveSat *= 1 + vibFactor * (1 - curSat) * 0.75 * skinProtect;
      }
      r = luma + (r - luma) * effectiveSat;
      g = luma + (g - luma) * effectiveSat;
      b = luma + (b - luma) * effectiveSat;

      // Grayscale / Sepia film treatments
      if (grayAmt > 0) {
        const gl = 0.299 * r + 0.587 * g + 0.114 * b;
        r = r * (1 - grayAmt) + gl * grayAmt;
        g = g * (1 - grayAmt) + gl * grayAmt;
        b = b * (1 - grayAmt) + gl * grayAmt;
      }
      if (sepiaAmt > 0) {
        const sr = r * 0.393 + g * 0.769 + b * 0.189;
        const sg = r * 0.349 + g * 0.686 + b * 0.168;
        const sb = r * 0.272 + g * 0.534 + b * 0.131;
        r = r * (1 - sepiaAmt) + sr * sepiaAmt;
        g = g * (1 - sepiaAmt) + sg * sepiaAmt;
        b = b * (1 - sepiaAmt) + sb * sepiaAmt;
      }

      // Tone curve LUTs
      const ir = clamp(Math.round(r), 0, 255);
      const ig = clamp(Math.round(g), 0, 255);
      const ib = clamp(Math.round(b), 0, 255);
      r = lutRgb[lutR[ir]];
      g = lutRgb[lutG[ig]];
      b = lutRgb[lutB[ib]];

      // Vignette falloff
      if (vigAmt > 0) {
        const nx = x * invW - 0.5;
        const dist = (nx * nx + ny2) * 2.9;
        const fall = clamp(1 - Math.max(0, dist - 0.28) * vigAmt * 0.85, 0.18, 1);
        r *= fall;
        g *= fall;
        b *= fall;
      }

      data[idx] = clamp(Math.round(r), 0, 255);
      data[idx + 1] = clamp(Math.round(g), 0, 255);
      data[idx + 2] = clamp(Math.round(b), 0, 255);
    }
  }

  return imageData;
}

/**
 * Unsharp-mask sharpen pass for video crispness.
 */
function applySharpen(imageData: ImageData, amount: number): void {
  if (amount <= 0) return;
  const { data, width, height } = imageData;
  const copy = new Uint8ClampedArray(data);
  const k = clamp(amount, 0, 100) / 115;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const center = copy[idx + c];
        const avg =
          (copy[idx + c - 4] +
            copy[idx + c + 4] +
            copy[idx + c - width * 4] +
            copy[idx + c + width * 4]) *
          0.25;
        data[idx + c] = clamp(Math.round(center + (center - avg) * k), 0, 255);
      }
    }
  }
}

/**
 * Real-time Video Art Studio: 8 distinct pencil sketch, charcoal, manga, comic, anime,
 * watercolor, and architectural blueprint shaders with optional hand-drawn Frame Boil.
 */
export function applyArtStylePipeline(
  imageData: ImageData,
  art: ArtStudioState,
  timeSec = 0,
): ImageData {
  if (art.mode === 'none' || art.strength <= 0) return imageData;

  const { data, width, height } = imageData;
  const total = width * height;
  const strength = clamp(art.strength, 0, 100) / 100;
  const ink = clamp(art.inkWeight, 0, 100) / 100;
  const detail = clamp(art.detail, 0, 100) / 100;
  const paper = clamp(art.paperTooth, 0, 100) / 100;
  const levels = clamp(Math.round(art.celLevels || 4), 2, 8);

  // Hand-drawn frame boil seed quantized to 12fps or 8fps
  const boilStep =
    art.frameBoil === '8fps' ? Math.floor(timeSec * 8) :
    art.frameBoil === '12fps' ? Math.floor(timeSec * 12) : 0;
  const jitterX = (boilStep * 3) % 7;
  const jitterY = (boilStep * 5) % 7;

  const orig = new Uint8ClampedArray(data);
  const gray = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    gray[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
  }

  const edgeMap = computeSobelEdges(gray, width, height);

  if (art.mode === 'graphite-pencil' || art.mode === 'charcoal' || art.mode === 'color-pencil') {
    const blurRadius = art.mode === 'charcoal' ? 6 : 3 + Math.round(detail * 3);
    const invGray = new Uint8Array(total);
    for (let i = 0; i < total; i++) invGray[i] = 255 - gray[i];
    const blurredInv = boxBlurGray(invGray, width, height, blurRadius);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const p = i * 4;
        const gVal = gray[i];
        const bVal = blurredInv[i];

        // Classic photographic color-dodge sketch
        const denom = Math.max(8, 255 - bVal);
        let sketch = Math.min(255, Math.round((gVal * 255) / denom));

        // Darken crisp edges like graphite contour strokes
        const edge = edgeMap[i] * (0.35 + ink * 0.85);
        sketch = clamp(sketch - edge * 0.72, 0, 255);

        // Diagonal cross-hatching inside midtones & shadows
        const hx = x + jitterX;
        const hy = y + jitterY;
        const hatch1 = ((hx + hy) % 5 === 0) ? 1 : 0;
        const hatch2 = ((hx - hy + 4096) % 7 === 0) ? 1 : 0;
        if (gVal < 130 && hatch1) {
          sketch -= (130 - gVal) * (0.28 + ink * 0.25);
        }
        if (gVal < 75 && hatch2) {
          sketch -= (75 - gVal) * 0.34;
        }

        // Paper grain tooth
        const grain = (detHash(i * 0.7 + boilStep * 13.3) - 0.5) * 32 * paper;
        sketch = clamp(sketch + grain, 0, 255);

        let outR = sketch;
        let outG = sketch;
        let outB = sketch;

        if (art.mode === 'graphite-pencil') {
          // Warm archival drawing paper tint
          outR = clamp(sketch * 0.99 + 4, 0, 255);
          outG = clamp(sketch * 0.98 + 2, 0, 255);
          outB = clamp(sketch * 0.94 - 2, 0, 255);
        } else if (art.mode === 'charcoal') {
          // Deep velvet blacks + rough cotton tooth
          const deep = Math.pow(sketch / 255, 1.45 + ink * 0.45) * 246;
          outR = clamp(deep * 0.96, 0, 255);
          outG = clamp(deep * 0.95, 0, 255);
          outB = clamp(deep * 0.93, 0, 255);
        } else {
          // Color pencil: boost hue chroma while modulating luminance by sketch strokes
          const sr = orig[p];
          const sg = orig[p + 1];
          const sb = orig[p + 2];
          const sLum = Math.max(18, 0.299 * sr + 0.587 * sg + 0.114 * sb);
          const chromaR = clamp(sLum + (sr - sLum) * 1.65, 0, 255);
          const chromaG = clamp(sLum + (sg - sLum) * 1.65, 0, 255);
          const chromaB = clamp(sLum + (sb - sLum) * 1.65, 0, 255);
          const toneFactor = clamp(sketch / 238, 0.15, 1.15);
          outR = clamp(chromaR * toneFactor * 0.72 + sketch * 0.28, 0, 255);
          outG = clamp(chromaG * toneFactor * 0.72 + sketch * 0.28, 0, 255);
          outB = clamp(chromaB * toneFactor * 0.72 + sketch * 0.28, 0, 255);
        }

        data[p] = Math.round(orig[p] * (1 - strength) + outR * strength);
        data[p + 1] = Math.round(orig[p + 1] * (1 - strength) + outG * strength);
        data[p + 2] = Math.round(orig[p + 2] * (1 - strength) + outB * strength);
      }
    }
    return imageData;
  }

  if (art.mode === 'anime-cel' || art.mode === 'comic-pop' || art.mode === 'watercolor') {
    const smoothRadius = art.mode === 'watercolor' ? 3 : 2;
    const smoothed = boxBlurRgba(orig, width, height, smoothRadius);
    const step = 255 / (levels - 1);
    const edgeThresh = art.mode === 'comic-pop' ? 42 - ink * 18 : 68 - ink * 30;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const p = i * 4;
        let r = smoothed[p];
        let g = smoothed[p + 1];
        let b = smoothed[p + 2];

        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const edge = edgeMap[i];

        if (art.mode === 'anime-cel') {
          // Quantize brightness cleanly + vibrant anime saturation lift
          const qLum = Math.round(lum / step) * step;
          const ratio = lum > 6 ? qLum / lum : 1;
          r = clamp(lum + (r - lum) * 1.48, 0, 255) * ratio;
          g = clamp(lum + (g - lum) * 1.48, 0, 255) * ratio;
          b = clamp(lum + (b - lum) * 1.48, 0, 255) * ratio;
          if (edge > edgeThresh) {
            const inkAlpha = clamp((edge - edgeThresh) / 65, 0, 1) * (0.55 + ink * 0.45);
            r = r * (1 - inkAlpha) + 18 * inkAlpha;
            g = g * (1 - inkAlpha) + 16 * inkAlpha;
            b = b * (1 - inkAlpha) + 28 * inkAlpha;
          }
        } else if (art.mode === 'comic-pop') {
          // Posterized pop colors + halftone shadow dots + bold ink line art
          const qR = Math.round(r / step) * step;
          const qG = Math.round(g / step) * step;
          const qB = Math.round(b / step) * step;
          r = clamp(qR * 1.08, 0, 255);
          g = clamp(qG * 1.04, 0, 255);
          b = clamp(qB * 1.06, 0, 255);

          const gx = (x + jitterX) % 6;
          const gy = (y + jitterY) % 6;
          const dCenter = Math.hypot(gx - 2.5, gy - 2.5);
          if (lum < 115 && dCenter < (1 - lum / 120) * 2.4) {
            r *= 0.35;
            g *= 0.35;
            b *= 0.4;
          }
          if (edge > edgeThresh) {
            r = 14; g = 14; b = 18;
          }
        } else {
          // Watercolor: soft bleeding pigment + wet-edge darkening + cold-press grain
          const bleed = 0.85 + detail * 0.25;
          r = clamp(lum + (r - lum) * (1.28 * bleed), 0, 255);
          g = clamp(lum + (g - lum) * (1.28 * bleed), 0, 255);
          b = clamp(lum + (b - lum) * (1.28 * bleed), 0, 255);
          const wetEdge = clamp(edge / 220, 0, 0.38) * (0.4 + ink * 0.6);
          const tooth = (detHash(i * 0.4 + boilStep * 7.1) - 0.5) * 24 * paper;
          r = clamp(r * (1 - wetEdge) + 12 * wetEdge + tooth + 6, 0, 255);
          g = clamp(g * (1 - wetEdge) + 10 * wetEdge + tooth + 4, 0, 255);
          b = clamp(b * (1 - wetEdge) + 18 * wetEdge + tooth, 0, 255);
        }

        data[p] = Math.round(orig[p] * (1 - strength) + r * strength);
        data[p + 1] = Math.round(orig[p + 1] * (1 - strength) + g * strength);
        data[p + 2] = Math.round(orig[p + 2] * (1 - strength) + b * strength);
      }
    }
    return imageData;
  }

  if (art.mode === 'manga-ink') {
    const edgeThresh = 58 - ink * 28;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const p = i * 4;
        const lum = gray[i];
        const edge = edgeMap[i];

        // Warm archival manga page base
        let tone = 248;
        if (edge > edgeThresh || lum < 44) {
          tone = 16;
        } else if (lum < 158) {
          // Ben-Day screentone halftone dot pattern
          const cell = 5;
          const cx = ((x + jitterX) % cell) - cell * 0.5;
          const cy = ((y + jitterY) % cell) - cell * 0.5;
          const radius = ((158 - lum) / 114) * (cell * 0.52);
          if (Math.hypot(cx, cy) < radius) {
            tone = 22;
          }
        }
        const tooth = (detHash(i * 0.9 + boilStep * 5.3) - 0.5) * 18 * paper;
        const r = clamp(tone + tooth, 0, 255);
        const g = clamp(tone - 3 + tooth, 0, 255);
        const b = clamp(tone - 11 + tooth, 0, 255);

        data[p] = Math.round(orig[p] * (1 - strength) + r * strength);
        data[p + 1] = Math.round(orig[p + 1] * (1 - strength) + g * strength);
        data[p + 2] = Math.round(orig[p + 2] * (1 - strength) + b * strength);
      }
    }
    return imageData;
  }

  // Blueprint architectural cyanotype sketch
  const edgeThresh = 46 - ink * 20;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const p = i * 4;
      const lum = gray[i] / 255;
      const lineStrength = clamp((edgeMap[i] - edgeThresh) / 90, 0, 1);
      const grid = (x % 32 === 0 || y % 32 === 0) ? 0.14 : 0;
      const baseMix = clamp(lineStrength * (0.75 + ink * 0.35) + grid + (1 - lum) * 0.16, 0, 1);
      const r = 12 + baseMix * 224;
      const g = 48 + baseMix * 198;
      const b = 104 + baseMix * 150;

      data[p] = Math.round(orig[p] * (1 - strength) + clamp(r, 0, 255) * strength);
      data[p + 1] = Math.round(orig[p + 1] * (1 - strength) + clamp(g, 0, 255) * strength);
      data[p + 2] = Math.round(orig[p + 2] * (1 - strength) + clamp(b, 0, 255) * strength);
    }
  }

  return imageData;
}

/**
 * Draw GPU-composited Light Room effects: directional relight, animated light leaks,
 * halation, 35mm moving grain, dust/scratches, procedural textures, and cinema bars.
 */
function applyLightRoomOverlays(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  light: LightRoomState,
  timeSec: number,
): void {
  // 1. Directional studio relight
  if (light.relightMode !== 'none' && light.relightIntensity > 0) {
    const inten = clamp(light.relightIntensity, 0, 100) / 100;
    const lx = clamp(light.relightX, 0, 1) * w;
    const ly = clamp(light.relightY, 0, 1) * h;
    const radius = Math.max(w, h) * (clamp(light.relightRadius, 20, 120) / 100) * 0.85;
    const warm = clamp(light.relightWarmth, -100, 100) / 100;

    const colR = Math.round(clamp(235 + warm * 20, 120, 255));
    const colG = Math.round(clamp(210 + warm * 10 - Math.abs(warm) * 18, 130, 245));
    const colB = Math.round(clamp(220 - warm * 115, 80, 255));

    ctx.save();
    if (light.relightMode === 'spotlight') {
      const grad = ctx.createRadialGradient(lx, ly, radius * 0.14, lx, ly, radius * 1.15);
      grad.addColorStop(0, `rgba(${colR},${colG},${colB},${0.35 * inten})`);
      grad.addColorStop(0.55, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${0.62 * inten})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (light.relightMode === 'anamorphic-streak') {
      ctx.globalCompositeOperation = 'screen';
      const streakH = Math.max(12, h * 0.12);
      const grad = ctx.createLinearGradient(0, ly - streakH, 0, ly + streakH);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, `rgba(${warm >= 0 ? '255,195,112' : '86,198,255'},${0.58 * inten})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, ly - streakH, w, streakH * 2);

      const core = ctx.createRadialGradient(lx, ly, 2, lx, ly, radius * 0.36);
      core.addColorStop(0, `rgba(255,250,240,${0.6 * inten})`);
      core.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, w, h);
    } else if (light.relightMode === 'window-beam') {
      ctx.globalCompositeOperation = 'screen';
      const grad = ctx.createLinearGradient(lx, ly, w * 0.5, h);
      grad.addColorStop(0, `rgba(${colR},${colG},${colB},${0.46 * inten})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(lx - w * 0.16, 0);
      ctx.lineTo(lx + w * 0.16, 0);
      ctx.lineTo(w * 0.72, h);
      ctx.lineTo(w * 0.08, h);
      ctx.closePath();
      ctx.fill();
    } else if (light.relightMode === 'duotone-neon') {
      ctx.globalCompositeOperation = 'screen';
      const g1 = ctx.createRadialGradient(lx, ly, 4, lx, ly, radius);
      g1.addColorStop(0, `rgba(255,96,158,${0.48 * inten})`);
      g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);

      const g2 = ctx.createRadialGradient(w - lx, h - ly, 4, w - lx, h - ly, radius);
      g2.addColorStop(0, `rgba(52,198,235,${0.48 * inten})`);
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);
    } else {
      // golden-rim or studio-key
      ctx.globalCompositeOperation = 'screen';
      const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, radius);
      const a = light.relightMode === 'golden-rim' ? 0.55 : 0.42;
      grad.addColorStop(0, `rgba(${colR},${colG},${colB},${a * inten})`);
      grad.addColorStop(0.55, `rgba(${colR},${Math.round(colG * 0.85)},${Math.round(colB * 0.75)},${a * 0.35 * inten})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  // 2. Animated optical light leaks (drifting smoothly with video playback time)
  if (light.leakMode !== 'none' && light.leakIntensity > 0) {
    const inten = clamp(light.leakIntensity, 0, 100) / 100;
    const drift = Math.sin(timeSec * 0.9) * w * 0.08;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    if (light.leakMode === 'prism-amber') {
      const g = ctx.createRadialGradient(w * 0.06 + drift, h * 0.25, 4, w * 0.14 + drift, h * 0.35, w * 0.65);
      g.addColorStop(0, `rgba(255,152,62,${0.62 * inten})`);
      g.addColorStop(0.45, `rgba(235,88,52,${0.28 * inten})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (light.leakMode === 'edge-burn') {
      const g = ctx.createLinearGradient(0, 0, w * 0.48, 0);
      g.addColorStop(0, `rgba(255,112,48,${0.68 * inten})`);
      g.addColorStop(0.4, `rgba(240,185,84,${0.26 * inten})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (light.leakMode === 'sunburst') {
      const g = ctx.createRadialGradient(w * 0.85 - drift * 0.7, h * 0.15, 2, w * 0.8, h * 0.2, w * 0.72);
      g.addColorStop(0, `rgba(255,244,196,${0.7 * inten})`);
      g.addColorStop(0.35, `rgba(245,172,78,${0.32 * inten})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (light.leakMode === 'anamorphic-blue') {
      const g = ctx.createRadialGradient(w * 0.5 + drift, h * 0.5, 4, w * 0.5 + drift, h * 0.5, w * 0.55);
      g.addColorStop(0, `rgba(88,188,255,${0.54 * inten})`);
      g.addColorStop(0.5, `rgba(42,102,215,${0.2 * inten})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (light.leakMode === 'crimson-leak') {
      const g = ctx.createRadialGradient(w * 0.92 + drift * 0.5, h * 0.72, 4, w * 0.85, h * 0.7, w * 0.62);
      g.addColorStop(0, `rgba(238,54,78,${0.62 * inten})`);
      g.addColorStop(0.5, `rgba(255,134,72,${0.22 * inten})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  // 3. Soft optical halation bloom
  if (light.halation > 0) {
    const hAmt = clamp(light.halation, 0, 100) / 100;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = hAmt * 0.28;
    ctx.filter = `blur(${Math.max(4, Math.round(w * 0.015))}px)`;
    ctx.drawImage(ctx.canvas, 0, 0, w, h);
    ctx.restore();
  }

  // 4. Moving 35mm film grain
  if (light.grainAmount > 0) {
    const tiles = getGrainTiles();
    const frameIdx = light.grainAnimated ? Math.floor(timeSec * 24) % tiles.length : 0;
    const tile = tiles[frameIdx];
    const scale = clamp(light.grainSize || 1.5, 1, 3);
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = (clamp(light.grainAmount, 0, 100) / 100) * 0.34;
    const ox = light.grainAnimated ? Math.floor(detHash(timeSec * 31) * 90) : 0;
    const oy = light.grainAnimated ? Math.floor(detHash(timeSec * 47) * 90) : 0;
    const step = Math.round(128 * scale);
    for (let y = -oy; y < h; y += step) {
      for (let x = -ox; x < w; x += step) {
        ctx.drawImage(tile, x, y, step, step);
      }
    }
    ctx.restore();
  }

  // 5. Film dust & micro-scratches
  if (light.dustScratches > 0) {
    const amt = clamp(light.dustScratches, 0, 100) / 100;
    const seed = Math.floor(timeSec * 12);
    ctx.save();
    const scratchCount = Math.round(1 + amt * 4);
    for (let s = 0; s < scratchCount; s++) {
      if (detHash(seed * 7 + s * 13) > 0.35) {
        const sx = detHash(seed * 19 + s * 31) * w;
        ctx.strokeStyle = `rgba(245, 240, 226, ${0.14 + amt * 0.24})`;
        ctx.lineWidth = Math.max(0.7, w * 0.0012);
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx + (detHash(seed + s) - 0.5) * 4, h);
        ctx.stroke();
      }
    }
    const speckCount = Math.round(amt * 14);
    ctx.fillStyle = `rgba(255, 248, 232, ${0.28 + amt * 0.32})`;
    for (let d = 0; d < speckCount; d++) {
      const dx = detHash(seed * 23 + d * 41) * w;
      const dy = detHash(seed * 29 + d * 53) * h;
      ctx.beginPath();
      ctx.arc(dx, dy, 0.8 + detHash(d) * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 6. Procedural textures & cinema matte bars
  if (light.textureMode !== 'none' && light.textureOpacity > 0) {
    const op = clamp(light.textureOpacity, 0, 100) / 100;
    ctx.save();
    if (light.textureMode === 'cinema-bars-239' || light.textureMode === 'cinema-bars-185') {
      const targetRatio = light.textureMode === 'cinema-bars-239' ? 2.39 : 1.85;
      const curRatio = w / h;
      if (targetRatio > curRatio) {
        const activeH = w / targetRatio;
        const barH = (h - activeH) * 0.5;
        ctx.fillStyle = `rgba(4, 5, 7, ${Math.min(1, op * 1.15)})`;
        ctx.fillRect(0, 0, w, barH);
        ctx.fillRect(0, h - barH, w, barH);
      }
    } else if (light.textureMode === 'vhs-scan') {
      ctx.globalCompositeOperation = light.textureBlend;
      ctx.fillStyle = `rgba(0, 0, 0, ${0.32 * op})`;
      const roll = Math.floor((timeSec * 36) % 4);
      for (let y = roll; y < h; y += 4) {
        ctx.fillRect(0, y, w, 1.5);
      }
    } else if (light.textureMode === 'cotton-paper') {
      ctx.globalCompositeOperation = light.textureBlend;
      const tiles = getGrainTiles();
      ctx.globalAlpha = 0.24 * op;
      for (let y = 0; y < h; y += 128) {
        for (let x = 0; x < w; x += 128) {
          ctx.drawImage(tiles[0], x, y);
        }
      }
    } else if (light.textureMode === 'woven-canvas') {
      ctx.globalCompositeOperation = light.textureBlend;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.14 * op})`;
      ctx.lineWidth = 1;
      for (let y = 0; y < h; y += 6) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      for (let x = 0; x < w; x += 6) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
    } else if (light.textureMode === 'edge-frost') {
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.28, w * 0.5, h * 0.5, Math.max(w, h) * 0.68);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(1, `rgba(220,234,250,${0.46 * op})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }
}

/**
 * Render vector titles, lower-thirds, subtitles, VHS date stamp, and optional SMPTE timecode burn-in.
 */
function applyTitleOverlays(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  titles: TitleOverlayState,
  globalTime: number,
): void {
  const showTc = titles.showTimecodeBurnIn || titles.style === 'timecode';
  const baseUnit = Math.max(10, Math.min(w, h));
  const scale = clamp(titles.scale || 100, 60, 160) / 100;
  const alpha = clamp(titles.opacity ?? 92, 0, 100) / 100;

  if (showTc) {
    ctx.save();
    const tc = formatTimecode(globalTime, 24);
    const fontSize = Math.round(baseUnit * 0.036);
    ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
    const padX = Math.round(fontSize * 0.55);
    const padY = Math.round(fontSize * 0.35);
    const metrics = ctx.measureText(tc);
    const bw = metrics.width + padX * 2;
    const bh = fontSize + padY * 2;
    const bx = titles.style === 'timecode' ? (w - bw) * 0.5 : 14;
    const by = titles.style === 'timecode' ? h * 0.82 : 14;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = '#e5a93c';
    ctx.fillText(tc, bx + padX, by + padY + fontSize * 0.84);
    ctx.restore();
  }

  if (
    titles.style === 'none' ||
    titles.style === 'timecode' ||
    globalTime < titles.startTime ||
    globalTime > titles.endTime
  ) {
    return;
  }

  const family =
    titles.font === 'mono'
      ? '"JetBrains Mono", ui-monospace, monospace'
      : titles.font === 'serif'
        ? 'Georgia, "Times New Roman", serif'
        : '"Inter", -apple-system, BlinkMacSystemFont, sans-serif';

  ctx.save();
  ctx.globalAlpha = alpha;

  const yAnchor =
    titles.position === 'top' ? h * 0.16 :
    titles.position === 'center' ? h * 0.5 : h * 0.82;

  if (titles.style === 'minimal') {
    const titleSize = Math.round(baseUnit * 0.072 * scale);
    ctx.font = `700 ${titleSize}px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = titles.color || '#f5f2eb';
    ctx.fillText(titles.text || 'TITLE', w * 0.5, yAnchor);
    if (titles.subtext) {
      const subSize = Math.round(baseUnit * 0.03 * scale);
      ctx.font = `500 ${subSize}px ${family}`;
      ctx.globalAlpha = alpha * 0.86;
      ctx.fillText(titles.subtext, w * 0.5, yAnchor + titleSize * 0.82);
    }
  } else if (titles.style === 'lower-third') {
    const titleSize = Math.round(baseUnit * 0.046 * scale);
    const subSize = Math.round(baseUnit * 0.028 * scale);
    const padX = Math.round(w * 0.045);
    const barX = padX;
    const barY = yAnchor - titleSize;
    ctx.fillStyle = '#e5a93c';
    ctx.fillRect(barX, barY, Math.max(3, Math.round(w * 0.008)), titleSize + subSize + 10);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 8;
    ctx.fillStyle = titles.color || '#f5f2eb';
    ctx.font = `700 ${titleSize}px ${family}`;
    ctx.fillText(titles.text || 'SUBJECT NAME', barX + 12, barY);
    if (titles.subtext) {
      ctx.font = `400 ${subSize}px ${family}`;
      ctx.fillStyle = '#d4d8df';
      ctx.fillText(titles.subtext, barX + 12, barY + titleSize + 4);
    }
  } else if (titles.style === 'subtitle') {
    const subSize = Math.round(baseUnit * 0.044 * scale);
    ctx.font = `600 ${subSize}px ${family}`;
    const label = titles.text || 'Cinema caption';
    const tw = ctx.measureText(label).width;
    const padX = Math.round(subSize * 0.65);
    const padY = Math.round(subSize * 0.35);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect((w - tw) * 0.5 - padX, yAnchor - subSize * 0.65 - padY, tw + padX * 2, subSize * 1.3 + padY * 2);
    ctx.fillStyle = titles.color || '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w * 0.5, yAnchor);
  } else if (titles.style === 'vhs-stamp') {
    const fontSize = Math.round(baseUnit * 0.04 * scale);
    ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4b458';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 6;
    const dateStr = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    }).toUpperCase();
    const blink = Math.floor(globalTime * 2) % 2 === 0;
    ctx.fillText(`${blink ? '● REC' : '  REC'}  ${titles.text || 'SP 24P'}`, 16, 26 + fontSize * 0.4);
    ctx.fillText(dateStr, 16, h - 18);
  }

  ctx.restore();
}

export interface RenderFrameParams {
  targetCtx: CanvasRenderingContext2D;
  targetWidth: number;
  targetHeight: number;
  activeSource: CanvasImageSource;
  activeSourceW: number;
  activeSourceH: number;
  prevSource?: CanvasImageSource | null;
  prevSourceW?: number;
  prevSourceH?: number;
  transitionType?: 'cut' | 'dissolve' | 'dip-black' | 'dip-white' | 'wipe';
  transitionWeight?: number;
  recipe: VideoRecipe;
  globalTime: number;
  processMaxEdge?: number;
  bypassEffects?: boolean;
  splitCompare?: boolean;
  splitPosition?: number;
}

/**
 * Complete end-to-end non-destructive video frame renderer.
 */
export function renderVideoFrame(params: RenderFrameParams): ImageData | null {
  const {
    targetCtx,
    targetWidth,
    targetHeight,
    activeSource,
    activeSourceW,
    activeSourceH,
    prevSource,
    prevSourceW = 0,
    prevSourceH = 0,
    transitionType = 'cut',
    transitionWeight = 1,
    recipe,
    globalTime,
    processMaxEdge = 540,
    bypassEffects = false,
    splitCompare = false,
    splitPosition = 0.5,
  } = params;

  if (targetWidth <= 0 || targetHeight <= 0) return null;

  // Draw original frame onto scratch A at working resolution
  const aspect = targetWidth / targetHeight;
  const maxDim = Math.max(120, Math.round(processMaxEdge));
  const workW = aspect >= 1 ? Math.min(targetWidth, maxDim) : Math.max(120, Math.round(Math.min(targetHeight, maxDim) * aspect));
  const workH = aspect >= 1 ? Math.max(120, Math.round(workW / aspect)) : Math.min(targetHeight, maxDim);

  const compCanvas = getScratchCanvas('a', workW, workH);
  const compCtx = compCanvas.getContext('2d', { willReadFrequently: true });
  if (!compCtx) return null;

  // Composite clip transition onto scratch A
  if (prevSource && transitionType !== 'cut' && transitionWeight < 0.999) {
    if (transitionType === 'dissolve') {
      drawCoverTransformed(compCtx, prevSource, prevSourceW, prevSourceH, workW, workH, recipe.color);
      compCtx.save();
      compCtx.globalAlpha = clamp(transitionWeight, 0, 1);
      drawCoverTransformed(compCtx, activeSource, activeSourceW, activeSourceH, workW, workH, recipe.color);
      compCtx.restore();
    } else if (transitionType === 'dip-black' || transitionType === 'dip-white') {
      const dipCol = transitionType === 'dip-black' ? '#000000' : '#ffffff';
      if (transitionWeight < 0.5) {
        drawCoverTransformed(compCtx, prevSource, prevSourceW, prevSourceH, workW, workH, recipe.color);
        compCtx.fillStyle = dipCol;
        compCtx.globalAlpha = transitionWeight * 2;
        compCtx.fillRect(0, 0, workW, workH);
        compCtx.globalAlpha = 1;
      } else {
        drawCoverTransformed(compCtx, activeSource, activeSourceW, activeSourceH, workW, workH, recipe.color);
        compCtx.fillStyle = dipCol;
        compCtx.globalAlpha = (1 - transitionWeight) * 2;
        compCtx.fillRect(0, 0, workW, workH);
        compCtx.globalAlpha = 1;
      }
    } else if (transitionType === 'wipe') {
      drawCoverTransformed(compCtx, prevSource, prevSourceW, prevSourceH, workW, workH, recipe.color);
      const wx = Math.round(workW * clamp(transitionWeight, 0, 1));
      compCtx.save();
      compCtx.beginPath();
      compCtx.rect(0, 0, wx, workH);
      compCtx.clip();
      drawCoverTransformed(compCtx, activeSource, activeSourceW, activeSourceH, workW, workH, recipe.color);
      compCtx.restore();
    }
  } else {
    drawCoverTransformed(compCtx, activeSource, activeSourceW, activeSourceH, workW, workH, recipe.color);
  }

  // Keep ungraded copy for split before/after compare
  let rawCopyCanvas: HTMLCanvasElement | null = null;
  if (splitCompare && !bypassEffects) {
    rawCopyCanvas = getScratchCanvas('b', workW, workH);
    const rb = rawCopyCanvas.getContext('2d');
    rb?.drawImage(compCanvas, 0, 0);
  }

  let processedData: ImageData | null = null;
  if (!bypassEffects) {
    processedData = compCtx.getImageData(0, 0, workW, workH);
    applyPixelColorPipeline(processedData, recipe, globalTime);
    if (recipe.color.sharpen > 0) {
      applySharpen(processedData, recipe.color.sharpen);
    }
    if (recipe.art.mode !== 'none' && recipe.art.strength > 0) {
      applyArtStylePipeline(processedData, recipe.art, globalTime);
    }
    compCtx.putImageData(processedData, 0, 0);
  }

  // Output to target display/export canvas
  targetCtx.save();
  targetCtx.drawImage(compCanvas, 0, 0, targetWidth, targetHeight);

  if (!bypassEffects) {
    applyLightRoomOverlays(targetCtx, targetWidth, targetHeight, recipe.light, globalTime);
    if (splitCompare && rawCopyCanvas) {
      const splitX = Math.round(targetWidth * clamp(splitPosition, 0.05, 0.95));
      targetCtx.save();
      targetCtx.beginPath();
      targetCtx.rect(0, 0, splitX, targetHeight);
      targetCtx.clip();
      targetCtx.drawImage(rawCopyCanvas, 0, 0, targetWidth, targetHeight);
      targetCtx.restore();
      targetCtx.strokeStyle = '#e5a93c';
      targetCtx.lineWidth = 2;
      targetCtx.beginPath();
      targetCtx.moveTo(splitX, 0);
      targetCtx.lineTo(splitX, targetHeight);
      targetCtx.stroke();
    }
    applyTitleOverlays(targetCtx, targetWidth, targetHeight, recipe.titles, globalTime);
  }
  targetCtx.restore();

  return processedData;
}

/**
 * Compute live RGB + Luma histograms, 64-column luminance waveform, and clipping flags.
 */
export function computeVideoScopes(imageData: ImageData): ScopeData {
  const bins = 64;
  const r = new Array<number>(bins).fill(0);
  const g = new Array<number>(bins).fill(0);
  const b = new Array<number>(bins).fill(0);
  const luma = new Array<number>(bins).fill(0);
  const waveSums = new Array<number>(bins).fill(0);
  const waveCnt = new Array<number>(bins).fill(0);

  const { data, width, height } = imageData;
  const strideY = Math.max(1, Math.floor(height / 48));
  const strideX = Math.max(1, Math.floor(width / 96));

  let total = 0;
  let shadowClip = 0;
  let highlightClip = 0;

  for (let y = 0; y < height; y += strideY) {
    for (let x = 0; x < width; x += strideX) {
      const i = (y * width + x) * 4;
      const rv = data[i];
      const gv = data[i + 1];
      const bv = data[i + 2];
      const lv = Math.round(0.2126 * rv + 0.7152 * gv + 0.0722 * bv);

      r[rv >> 2]++;
      g[gv >> 2]++;
      b[bv >> 2]++;
      luma[clamp(lv, 0, 255) >> 2]++;

      const col = Math.min(bins - 1, Math.floor((x / width) * bins));
      waveSums[col] += lv;
      waveCnt[col]++;

      if (lv <= 5) shadowClip++;
      if (lv >= 250) highlightClip++;
      total++;
    }
  }

  const maxHist = Math.max(1, ...r, ...g, ...b, ...luma);
  const norm = (arr: number[]) => arr.map((v) => v / maxHist);
  const waveform = waveSums.map((s, idx) => (waveCnt[idx] > 0 ? s / waveCnt[idx] / 255 : 0));

  return {
    r: norm(r),
    g: norm(g),
    b: norm(b),
    luma: norm(luma),
    waveform,
    shadowClipPct: total > 0 ? Number(((shadowClip / total) * 100).toFixed(1)) : 0,
    highlightClipPct: total > 0 ? Number(((highlightClip / total) * 100).toFixed(1)) : 0,
  };
}

/**
 * Render a miniature preview data URL for a FilterPreset card from the active source frame.
 */
export function renderFilterThumbnail(
  sourceCanvas: HTMLCanvasElement,
  preset: FilterPreset,
  baseRecipe: VideoRecipe,
): string {
  const tw = 96;
  const th = 60;
  const c = document.createElement('canvas');
  c.width = tw;
  c.height = th;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';
  ctx.drawImage(sourceCanvas, 0, 0, tw, th);
  const img = ctx.getImageData(0, 0, tw, th);
  const previewRecipe: VideoRecipe = {
    ...baseRecipe,
    filter: { activeFilterId: preset.id, intensity: 95 },
    art: { ...baseRecipe.art, mode: 'none' },
  };
  applyPixelColorPipeline(img, previewRecipe, 0);
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.72);
}
