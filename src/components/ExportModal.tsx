'use client';

import React, { useState } from 'react';
import { X, Download, Film, FileImage, FileText, FileCode, Camera } from 'lucide-react';
import {
  STANDARD_PAGE_SIZES,
  type DesmosObject,
  type NotebookDocument,
  type PageSizePreset,
} from '../types/canvas';
import {
  exportSimulationVideo,
  exportStaticDocument,
  type StaticExportFormat,
} from '../lib/exporter';

interface ExportModalProps {
  doc: NotebookDocument;
  liveSimStates: React.MutableRefObject<Map<string, any>>;
  capturing?: boolean;
  onPrepareAutoSnapshots?: (missingIds: string[]) => Promise<Record<string, string>>;
  onConsumeManualSnapshots?: (manualIds: string[]) => void;
  onClose: () => void;
}

export function ExportModal({
  doc,
  liveSimStates,
  capturing = false,
  onPrepareAutoSnapshots,
  onConsumeManualSnapshots,
  onClose,
}: ExportModalProps) {
  const [tab, setTab] = useState<'paused' | 'video'>('paused');
  const [scale, setScale] = useState(2);
  const [includeBg, setIncludeBg] = useState(true);
  const [seamless, setSeamless] = useState(doc.seamlessExport ?? false);
  const [pagePreset, setPagePreset] = useState<PageSizePreset>(doc.pageSizePreset || 'letter');
  const [pageWIn, setPageWIn] = useState(doc.pageWidthIn ?? 8.5);
  const [pageHIn, setPageHIn] = useState(doc.pageHeightIn ?? 11);
  const [busy, setBusy] = useState(false);

  const [durationSec, setDurationSec] = useState(8);
  const [fps, setFps] = useState(30);
  const [videoScale, setVideoScale] = useState(1);
  const [progress, setProgress] = useState(0);

  const simCount = doc.objects.filter((o) => o.type === 'simulation').length;
  const desmosObjs = doc.objects.filter((o): o is DesmosObject => o.type === 'desmos');
  const manualSnapIds = desmosObjs.filter((d) => Boolean(d.snapshotDataUrl)).map((d) => d.id);
  const autoSnapIds = desmosObjs.filter((d) => !d.snapshotDataUrl).map((d) => d.id);

  const handleStaticExport = async (fmt: StaticExportFormat) => {
    setBusy(true);
    try {
      const isVisualExport = fmt === 'pdf' || fmt === 'png' || fmt === 'jpeg' || fmt === 'webp';
      let ephemeralDesmosSnapshots: Record<string, string> | undefined;
      if (isVisualExport && autoSnapIds.length > 0 && onPrepareAutoSnapshots) {
        try {
          ephemeralDesmosSnapshots = await onPrepareAutoSnapshots(autoSnapIds);
        } catch {
          // If tab capture is cancelled or unsupported, export continues with fallback rendering
        }
      }

      await exportStaticDocument(doc, fmt, {
        scale,
        includeBg,
        seamless,
        pageWidthIn: pageWIn,
        pageHeightIn: pageHIn,
        liveSimStates: liveSimStates.current,
        ephemeralDesmosSnapshots,
      });

      if (isVisualExport && manualSnapIds.length > 0 && onConsumeManualSnapshots) {
        onConsumeManualSnapshots(manualSnapIds);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVideoExport = async () => {
    setBusy(true);
    setProgress(0);
    try {
      await exportSimulationVideo(doc, {
        durationSec,
        fps,
        scale: videoScale,
        resetToZero: true,
        onProgress: setProgress,
      });
    } finally {
      setBusy(false);
    }
  };

  const staticFormats: { id: StaticExportFormat; label: string; desc: string; icon: React.ReactNode }[] = [
    { id: 'png', label: 'PNG Image', desc: 'Lossless high-DPI snapshot', icon: <FileImage size={16} color="#38bdf8" /> },
    { id: 'pdf', label: 'PDF Document', desc: 'Print & share ready PDF', icon: <FileText size={16} color="#fb7185" /> },
    { id: 'svg', label: 'SVG Vector', desc: 'Scalable vector strokes', icon: <FileCode size={16} color="#34d399" /> },
    { id: 'jpeg', label: 'JPEG Image', desc: 'Compact photo format', icon: <FileImage size={16} color="#fbbf24" /> },
    { id: 'webp', label: 'WebP Image', desc: 'Modern web image', icon: <FileImage size={16} color="#22d3ee" /> },
    { id: 'markdown', label: 'Markdown (.md)', desc: 'Text + $$LaTeX$$ equations', icon: <FileText size={16} color="#a78bfa" /> },
    { id: 'html', label: 'Standalone HTML', desc: 'Self-contained web page', icon: <FileCode size={16} color="#818cf8" /> },
    { id: 'json', label: 'Axiom JSON', desc: 'Full lossless backup', icon: <FileCode size={16} color="#cbd5e1" /> },
  ];

  return (
    <div className={capturing ? 'ab-modal-backdrop is-capturing-hide' : 'ab-modal-backdrop'}>
      <div className="ab-modal">
        <div className="ab-modal__header">
          <div>
            <h2>Export Notebook</h2>
            <p>
              Images/PDF capture the current paused state; Video runs all simulations for your chosen duration.
            </p>
          </div>
          <button onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
            <X size={16} />
          </button>
        </div>

        <div className="ab-modal__body">
          <div className="ab-segmented">
            <button onClick={() => setTab('paused')} className={tab === 'paused' ? 'is-active' : ''}>
              Paused Snapshot (PNG / PDF / SVG / MD / HTML)
            </button>
            <button onClick={() => setTab('video')} className={tab === 'video' ? 'is-active-violet' : ''}>
              <Film size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
              Video (Run Models)
            </button>
          </div>

          {tab === 'paused' ? (
            <>
              <div className="ab-card-box" style={{ fontSize: 12 }}>
                <div className="ab-row ab-row--between ab-row--wrap">
                  <label className="ab-row" style={{ cursor: 'pointer' }}>
                    <input type="checkbox" checked={includeBg} onChange={(e) => setIncludeBg(e.target.checked)} />
                    Paper background
                  </label>
                  <label className="ab-row" style={{ cursor: 'pointer' }}>
                    <input type="checkbox" checked={seamless} onChange={(e) => setSeamless(e.target.checked)} />
                    Seamless (no page borders)
                  </label>
                  <div className="ab-row" style={{ gap: 4 }}>
                    <span className="ab-muted">DPI:</span>
                    {[1, 2, 3].map((s) => (
                      <button
                        key={s}
                        onClick={() => setScale(s)}
                        className={`ab-chip ab-mono ${scale === s ? 'is-active' : ''}`}
                        style={{ padding: '3px 8px', fontSize: 11 }}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="ab-row ab-row--wrap" style={{ borderTop: '1px solid rgba(148,163,184,0.16)', paddingTop: 10 }}>
                  <span className="ab-muted" style={{ whiteSpace: 'nowrap' }}>PDF Page Size:</span>
                  <select
                    value={pagePreset}
                    onChange={(e) => {
                      const p = e.target.value as PageSizePreset;
                      setPagePreset(p);
                      if (p !== 'custom') {
                        setPageWIn(STANDARD_PAGE_SIZES[p].widthIn);
                        setPageHIn(STANDARD_PAGE_SIZES[p].heightIn);
                      }
                    }}
                    className="ab-select"
                    style={{ flex: '1 1 170px', minWidth: 165, padding: '5px 8px', fontSize: 12 }}
                  >
                    {Object.entries(STANDARD_PAGE_SIZES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                    <option value="custom">Custom (in)</option>
                  </select>
                  <input
                    type="number"
                    step="0.25"
                    min={1}
                    value={pageWIn}
                    onChange={(e) => {
                      setPagePreset('custom');
                      setPageWIn(Number(e.target.value) || 8.5);
                    }}
                    title="Width (inches)"
                    className="ab-input ab-mono"
                    style={{ width: 64, padding: '5px 7px', fontSize: 12 }}
                  />
                  <input
                    type="number"
                    step="0.25"
                    min={1}
                    value={pageHIn}
                    onChange={(e) => {
                      setPagePreset('custom');
                      setPageHIn(Number(e.target.value) || 11);
                    }}
                    title="Height (inches)"
                    className="ab-input ab-mono"
                    style={{ width: 64, padding: '5px 7px', fontSize: 12 }}
                  />
                </div>
              </div>

              {desmosObjs.length > 0 && (
                <div className="ab-card-box" style={{ padding: '8px 12px', fontSize: 11.5 }}>
                  <div className="ab-row ab-row--between ab-row--wrap" style={{ gap: 8 }}>
                    <div className="ab-row" style={{ gap: 6 }}>
                      <Camera size={14} color="#34d399" />
                      <span>
                        <strong>Desmos Views ({desmosObjs.length}):</strong>{' '}
                        {manualSnapIds.length > 0
                          ? `${manualSnapIds.length} manual Snap queued (one-time use); ${autoSnapIds.length} will auto-snap live on export.`
                          : 'Auto-snaps all live Desmos graphs right when you export.'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <div className="ab-grid-2">
                {staticFormats.map((f) => (
                  <button
                    key={f.id}
                    disabled={busy}
                    onClick={() => handleStaticExport(f.id)}
                    className="ab-tile-btn"
                    style={{ flexDirection: 'row', alignItems: 'center' }}
                  >
                    <div className="ab-row">
                      {f.icon}
                      <div>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fff' }}>{f.label}</div>
                        <div className="ab-muted" style={{ fontSize: 11 }}>{f.desc}</div>
                      </div>
                    </div>
                    <Download size={14} color="#64748b" />
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="ab-card-box">
                <div className="ab-row ab-row--between" style={{ fontSize: 12.5 }}>
                  <span className="ab-muted">Active Simulations on Canvas</span>
                  <span className="ab-badge ab-badge--violet">
                    {simCount} model{simCount === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="ab-grid-3">
                  <label>
                    <span className="ab-label">Duration (sec)</span>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={durationSec}
                      onChange={(e) => setDurationSec(Math.max(1, Number(e.target.value) || 5))}
                      className="ab-input ab-mono"
                    />
                  </label>
                  <label>
                    <span className="ab-label">Frame Rate</span>
                    <select value={fps} onChange={(e) => setFps(Number(e.target.value))} className="ab-select">
                      <option value={24}>24 FPS</option>
                      <option value={30}>30 FPS</option>
                      <option value={60}>60 FPS</option>
                    </select>
                  </label>
                  <label>
                    <span className="ab-label">Resolution Scale</span>
                    <select
                      value={videoScale}
                      onChange={(e) => setVideoScale(Number(e.target.value))}
                      className="ab-select"
                    >
                      <option value={1}>1x (Fast)</option>
                      <option value={1.5}>1.5x (HD)</option>
                      <option value={2}>2x (Sharp)</option>
                    </select>
                  </label>
                </div>
              </div>

              {busy && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="ab-row ab-row--between" style={{ fontSize: 12 }}>
                    <span>Running simulations & encoding video...</span>
                    <span className="ab-mono">{progress}%</span>
                  </div>
                  <div className="ab-progress">
                    <div className="ab-progress__bar" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              )}

              <button disabled={busy} onClick={handleVideoExport} className="ab-btn ab-btn--violet ab-btn--full">
                <Film size={16} />
                {busy ? `Recording (${progress}%)...` : `Run Models & Export ${durationSec}s Video`}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
