import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Circle, RefreshCw, Square, Upload, X } from 'lucide-react';
import { pickSupportedVideoMimeType } from '../engine/videoExporter';
import { useDialogLightDismiss } from './dialogUtils';

interface CameraRecordDialogProps {
  open: boolean;
  onClose: () => void;
  onRecordedFile: (file: File) => void;
  onToast: (msg: string) => void;
}

export const CameraRecordDialog: React.FC<CameraRecordDialogProps> = ({
  open,
  onClose,
  onRecordedFile,
  onToast,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const nativeInputRef = useRef<HTMLInputElement | null>(null);
  useDialogLightDismiss(dialogRef);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsRecording(false);
  }, []);

  const startCamera = useCallback(async (facing: 'environment' | 'user') => {
    stopStream();
    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Live browser camera is unavailable here. Use the iPhone Camera button below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setErrorMsg('Camera permission was denied or no camera was detected. Use native capture instead.');
    }
  }, [stopStream]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      startCamera(facingMode);
    } else if (!open && dialog.open) {
      stopStream();
      dialog.close();
    }
  }, [open, facingMode, startCamera, stopStream]);

  useEffect(() => {
    if (!isRecording) return;
    const start = Date.now();
    const timer = window.setInterval(() => setElapsed((Date.now() - start) / 1000), 100);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const toggleRecording = () => {
    if (isRecording) {
      recorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    const stream = streamRef.current;
    if (!stream) return;
    const mime = pickSupportedVideoMimeType();
    chunksRef.current = [];
    const rec = new MediaRecorder(stream, {
      mimeType: MediaRecorder.isTypeSupported(mime.mimeType) ? mime.mimeType : undefined,
    });
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mime.mimeType || 'video/webm' });
      const file = new File([blob], `camera-take-${Date.now()}.${mime.ext}`, { type: blob.type });
      onRecordedFile(file);
      onToast('Recorded take added to timeline');
      dialogRef.current?.close();
    };
    recorderRef.current = rec;
    setElapsed(0);
    rec.start(150);
    setIsRecording(true);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="camera-dialog-title"
      className="studio-dialog"
      onClose={() => {
        stopStream();
        onClose();
      }}
      {...({ closedby: 'any' } as React.DialogHTMLAttributes<HTMLDialogElement>)}
    >
      <div className="dialog-head">
        <h2 id="camera-dialog-title">Cinema Camera Capture</h2>
        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close camera dialog"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body">
        {errorMsg ? (
          <div className="status-banner warning">{errorMsg}</div>
        ) : (
          <video ref={videoRef} playsInline muted className="camera-preview" />
        )}

        <div className="grid-2">
          <button
            type="button"
            className={`btn ${isRecording ? 'btn-danger' : 'btn-primary'}`}
            onClick={toggleRecording}
            disabled={!streamRef.current}
          >
            {isRecording ? <Square size={14} aria-hidden="true" /> : <Circle size={14} fill="currentColor" aria-hidden="true" />}
            <span>{isRecording ? `Stop (${elapsed.toFixed(1)}s)` : 'Start Recording'}</span>
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
            disabled={isRecording}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>Flip Camera</span>
          </button>
        </div>

        <input
          ref={nativeInputRef}
          type="file"
          accept="video/*"
          capture="environment"
          className="visually-hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              onRecordedFile(f);
              dialogRef.current?.close();
            }
            e.target.value = '';
          }}
        />
        <button type="button" className="btn btn-ghost" onClick={() => nativeInputRef.current?.click()}>
          <Upload size={15} aria-hidden="true" />
          <span>Use Native iPhone Camera / Library</span>
        </button>
      </div>
    </dialog>
  );
};
