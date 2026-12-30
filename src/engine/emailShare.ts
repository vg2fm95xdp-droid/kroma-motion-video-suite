import { FILTER_PRESETS } from '../data/presets';
import type { EmailDraft, ExportMeta, VideoClip, VideoRecipe } from '../types/studio';
import { formatBytes, formatDurationShort } from './colorMath';

export interface EmailSizeAdvice {
  status: 'ok' | 'warning' | 'oversize';
  message: string;
}

const IOS_MAIL_LIMIT_BYTES = 20 * 1024 * 1024; // 20 MB conservative email guardrail

export function getEmailSizeAdvice(bytes: number): EmailSizeAdvice {
  if (bytes <= 0) {
    return { status: 'ok', message: 'Generate a video or GIF to check attachment size.' };
  }
  if (bytes > IOS_MAIL_LIMIT_BYTES) {
    return {
      status: 'oversize',
      message: `${formatBytes(bytes)} exceeds most 20 MB email limits. Try 480p Email Compact or shorten the clip.`,
    };
  }
  if (bytes > 12 * 1024 * 1024) {
    return {
      status: 'warning',
      message: `${formatBytes(bytes)} is near typical attachment limits — consider AirDrop or Mail Drop.`,
    };
  }
  return {
    status: 'ok',
    message: `${formatBytes(bytes)} — ready to attach directly via Apple Mail or Gmail.`,
  };
}

export function formatTechnicalEmailFooter(
  clips: VideoClip[],
  recipe: VideoRecipe,
  exportMeta?: ExportMeta | null,
): string {
  const filterName =
    recipe.filter.activeFilterId === 'none'
      ? 'None'
      : (FILTER_PRESETS.find((f) => f.id === recipe.filter.activeFilterId)?.name ?? recipe.filter.activeFilterId);
  const artLabel = recipe.art.mode === 'none' ? 'Natural Video' : recipe.art.mode.replace(/-/g, ' ');

  const lines = [
    '—',
    'Kroma Motion Edit Specs',
    `Clips: ${clips.length} (${clips.map((c) => c.name).slice(0, 3).join(', ')})`,
    `Filter: ${filterName} (${recipe.filter.intensity}%)`,
    `Light Room: ${recipe.light.kelvin}K / Tint ${recipe.light.tint >= 0 ? '+' : ''}${recipe.light.tint}`,
    `Art Studio: ${artLabel}`,
  ];

  if (exportMeta) {
    lines.push(
      `Export: ${exportMeta.formatLabel} · ${exportMeta.width}×${exportMeta.height} @ ${exportMeta.fps}fps · ${formatDurationShort(exportMeta.durationSec)} (${formatBytes(exportMeta.sizeBytes)})`,
    );
  }
  return lines.join('\n');
}

export function buildMailtoUrl(draft: EmailDraft, footer = ''): string {
  const to = encodeURIComponent(draft.to.trim());
  const params: string[] = [];
  if (draft.cc.trim()) params.push(`cc=${encodeURIComponent(draft.cc.trim())}`);
  if (draft.subject.trim()) params.push(`subject=${encodeURIComponent(draft.subject.trim())}`);
  const bodyFull = [draft.body.trim(), draft.includeSpecsFooter && footer ? footer : '']
    .filter(Boolean)
    .join('\n\n');
  if (bodyFull) params.push(`body=${encodeURIComponent(bodyFull)}`);
  return `mailto:${to}${params.length ? `?${params.join('&')}` : ''}`;
}

export function buildGmailComposeUrl(draft: EmailDraft, footer = ''): string {
  const params = new URLSearchParams({ view: 'cm', fs: '1' });
  if (draft.to.trim()) params.set('to', draft.to.trim());
  if (draft.cc.trim()) params.set('cc', draft.cc.trim());
  if (draft.subject.trim()) params.set('su', draft.subject.trim());
  const bodyFull = [draft.body.trim(), draft.includeSpecsFooter && footer ? footer : '']
    .filter(Boolean)
    .join('\n\n');
  if (bodyFull) params.set('body', bodyFull);
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export async function shareFileNative(params: {
  blob: Blob;
  filename: string;
  title: string;
  text?: string;
}): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }
  const file = new File([params.blob], params.filename, {
    type: params.blob.type || 'application/octet-stream',
  });
  try {
    if (navigator.canShare && !navigator.canShare({ files: [file] })) {
      return 'unsupported';
    }
    await navigator.share({
      title: params.title,
      text: params.text,
      files: [file],
    });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
