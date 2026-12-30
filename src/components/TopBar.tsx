import React, { useRef } from 'react';
import {
  Camera,
  FolderPlus,
  Info,
  Mail,
  Redo2,
  RotateCcw,
  Undo2,
} from 'lucide-react';

interface TopBarProps {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onImportFiles: (files: FileList) => void;
  onOpenCamera: () => void;
  onOpenInspector: () => void;
  onOpenExport: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onReset,
  onImportFiles,
  onOpenCamera,
  onOpenInspector,
  onOpenExport,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);

  return (
    <header className="topbar">
      <div className="topbar-brand">
        <img src="./icons/icon-192.png" alt="Kroma Motion icon" />
        <div className="brand-title-wrap">
          <h1 className="brand-title">Kroma Motion</h1>
          <span className="brand-subtitle">Cinema Video Suite</span>
        </div>
      </div>

      <div className="topbar-actions" role="toolbar" aria-label="Studio actions">
        <input
          ref={fileRef}
          type="file"
          accept="video/*"
          multiple
          className="visually-hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onImportFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo"
        >
          <Undo2 size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-icon btn-ghost hide-xs"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo"
        >
          <Redo2 size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-icon btn-ghost hide-xs"
          onClick={onReset}
          aria-label="Reset edits"
          title="Reset all edits"
        >
          <RotateCcw size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          onClick={() => fileRef.current?.click()}
          aria-label="Import video clip"
          title="Import video from iPhone"
        >
          <FolderPlus size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          onClick={onOpenCamera}
          aria-label="Record video"
          title="Record from camera"
        >
          <Camera size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          onClick={onOpenInspector}
          aria-label="Clip library and scopes"
          title="Media library & scopes"
        >
          <Info size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={onOpenExport}
          aria-label="Export video and email"
        >
          <Mail size={15} aria-hidden="true" />
          <span>Share</span>
        </button>
      </div>
    </header>
  );
};
