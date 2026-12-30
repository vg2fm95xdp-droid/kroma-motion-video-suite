import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import type { GifConfig, GifDirection, GifResult, VideoClip, VideoRecipe } from '../types/studio';
import { renderDemoScene } from './demoVideoGenerator';
import { getTimelineTotalDuration, resolveTimelinePosition } from './timelineMath';
import { seekVideoSafely } from './videoExporter';
import { getCropRatio, renderVideoFrame } from './videoPipeline';

/**
 * Compute deterministic frame timestamps for GIF export supporting forward, reverse,
 * and boomerang loop directions.
 */
export function buildGifFrameTimestamps(
  startTime: number,
  endTime: number,
  fps: number,
  speed = 1,
  direction: GifDirection = 'forward',
): number[] {
  const safeStart = Math.max(0, startTime);
  const safeEnd = Math.max(safeStart + 0.1, endTime);
  const safeFps = Math.max(4, Math.min(24, fps));
  const safeSpeed = Math.max(0.25, Math.min(4, speed));

  const step = (1 / safeFps) * safeSpeed;
  const forward: number[] = [];
  for (let t = safeStart; t <= safeEnd + 1e-4 && forward.length < 90; t += step) {
    forward.push(Number(Math.min(safeEnd, t).toFixed(3)));
  }
  if (forward.length < 2) {
    forward.push(safeStart, safeEnd);
  }

  if (direction === 'reverse') {
    return [...forward].reverse();
  }
  if (direction === 'boomerang') {
    const tail = forward.slice(1, -1).reverse();
    return [...forward, ...tail];
  }
  return forward;
}

/**
 * Pure RGBA frame-sequence GIF89a encoder (exposed for unit tests & direct reuse).
 */
export function encodeRgbaFramesToGif(
  frames: Uint8ClampedArray[],
  width: number,
  height: number,
  delayMs: number,
  maxColors: 64 | 128 | 256 = 128,
  loopForever = true,
): Uint8Array {
  const encoder = GIFEncoder();
  const safeDelay = Math.max(20, Math.round(delayMs));

  frames.forEach((rgba, idx) => {
    const palette = quantize(rgba, maxColors, { format: 'rgb565' });
    const index = applyPalette(rgba, palette, 'rgb565');
    encoder.writeFrame(index, width, height, {
      palette,
      delay: safeDelay,
      repeat: idx === 0 ? (loopForever ? 0 : -1) : undefined,
      first: idx === 0,
    });
  });

  encoder.finish();
  return encoder.bytes();
}

export interface GenerateVideoGifParams {
  clips: VideoClip[];
  recipe: VideoRecipe;
  config: GifConfig;
  videoElements: Record<string, HTMLVideoElement | null>;
  signal?: AbortSignal;
  onProgress?: (pct: number) => void;
}

export async function generateVideoGif(params: GenerateVideoGifParams): Promise<GifResult> {
  const { clips, recipe, config, videoElements, signal, onProgress } = params;
  const totalDur = getTimelineTotalDuration(clips);
  if (totalDur <= 0 || clips.length === 0) {
    throw new Error('No clips available to generate a GIF.');
  }

  const start = Math.max(0, Math.min(config.startTime, totalDur - 0.1));
  const end = Math.max(start + 0.15, Math.min(config.endTime, totalDur));
  const timestamps = buildGifFrameTimestamps(start, end, config.fps, config.speed, config.direction);

  const first = clips[0];
  const ratio = getCropRatio(recipe.color.cropAspect, first.naturalWidth, first.naturalHeight);
  const width = Math.max(160, Math.min(640, Math.round(config.width || 320)));
  const height = Math.max(120, Math.round(width / ratio));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) throw new Error('Canvas 2D unavailable.');

  const demoCanvasA = document.createElement('canvas');
  demoCanvasA.width = width;
  demoCanvasA.height = height;
  const demoCtxA = demoCanvasA.getContext('2d');

  const demoCanvasB = document.createElement('canvas');
  demoCanvasB.width = width;
  demoCanvasB.height = height;
  const demoCtxB = demoCanvasB.getContext('2d');

  const rgbaFrames: Uint8ClampedArray[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    if (signal?.aborted) {
      throw new Error('GIF creation cancelled.');
    }
    const gTime = timestamps[i];
    const pos = resolveTimelinePosition(clips, gTime);
    if (!pos) continue;

    let activeSrc: CanvasImageSource | null = null;
    let activeW = width;
    let activeH = height;

    if (pos.activeClip.sourceType === 'demo' && pos.activeClip.demoScene && demoCtxA) {
      renderDemoScene(demoCtxA, pos.activeClip.demoScene, width, height, pos.activeLocalTime);
      activeSrc = demoCanvasA;
    } else {
      const el = videoElements[pos.activeClip.id];
      if (el && el.readyState >= 1) {
        await seekVideoSafely(el, pos.activeLocalTime);
        activeSrc = el;
        activeW = el.videoWidth || pos.activeClip.naturalWidth;
        activeH = el.videoHeight || pos.activeClip.naturalHeight;
      }
    }

    let prevSrc: CanvasImageSource | null = null;
    let prevW = width;
    let prevH = height;
    if (pos.transition) {
      const pc = pos.transition.prevClip;
      if (pc.sourceType === 'demo' && pc.demoScene && demoCtxB) {
        renderDemoScene(demoCtxB, pc.demoScene, width, height, pos.transition.prevLocalTime);
        prevSrc = demoCanvasB;
      } else {
        const pel = videoElements[pc.id];
        if (pel && pel.readyState >= 1) {
          await seekVideoSafely(pel, pos.transition.prevLocalTime);
          prevSrc = pel;
          prevW = pel.videoWidth || pc.naturalWidth;
          prevH = pel.videoHeight || pc.naturalHeight;
        }
      }
    }

    if (activeSrc) {
      renderVideoFrame({
        targetCtx: outCtx,
        targetWidth: width,
        targetHeight: height,
        activeSource: activeSrc,
        activeSourceW: activeW,
        activeSourceH: activeH,
        prevSource: prevSrc,
        prevSourceW: prevW,
        prevSourceH: prevH,
        transitionType: pos.transition?.type ?? 'cut',
        transitionWeight: pos.transition?.weight ?? 1,
        recipe,
        globalTime: gTime,
        processMaxEdge: width,
      });
      const frameImg = outCtx.getImageData(0, 0, width, height);
      rgbaFrames.push(new Uint8ClampedArray(frameImg.data));
    }

    onProgress?.(Math.min(92, Math.round(((i + 1) / timestamps.length) * 90)));
    await new Promise((r) => window.setTimeout(r, 4));
  }

  const delayMs = Math.round(1000 / Math.max(4, config.fps));
  const bytes = encodeRgbaFramesToGif(rgbaFrames, width, height, delayMs, config.maxColors, config.loopForever);
  // Copy into a plain ArrayBuffer slice for strict TypeScript BlobPart compatibility
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  const blob = new Blob([buf], { type: 'image/gif' });
  const url = URL.createObjectURL(blob);
  onProgress?.(100);

  return {
    blob,
    url,
    width,
    height,
    frameCount: rgbaFrames.length,
    sizeBytes: blob.size,
    durationSec: Number(((rgbaFrames.length * delayMs) / 1000).toFixed(2)),
  };
}
