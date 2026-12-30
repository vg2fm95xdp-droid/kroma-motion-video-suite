import type { ExportConfig, ExportMeta, VideoClip, VideoRecipe } from '../types/studio';
import { renderDemoScene } from './demoVideoGenerator';
import { getTimelineTotalDuration, resolveTimelinePosition } from './timelineMath';
import { getCropRatio, renderVideoFrame } from './videoPipeline';

export interface SelectedVideoMime {
  mimeType: string;
  ext: 'mp4' | 'webm';
  label: string;
}

export function pickSupportedVideoMimeType(): SelectedVideoMime {
  const candidates: SelectedVideoMime[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264)' },
    { mimeType: 'video/mp4', ext: 'mp4', label: 'MP4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9)' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8)' },
    { mimeType: 'video/webm', ext: 'webm', label: 'WebM' },
  ];

  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', ext: 'webm', label: 'WebM' };
  }

  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', ext: 'webm', label: 'WebM' };
}

export function getExportDimensions(
  resolution: ExportConfig['resolution'],
  baseW: number,
  baseH: number,
  cropAspect: VideoRecipe['color']['cropAspect'],
): { width: number; height: number } {
  const longTarget = resolution === '1080p' ? 1280 : resolution === '720p' ? 960 : 640;
  const ratio = getCropRatio(cropAspect, baseW, baseH);
  let w: number;
  let h: number;
  if (ratio >= 1) {
    w = longTarget;
    h = Math.round(longTarget / ratio);
  } else {
    h = longTarget;
    w = Math.round(longTarget * ratio);
  }
  // Ensure even dimensions for H.264/VP9 encoders
  w = Math.max(240, w % 2 === 0 ? w : w + 1);
  h = Math.max(240, h % 2 === 0 ? h : h + 1);
  return { width: w, height: h };
}

export async function seekVideoSafely(video: HTMLVideoElement, targetTime: number): Promise<void> {
  const clamped = Math.max(0, Math.min(targetTime, Number.isFinite(video.duration) ? video.duration : targetTime));
  if (Math.abs(video.currentTime - clamped) < 0.015 && video.readyState >= 2) {
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener('seeked', finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, 1500);
    video.addEventListener('seeked', finish, { once: true });
    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

export interface ExportVideoParams {
  clips: VideoClip[];
  recipe: VideoRecipe;
  config: ExportConfig;
  videoElements: Record<string, HTMLVideoElement | null>;
  audioStream?: MediaStream | null;
  signal?: AbortSignal;
  onProgress?: (pct: number) => void;
}

export async function exportGradedVideo(
  params: ExportVideoParams,
): Promise<{ blob: Blob; url: string; meta: ExportMeta }> {
  const { clips, recipe, config, videoElements, audioStream, signal, onProgress } = params;
  const totalDur = getTimelineTotalDuration(clips);
  if (totalDur <= 0 || clips.length === 0) {
    throw new Error('Add at least one clip before exporting.');
  }

  const first = clips[0];
  const { width, height } = getExportDimensions(
    config.resolution,
    first.naturalWidth,
    first.naturalHeight,
    recipe.color.cropAspect,
  );

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) throw new Error('Canvas 2D context is unavailable.');

  const demoCanvasA = document.createElement('canvas');
  demoCanvasA.width = width;
  demoCanvasA.height = height;
  const demoCtxA = demoCanvasA.getContext('2d');

  const demoCanvasB = document.createElement('canvas');
  demoCanvasB.width = width;
  demoCanvasB.height = height;
  const demoCtxB = demoCanvasB.getContext('2d');

  const mime = pickSupportedVideoMimeType();
  const fps = config.fps || 30;
  const stream = outCanvas.captureStream(fps);

  if (config.includeAudio && audioStream) {
    audioStream.getAudioTracks().forEach((track) => {
      try {
        stream.addTrack(track.clone());
      } catch {
        // Ignore if track cannot be cloned
      }
    });
  }

  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType: MediaRecorder.isTypeSupported(mime.mimeType) ? mime.mimeType : undefined,
    videoBitsPerSecond: Math.round((config.bitrateMbps || 5) * 1_000_000),
  });

  const donePromise = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => reject(new Error('Video encoder failed during export.'));
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mime.mimeType || 'video/webm' });
      resolve(blob);
    };
  });

  recorder.start(120);

  // Real-time stepped frame encoding capped at practical browser duration
  const totalFrames = Math.max(1, Math.round(totalDur * Math.min(fps, 30)));
  const dt = totalDur / totalFrames;

  try {
    for (let i = 0; i <= totalFrames; i++) {
      if (signal?.aborted) {
        recorder.stop();
        throw new Error('Export cancelled.');
      }
      const gTime = Math.min(totalDur, i * dt);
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
      }

      onProgress?.(Math.min(99, Math.round((i / totalFrames) * 100)));
      // Pace slightly so MediaRecorder captures crisp distinct frames
      await new Promise((r) => window.setTimeout(r, 16));
    }
  } finally {
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
  }

  const blob = await donePromise;
  stream.getTracks().forEach((t) => t.stop());
  onProgress?.(100);

  const safeBase = (config.filename || 'kroma-motion-cut').replace(/[^a-zA-Z0-9-_]+/g, '-');
  const finalName = `${safeBase}.${mime.ext}`;
  const url = URL.createObjectURL(blob);

  return {
    blob,
    url,
    meta: {
      formatLabel: mime.label,
      width,
      height,
      fps,
      durationSec: Number(totalDur.toFixed(1)),
      sizeBytes: blob.size,
      filename: finalName,
    },
  };
}

export async function grabStillFrame(
  canvas: HTMLCanvasElement,
  format: 'image/jpeg' | 'image/png' = 'image/png',
  quality = 0.94,
): Promise<{ blob: Blob; filename: string }> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not capture frame.'))),
      format,
      quality,
    );
  });
  const ext = format === 'image/png' ? 'png' : 'jpg';
  return { blob, filename: `kroma-motion-still.${ext}` };
}
