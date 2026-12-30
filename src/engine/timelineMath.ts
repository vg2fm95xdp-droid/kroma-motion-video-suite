import type { TransitionType, VideoClip } from '../types/studio';

export const MIN_CLIP_SOURCE_DURATION = 0.25;

export function getClipEffectiveDuration(clip: VideoClip): number {
  const rawSpan = Math.max(MIN_CLIP_SOURCE_DURATION, clip.trimEnd - clip.trimStart);
  const safeSpeed = Math.max(0.25, Math.min(4, clip.speed || 1));
  return rawSpan / safeSpeed;
}

export function getTimelineTotalDuration(clips: VideoClip[]): number {
  if (clips.length === 0) return 0;
  return clips.reduce((acc, clip) => acc + getClipEffectiveDuration(clip), 0);
}

export function clampTrim(
  clip: VideoClip,
  nextTrimStart: number,
  nextTrimEnd: number,
): { trimStart: number; trimEnd: number } {
  const maxDur = Math.max(MIN_CLIP_SOURCE_DURATION, clip.sourceDuration);
  let start = Math.max(0, Math.min(nextTrimStart, maxDur - MIN_CLIP_SOURCE_DURATION));
  let end = Math.max(start + MIN_CLIP_SOURCE_DURATION, Math.min(nextTrimEnd, maxDur));
  if (end - start < MIN_CLIP_SOURCE_DURATION) {
    start = Math.max(0, end - MIN_CLIP_SOURCE_DURATION);
  }
  return { trimStart: Number(start.toFixed(3)), trimEnd: Number(end.toFixed(3)) };
}

export interface ClipTimelineSlot {
  clip: VideoClip;
  index: number;
  start: number;
  end: number;
  duration: number;
}

export function buildTimelineSlots(clips: VideoClip[]): ClipTimelineSlot[] {
  let cursor = 0;
  return clips.map((clip, index) => {
    const duration = getClipEffectiveDuration(clip);
    const slot: ClipTimelineSlot = {
      clip,
      index,
      start: cursor,
      end: cursor + duration,
      duration,
    };
    cursor += duration;
    return slot;
  });
}

export function localSourceTimeForOffset(clip: VideoClip, offsetInClip: number): number {
  const duration = getClipEffectiveDuration(clip);
  const clampedOffset = Math.max(0, Math.min(offsetInClip, duration));
  const safeSpeed = Math.max(0.25, Math.min(4, clip.speed || 1));
  const sourceDelta = clampedOffset * safeSpeed;
  if (clip.reversed) {
    return Math.max(clip.trimStart, Math.min(clip.trimEnd, clip.trimEnd - sourceDelta));
  }
  return Math.max(clip.trimStart, Math.min(clip.trimEnd, clip.trimStart + sourceDelta));
}

export interface ResolvedTimelineFrame {
  activeClip: VideoClip;
  activeIndex: number;
  activeLocalTime: number;
  clipOffset: number;
  clipDuration: number;
  globalTime: number;
  transition: {
    type: TransitionType;
    prevClip: VideoClip;
    prevLocalTime: number;
    weight: number; // 0 = full previous/dip, 1 = full active
  } | null;
}

export function resolveTimelinePosition(
  clips: VideoClip[],
  globalTime: number,
): ResolvedTimelineFrame | null {
  if (clips.length === 0) return null;
  const slots = buildTimelineSlots(clips);
  const total = slots[slots.length - 1].end;
  const t = Math.max(0, Math.min(globalTime, total));

  let activeSlot = slots[slots.length - 1];
  for (const slot of slots) {
    if (t < slot.end || slot.index === slots.length - 1) {
      activeSlot = slot;
      break;
    }
  }

  const clipOffset = Math.max(0, Math.min(t - activeSlot.start, activeSlot.duration));
  const activeLocalTime = localSourceTimeForOffset(activeSlot.clip, clipOffset);

  let transition: ResolvedTimelineFrame['transition'] = null;
  const transDur = Math.min(
    Math.max(0, activeSlot.clip.transitionDuration || 0),
    activeSlot.duration * 0.5,
  );
  if (
    activeSlot.index > 0 &&
    activeSlot.clip.transitionIn !== 'cut' &&
    transDur > 0.05 &&
    clipOffset < transDur
  ) {
    const prevSlot = slots[activeSlot.index - 1];
    const weight = Math.max(0, Math.min(1, clipOffset / transDur));
    // Smoothstep easing for cinematic feel
    const eased = weight * weight * (3 - 2 * weight);
    transition = {
      type: activeSlot.clip.transitionIn,
      prevClip: prevSlot.clip,
      prevLocalTime: localSourceTimeForOffset(prevSlot.clip, prevSlot.duration),
      weight: eased,
    };
  }

  return {
    activeClip: activeSlot.clip,
    activeIndex: activeSlot.index,
    activeLocalTime,
    clipOffset,
    clipDuration: activeSlot.duration,
    globalTime: t,
    transition,
  };
}

/**
 * Split the clip at the given global timeline position into two trimmed clips.
 * Returns null if the cut point is too close to either edge of the clip.
 */
export function splitClipAtTime(
  clips: VideoClip[],
  targetClipId: string,
  globalTime: number,
  generateId: () => string = () => `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
): { clips: VideoClip[]; newClipId: string } | null {
  const slots = buildTimelineSlots(clips);
  const slot = slots.find((s) => s.clip.id === targetClipId);
  if (!slot) return null;

  const offset = globalTime - slot.start;
  const minEffective = MIN_CLIP_SOURCE_DURATION / Math.max(0.25, Math.min(4, slot.clip.speed || 1));
  if (offset < minEffective || slot.duration - offset < minEffective) {
    return null;
  }

  const cutSourceTime = localSourceTimeForOffset(slot.clip, offset);
  const firstPart: VideoClip = slot.clip.reversed
    ? { ...slot.clip, trimStart: Number(cutSourceTime.toFixed(3)) }
    : { ...slot.clip, trimEnd: Number(cutSourceTime.toFixed(3)) };

  const newId = generateId();
  const secondPart: VideoClip = slot.clip.reversed
    ? {
        ...slot.clip,
        id: newId,
        name: `${slot.clip.name} Pt.2`,
        trimEnd: Number(cutSourceTime.toFixed(3)),
        transitionIn: 'cut',
      }
    : {
        ...slot.clip,
        id: newId,
        name: `${slot.clip.name} Pt.2`,
        trimStart: Number(cutSourceTime.toFixed(3)),
        transitionIn: 'cut',
      };

  const next = [...clips];
  next.splice(slot.index, 1, firstPart, secondPart);
  return { clips: next, newClipId: newId };
}
