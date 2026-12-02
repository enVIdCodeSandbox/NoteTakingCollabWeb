'use client';

import React from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Plus,
  Trash2,
  Layers,
  FileUp,
  LayoutGrid,
  ArrowLeftRight,
  Infinity as InfinityIcon,
} from 'lucide-react';
import {
  STANDARD_PAGE_SIZES,
  type CanvasMode,
  type Layer,
  type PageSizePreset,
  type PaperTemplate,
} from '../types/canvas';

interface LayersPanelProps {
  layers: Layer[];
  activeLayerId: string;
  onSelectLayer: (id: string) => void;
  onUpdateLayers: (layers: Layer[]) => void;
  template: PaperTemplate;
  onChangeTemplate: (t: PaperTemplate) => void;
  mode: CanvasMode;
  onChangeMode: (m: CanvasMode) => void;
  pageSizePreset: PageSizePreset;
  pageWidthIn: number;
  pageHeightIn: number;
  infinitePages: boolean;
  seamlessExport: boolean;
  onChangePageSetup: (patch: {
    pageSizePreset?: PageSizePreset;
    pageWidthIn?: number;
    pageHeightIn?: number;
    pageWidth?: number;
    pageHeight?: number;
    infinitePages?: boolean;
    seamlessExport?: boolean;
  }) => void;
  pageCount: number;
  onAddPages: (delta: number) => void;
  onImportPdfClick: () => void;
}

const TEMPLATES: { id: PaperTemplate; label: string }[] = [
  { id: 'dark-grid', label: 'Dark Grid' },
  { id: 'dark-dots', label: 'Dark Dots' },
  { id: 'dark-blank', label: 'Dark Blank' },
  { id: 'chalkboard', label: 'Chalkboard' },
  { id: 'isometric', label: 'Isometric 3D' },
  { id: 'light-grid', label: 'Light Grid' },
  { id: 'light-lined', label: 'Lined Paper' },
  { id: 'light-cornell', label: 'Cornell Notes' },
  { id: 'light-dots', label: 'Dot Grid' },
  { id: 'light-blank', label: 'Whiteboard' },
];

export function LayersPanel({
  layers,
  activeLayerId,
  onSelectLayer,
  onUpdateLayers,
  template,
  onChangeTemplate,
  mode,
  onChangeMode,
  pageSizePreset,
  pageWidthIn,
  pageHeightIn,
  infinitePages,
  seamlessExport,
  onChangePageSetup,
  pageCount,
  onAddPages,
  onImportPdfClick,
}: LayersPanelProps) {
  const addLayer = () => {
    const next: Layer = {
      id: `layer-${Date.now().toString(36)}`,
      name: `Layer ${layers.length + 1}`,
      visible: true,
      locked: false,
      opacity: 1,
    };
    onUpdateLayers([...layers, next]);
    onSelectLayer(next.id);
  };

  const toggleProp = (id: string, key: 'visible' | 'locked') => {
    onUpdateLayers(layers.map((l) => (l.id === id ? { ...l, [key]: !l[key] } : l)));
  };

  const setOpacity = (id: string, opacity: number) => {
    onUpdateLayers(layers.map((l) => (l.id === id ? { ...l, opacity } : l)));
  };

  const deleteLayer = (id: string) => {
    if (layers.length <= 1) return;
    const remaining = layers.filter((l) => l.id !== id);
    onUpdateLayers(remaining);
    if (activeLayerId === id) onSelectLayer(remaining[0].id);
  };

  const handlePresetChange = (preset: PageSizePreset) => {
    if (preset === 'custom') {
      onChangePageSetup({ pageSizePreset: 'custom' });
      return;
    }
    const spec = STANDARD_PAGE_SIZES[preset];
    onChangePageSetup({
      pageSizePreset: preset,
      pageWidthIn: spec.widthIn,
      pageHeightIn: spec.heightIn,
      pageWidth: Math.round(spec.widthIn * 96),
      pageHeight: Math.round(spec.heightIn * 96),
    });
  };

  const handleCustomDims = (wIn: number, hIn: number) => {
    const cw = Math.max(1, Math.min(60, wIn || 8.5));
    const ch = Math.max(1, Math.min(60, hIn || 11));
    onChangePageSetup({
      pageSizePreset: 'custom',
      pageWidthIn: cw,
      pageHeightIn: ch,
      pageWidth: Math.round(cw * 96),
      pageHeight: Math.round(ch * 96),
    });
  };

  return (
    <aside className="ab-layers-panel">
      <div className="ab-layers-panel__section">
        <div className="ab-layers-panel__heading">
          <span>
            <LayoutGrid size={14} color="#38bdf8" /> Page Setup & PDF
          </span>
        </div>

        <div className="ab-segmented">
          <button
            className={mode === 'infinite' ? 'is-active' : ''}
            onClick={() => onChangeMode('infinite')}
          >
            Infinite Canvas
          </button>
          <button
            className={mode === 'paged' ? 'is-active' : ''}
            onClick={() => onChangeMode('paged')}
          >
            Paged ({infinitePages ? '∞' : pageCount})
          </button>
        </div>

        <div className="ab-layers-panel__box">
          <div className="ab-row ab-row--between">
            <span style={{ fontSize: 11.5, fontWeight: 600 }}>PDF / Page Size</span>
            <button
              title="Swap Portrait / Landscape"
              onClick={() => handleCustomDims(pageHeightIn, pageWidthIn)}
              className="ab-btn ab-btn--secondary ab-btn--sm"
            >
              <ArrowLeftRight size={12} /> Swap
            </button>
          </div>

          <select
            value={pageSizePreset}
            onChange={(e) => handlePresetChange(e.target.value as PageSizePreset)}
            className="ab-select"
            style={{ padding: '6px 9px', fontSize: 12 }}
          >
            {Object.entries(STANDARD_PAGE_SIZES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
            <option value="custom">Custom Size (inches)</option>
          </select>

          <div className="ab-grid-2">
            <label>
              <span className="ab-label" style={{ fontSize: 10.5, marginBottom: 3 }}>Width (in)</span>
              <input
                type="number"
                step="0.25"
                min={1}
                max={60}
                value={pageWidthIn}
                onChange={(e) => handleCustomDims(Number(e.target.value), pageHeightIn)}
                className="ab-input ab-mono"
                style={{ padding: '5px 8px', fontSize: 12 }}
              />
            </label>
            <label>
              <span className="ab-label" style={{ fontSize: 10.5, marginBottom: 3 }}>Height (in)</span>
              <input
                type="number"
                step="0.25"
                min={1}
                max={60}
                value={pageHeightIn}
                onChange={(e) => handleCustomDims(pageWidthIn, Number(e.target.value))}
                className="ab-input ab-mono"
                style={{ padding: '5px 8px', fontSize: 12 }}
              />
            </label>
          </div>

          <label className="ab-row ab-row--between" style={{ fontSize: 11.5, cursor: 'pointer' }}>
            <span className="ab-row" style={{ gap: 5 }}>
              <InfinityIcon size={13} color="#38bdf8" /> Infinite Pages (auto-expand)
            </span>
            <input
              type="checkbox"
              checked={infinitePages}
              onChange={(e) => onChangePageSetup({ infinitePages: e.target.checked })}
            />
          </label>

          <label className="ab-row ab-row--between" style={{ fontSize: 11.5, cursor: 'pointer' }}>
            <span>Seamless (no page borders)</span>
            <input
              type="checkbox"
              checked={seamlessExport}
              onChange={(e) => onChangePageSetup({ seamlessExport: e.target.checked })}
            />
          </label>
        </div>

        {mode === 'paged' && (
          <div className="ab-grid-2">
            <button onClick={() => onAddPages(1)} className="ab-btn ab-btn--secondary ab-btn--sm">
              +1 Page
            </button>
            <button onClick={() => onAddPages(10)} className="ab-btn ab-btn--secondary ab-btn--sm">
              +10 Pages
            </button>
          </div>
        )}

        <div className="ab-layers-panel__tpl-grid">
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              onClick={() => onChangeTemplate(t.id)}
              className={template === t.id ? 'is-active' : ''}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button onClick={onImportPdfClick} className="ab-btn ab-btn--soft-amber ab-btn--full" style={{ padding: '8px 12px', fontSize: 12 }}>
          <FileUp size={14} /> Import PDF for Annotation
        </button>
      </div>

      <div className="ab-layers-panel__section">
        <div className="ab-layers-panel__heading">
          <span>
            <Layers size={14} color="#a78bfa" /> Layers
          </span>
          <button onClick={addLayer} title="New Layer" className="ab-btn ab-btn--secondary ab-btn--icon" style={{ width: 26, height: 26 }}>
            <Plus size={14} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {[...layers].reverse().map((layer) => {
            const active = layer.id === activeLayerId;
            return (
              <div
                key={layer.id}
                onClick={() => onSelectLayer(layer.id)}
                className={`ab-layers-panel__layer-item ${active ? 'is-active' : ''}`}
              >
                <div className="ab-row ab-row--between">
                  <span className="ab-truncate" style={{ fontSize: 12, fontWeight: 600 }}>{layer.name}</span>
                  <div className="ab-row" style={{ gap: 2 }} onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => toggleProp(layer.id, 'visible')}
                      className="ab-btn ab-btn--ghost ab-btn--icon"
                      style={{ width: 24, height: 24 }}
                    >
                      {layer.visible ? <Eye size={13} /> : <EyeOff size={13} color="#475569" />}
                    </button>
                    <button
                      onClick={() => toggleProp(layer.id, 'locked')}
                      className="ab-btn ab-btn--ghost ab-btn--icon"
                      style={{ width: 24, height: 24 }}
                    >
                      {layer.locked ? <Lock size={13} color="#fbbf24" /> : <Unlock size={13} />}
                    </button>
                    {layers.length > 1 && (
                      <button
                        onClick={() => deleteLayer(layer.id)}
                        className="ab-btn ab-btn--danger ab-btn--icon"
                        style={{ width: 24, height: 24 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="ab-row" onClick={(e) => e.stopPropagation()}>
                  <span className="ab-mono ab-muted" style={{ width: 32, fontSize: 10.5 }}>
                    {Math.round(layer.opacity * 100)}%
                  </span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={layer.opacity}
                    onChange={(e) => setOpacity(layer.id, Number(e.target.value))}
                    style={{ flex: 1, accentColor: '#38bdf8' }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
