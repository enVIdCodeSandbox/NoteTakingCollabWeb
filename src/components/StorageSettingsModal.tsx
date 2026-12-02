'use client';

import React, { useEffect, useState } from 'react';
import { FolderCog, X, Check, HardDrive, RotateCcw, FileText, Film, Image as ImageIcon, Cpu } from 'lucide-react';
import { api, type StorageSettingsResponse } from '../lib/api';

interface StorageSettingsModalProps {
  onClose: () => void;
}

export function StorageSettingsModal({ onClose }: StorageSettingsModalProps) {
  const [info, setInfo] = useState<StorageSettingsResponse | null>(null);
  const [customPath, setCustomPath] = useState('');
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const res = await api.getStorageSettings();
      setInfo(res);
      setCustomPath(res.customStorageDir || '');
    } catch (err: any) {
      setStatus({ type: 'err', msg: err?.message || 'Failed to load storage settings' });
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (pathToSave: string) => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await api.updateStorageSettings(pathToSave);
      setCustomPath(res.customStorageDir);
      setStatus({ type: 'ok', msg: `Active storage folder set to: ${res.activeDir}` });
      await load();
    } catch (err: any) {
      setStatus({ type: 'err', msg: err?.message || 'Failed to update storage folder' });
    } finally {
      setSaving(false);
    }
  };

  const formatBytes = (b: number) => {
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  };

  const iconFor = (cat: string) => {
    if (cat === 'image') return <ImageIcon size={14} color="#38bdf8" />;
    if (cat === 'video') return <Film size={14} color="#fbbf24" />;
    if (cat === 'model') return <Cpu size={14} color="#a78bfa" />;
    return <FileText size={14} color="#34d399" />;
  };

  return (
    <div className="ab-modal-backdrop">
      <div className="ab-modal ab-modal--lg">
        <div className="ab-modal__header">
          <div className="ab-row" style={{ gap: 10 }}>
            <FolderCog size={20} color="#38bdf8" />
            <div>
              <h2>Media, Video & Model Storage Location</h2>
              <p>
                Pasted images, videos, simulation models, and attachments are stored as original files with original filenames.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
            <X size={16} />
          </button>
        </div>

        <div className="ab-modal__body">
          <div className="ab-card-box">
            <div className="ab-row ab-row--between">
              <span className="ab-row" style={{ fontSize: 12, fontWeight: 600 }}>
                <HardDrive size={14} color="#38bdf8" /> Current Active Directory
              </span>
              <span className="ab-badge">
                {info?.customStorageDir ? 'Custom Path' : 'Docker / Internal Default'}
              </span>
            </div>
            <div className="ab-input ab-mono" style={{ color: '#6ee7b7', fontSize: 12, wordBreak: 'break-all' }}>
              {info?.activeDir || 'Loading...'}
            </div>
            <div className="ab-muted" style={{ fontSize: 11.5 }}>
              Docker / Server Default (<code className="ab-mono">MEDIA_STORAGE_DIR</code>):{' '}
              <code className="ab-mono">{info?.defaultMediaDir}</code>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label className="ab-label" style={{ marginBottom: 0 }}>
              Custom Filesystem Directory (leave blank to use internal / Docker default)
            </label>
            <div className="ab-row">
              <input
                value={customPath}
                onChange={(e) => setCustomPath(e.target.value)}
                placeholder="e.g. D:\TeachingMedia or /data/media/physics"
                className="ab-input ab-mono"
                style={{ flex: 1 }}
              />
              <button onClick={() => handleSave(customPath)} disabled={saving} className="ab-btn ab-btn--primary">
                <Check size={14} /> Save
              </button>
              <button
                onClick={() => handleSave('')}
                disabled={saving}
                title="Reset to internal / Docker default"
                className="ab-btn ab-btn--secondary ab-btn--icon"
              >
                <RotateCcw size={14} />
              </button>
            </div>
            {status && (
              <div className={`ab-alert ${status.type === 'ok' ? 'ab-alert--ok' : 'ab-alert--err'}`}>
                {status.msg}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="ab-label" style={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Recently Stored Original Files ({info?.files.length || 0})
            </div>
            <div className="ab-list" style={{ maxHeight: 220, overflowY: 'auto' }}>
              {!info?.files.length ? (
                <div className="ab-muted" style={{ padding: 16, textAlign: 'center' }}>
                  No images, videos, or saved models uploaded yet. Paste (Ctrl+V) any image/video or save a model!
                </div>
              ) : (
                info.files.map((f) => (
                  <div key={f.id} className="ab-list__row">
                    <div className="ab-row" style={{ minWidth: 0 }}>
                      {iconFor(f.category)}
                      <div style={{ minWidth: 0 }}>
                        <div className="ab-truncate" style={{ fontWeight: 600 }}>{f.saved_filename}</div>
                        <div className="ab-muted ab-mono ab-truncate" style={{ fontSize: 10.5 }}>{f.storage_dir}</div>
                      </div>
                    </div>
                    <span className="ab-muted ab-mono" style={{ flexShrink: 0 }}>{formatBytes(f.size_bytes)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
