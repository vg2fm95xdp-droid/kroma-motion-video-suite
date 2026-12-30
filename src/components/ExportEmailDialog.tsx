import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Copy,
  Download,
  ExternalLink,
  Mail,
  Share2,
  Square,
  X,
} from 'lucide-react';
import { EMAIL_TEMPLATES } from '../data/presets';
import { formatBytes } from '../engine/colorMath';
import {
  buildGmailComposeUrl,
  buildMailtoUrl,
  copyTextToClipboard,
  downloadBlob,
  formatTechnicalEmailFooter,
  getEmailSizeAdvice,
  shareFileNative,
} from '../engine/emailShare';
import { exportGradedVideo, grabStillFrame, pickSupportedVideoMimeType } from '../engine/videoExporter';
import type {
  EmailDraft,
  ExportConfig,
  ExportFps,
  ExportMeta,
  ExportResolution,
  GifResult,
  VideoClip,
  VideoRecipe,
} from '../types/studio';
import { useDialogLightDismiss } from './dialogUtils';

interface ExportEmailDialogProps {
  open: boolean;
  initialMode?: 'export' | 'email';
  clips: VideoClip[];
  recipe: VideoRecipe;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  videoElementsRef: React.RefObject<Record<string, HTMLVideoElement | null>>;
  audioStream: MediaStream | null;
  latestGif: GifResult | null;
  recentRecipients: string[];
  onSaveRecipient: (email: string) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const ExportEmailDialog: React.FC<ExportEmailDialogProps> = ({
  open,
  initialMode = 'export',
  clips,
  recipe,
  canvasRef,
  videoElementsRef,
  audioStream,
  latestGif,
  recentRecipients,
  onSaveRecipient,
  onClose,
  onToast,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  useDialogLightDismiss(dialogRef);

  const [tab, setTab] = useState<'export' | 'email'>(initialMode);
  const [config, setConfig] = useState<ExportConfig>({
    resolution: '720p',
    fps: 24,
    bitrateMbps: 5,
    includeAudio: true,
    filename: 'kroma-motion-cut',
  });
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [exportedVideo, setExportedVideo] = useState<{ blob: Blob; url: string; meta: ExportMeta } | null>(null);
  const [attachmentKind, setAttachmentKind] = useState<'video' | 'gif'>('video');
  const [draft, setDraft] = useState<EmailDraft>({
    to: '',
    cc: '',
    subject: EMAIL_TEMPLATES[0].subject,
    body: EMAIL_TEMPLATES[0].body,
    includeSpecsFooter: true,
  });

  const abortRef = useRef<AbortController | null>(null);
  const detectedMime = pickSupportedVideoMimeType();

  useEffect(() => {
    setTab(initialMode);
    if (initialMode === 'email' && latestGif && !exportedVideo) {
      setAttachmentKind('gif');
    }
  }, [initialMode, latestGif, exportedVideo]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const activeBlob = attachmentKind === 'gif' ? latestGif?.blob ?? null : exportedVideo?.blob ?? null;
  const activeFilename =
    attachmentKind === 'gif'
      ? 'kroma-motion.gif'
      : exportedVideo?.meta.filename ?? `${config.filename}.${detectedMime.ext}`;
  const activeBytes = activeBlob?.size ?? 0;
  const advice = getEmailSizeAdvice(activeBytes);
  const footer = formatTechnicalEmailFooter(clips, recipe, exportedVideo?.meta);

  const handleExport = async () => {
    setIsExporting(true);
    setProgress(2);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const result = await exportGradedVideo({
        clips,
        recipe,
        config,
        videoElements: videoElementsRef.current,
        audioStream,
        signal: ctrl.signal,
        onProgress: setProgress,
      });
      setExportedVideo(result);
      setAttachmentKind('video');
      onToast(`Exported ${result.meta.formatLabel} (${formatBytes(result.meta.sizeBytes)})`);
    } catch (err) {
      if (err instanceof Error && err.message.includes('cancelled')) {
        onToast('Video export cancelled');
      } else {
        onToast('Export failed — try 480p Email Compact');
      }
    } finally {
      setIsExporting(false);
      abortRef.current = null;
    }
  };

  const handleStillGrab = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const { blob, filename } = await grabStillFrame(canvas, 'image/png', 0.96);
      downloadBlob(blob, filename);
      onToast('Saved high-resolution PNG frame');
    } catch {
      onToast('Could not capture frame');
    }
  };

  const handleNativeShare = async () => {
    if (draft.to.trim()) onSaveRecipient(draft.to.trim());
    if (!activeBlob) {
      onToast(attachmentKind === 'gif' ? 'Generate a GIF first' : 'Export the video first');
      return;
    }
    const status = await shareFileNative({
      blob: activeBlob,
      filename: activeFilename,
      title: draft.subject || 'Kroma Motion Video',
      text: `${draft.body}\n\n${draft.includeSpecsFooter ? footer : ''}`.trim(),
    });
    if (status === 'unsupported') {
      downloadBlob(activeBlob, activeFilename);
      onToast('Downloaded file — attach it in Mail or Gmail');
    } else if (status === 'shared') {
      onToast('Opened iOS Share Sheet');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="export-dialog-title"
      className="studio-dialog"
      onClose={onClose}
      {...({ closedby: 'any' } as React.DialogHTMLAttributes<HTMLDialogElement>)}
    >
      <div className="dialog-head">
        <h2 id="export-dialog-title">Export & Email Studio</h2>
        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close export dialog"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body">
        <div className="segmented" role="tablist" aria-label="Export and email tabs">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'export'}
            className={`seg-btn ${tab === 'export' ? 'active' : ''}`}
            onClick={() => setTab('export')}
          >
            Export Video
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'email'}
            className={`seg-btn ${tab === 'email' ? 'active' : ''}`}
            onClick={() => setTab('email')}
          >
            Send via Email
          </button>
        </div>

        {tab === 'export' ? (
          <>
            <div className="field">
              <label htmlFor="exp-name" className="field-label">Filename</label>
              <input
                id="exp-name"
                className="input"
                value={config.filename}
                onChange={(e) => setConfig((c) => ({ ...c, filename: e.target.value }))}
              />
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="exp-res" className="field-label">Resolution Preset</label>
                <select
                  id="exp-res"
                  className="select"
                  value={config.resolution}
                  onChange={(e) => {
                    const res = e.target.value as ExportResolution;
                    setConfig((c) => ({
                      ...c,
                      resolution: res,
                      bitrateMbps: res === '480p' ? 2.2 : res === '720p' ? 5 : 8,
                    }));
                  }}
                >
                  <option value="1080p">HD Master (High)</option>
                  <option value="720p">720p Balanced</option>
                  <option value="480p">480p Email Compact</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="exp-fps" className="field-label">Frame Rate</label>
                <select
                  id="exp-fps"
                  className="select"
                  value={config.fps}
                  onChange={(e) => setConfig((c) => ({ ...c, fps: Number(e.target.value) as ExportFps }))}
                >
                  <option value={24}>24 fps Cinema</option>
                  <option value={30}>30 fps Social</option>
                  <option value={60}>60 fps Smooth</option>
                </select>
              </div>
            </div>

            <label className="check-label">
              <input
                type="checkbox"
                checked={config.includeAudio}
                onChange={(e) => setConfig((c) => ({ ...c, includeAudio: e.target.checked }))}
              />
              <span>Include graded audio mix ({detectedMime.label})</span>
            </label>

            {isExporting ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <progress max={100} value={progress} style={{ width: '100%' }}>
                  {progress}%
                </progress>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-amber)' }}>
                    Rendering {progress}%…
                  </span>
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => abortRef.current?.abort()}>
                    <Square size={12} aria-hidden="true" />
                    <span>Cancel</span>
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn btn-primary" onClick={handleExport}>
                <Download size={15} aria-hidden="true" />
                <span>Render Graded Video</span>
              </button>
            )}

            <button type="button" className="btn" onClick={handleStillGrab}>
              <Camera size={15} aria-hidden="true" />
              <span>Grab Current Frame (PNG)</span>
            </button>

            {exportedVideo && (
              <div className="panel-section" style={{ gap: 8 }}>
                <div className="section-header">
                  <span className="section-title">Ready to Save or Email</span>
                  <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--success)' }}>
                    {exportedVideo.meta.width}×{exportedVideo.meta.height} · {formatBytes(exportedVideo.meta.sizeBytes)}
                  </span>
                </div>
                <div className="grid-2">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => downloadBlob(exportedVideo.blob, exportedVideo.meta.filename)}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>Download File</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      setAttachmentKind('video');
                      setTab('email');
                    }}
                  >
                    <Mail size={14} aria-hidden="true" />
                    <span>Email Video</span>
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="chip-row">
              <button
                type="button"
                className={`chip ${attachmentKind === 'video' ? 'active' : ''}`}
                onClick={() => setAttachmentKind('video')}
              >
                Video Cut {exportedVideo ? `(${formatBytes(exportedVideo.meta.sizeBytes)})` : '(not rendered)'}
              </button>
              <button
                type="button"
                className={`chip ${attachmentKind === 'gif' ? 'active' : ''}`}
                onClick={() => setAttachmentKind('gif')}
              >
                Animated GIF {latestGif ? `(${formatBytes(latestGif.sizeBytes)})` : '(none yet)'}
              </button>
            </div>

            <div className={`status-banner ${advice.status}`}>{advice.message}</div>

            <div className="chip-row">
              {EMAIL_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="chip"
                  onClick={() => setDraft((d) => ({ ...d, subject: tpl.subject, body: tpl.body }))}
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="mail-to" className="field-label">To</label>
                <input
                  id="mail-to"
                  type="email"
                  className="input"
                  placeholder="client@example.com"
                  value={draft.to}
                  onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
                />
              </div>
              <div className="field">
                <label htmlFor="mail-cc" className="field-label">CC</label>
                <input
                  id="mail-cc"
                  type="email"
                  className="input"
                  placeholder="optional"
                  value={draft.cc}
                  onChange={(e) => setDraft((d) => ({ ...d, cc: e.target.value }))}
                />
              </div>
            </div>

            {recentRecipients.length > 0 && (
              <div className="chip-row">
                {recentRecipients.map((addr) => (
                  <button
                    key={addr}
                    type="button"
                    className="chip"
                    onClick={() => setDraft((d) => ({ ...d, to: addr }))}
                  >
                    {addr}
                  </button>
                ))}
              </div>
            )}

            <div className="field">
              <label htmlFor="mail-subj" className="field-label">Subject</label>
              <input
                id="mail-subj"
                className="input"
                value={draft.subject}
                onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
              />
            </div>

            <div className="field">
              <label htmlFor="mail-body" className="field-label">Message</label>
              <textarea
                id="mail-body"
                className="textarea"
                value={draft.body}
                onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
              />
            </div>

            <label className="check-label">
              <input
                type="checkbox"
                checked={draft.includeSpecsFooter}
                onChange={(e) => setDraft((d) => ({ ...d, includeSpecsFooter: e.target.checked }))}
              />
              <span>Append technical edit specs footer</span>
            </label>

            <button type="button" className="btn btn-primary" onClick={handleNativeShare}>
              <Share2 size={15} aria-hidden="true" />
              <span>Attach & Share to Mail / Gmail (iOS)</span>
            </button>

            <div className="grid-2">
              <a
                className="btn btn-sm"
                href={buildMailtoUrl(draft, footer)}
                onClick={() => { if (draft.to.trim()) onSaveRecipient(draft.to.trim()); }}
                style={{ textDecoration: 'none' }}
              >
                <Mail size={14} aria-hidden="true" />
                <span>Apple Mail Draft</span>
              </a>
              <a
                className="btn btn-sm"
                href={buildGmailComposeUrl(draft, footer)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => { if (draft.to.trim()) onSaveRecipient(draft.to.trim()); }}
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={14} aria-hidden="true" />
                <span>Gmail Compose</span>
              </a>
            </div>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                const ok = await copyTextToClipboard(`${draft.subject}\n\n${draft.body}\n\n${footer}`);
                onToast(ok ? 'Copied email message & specs' : 'Copy not permitted');
              }}
            >
              <Copy size={13} aria-hidden="true" />
              <span>Copy Message & Edit Specs</span>
            </button>
          </>
        )}
      </div>
    </dialog>
  );
};
