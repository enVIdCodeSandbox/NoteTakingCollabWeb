'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Search, Settings, X } from 'lucide-react';
import {
  getDefaultKeybinds,
  getDefaultStylusBindings,
  KEYBIND_DEFS,
  normalizeEventCombo,
  STYLUS_ACTION_OPTIONS,
  type KeybindActionId,
  type KeybindCategory,
  type KeybindMap,
} from '../lib/keybinds';
import type { StylusButtonAction, StylusButtonMap } from '../types/canvas';

interface KeybindsModalProps {
  keybinds: KeybindMap;
  onChangeKeybinds: (next: KeybindMap) => void;
  stylusBindings?: StylusButtonMap;
  onChangeStylusBindings?: (next: StylusButtonMap) => void;
  doubleClickEquation?: boolean;
  onChangeDoubleClickEquation?: (enabled: boolean) => void;
  middleClickPan?: boolean;
  onChangeMiddleClickPan?: (enabled: boolean) => void;
  onClose: () => void;
}

const CATEGORIES: ('All' | KeybindCategory)[] = [
  'All',
  'Drawing Tools',
  'Shapes & Annotations',
  'STEM & Modals',
  'Canvas & History',
];

export function KeybindsModal({
  keybinds,
  onChangeKeybinds,
  stylusBindings,
  onChangeStylusBindings,
  doubleClickEquation = true,
  onChangeDoubleClickEquation,
  middleClickPan = false,
  onChangeMiddleClickPan,
  onClose,
}: KeybindsModalProps) {
  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState<'All' | KeybindCategory>('All');
  const [recordingId, setRecordingId] = useState<KeybindActionId | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!recordingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingId(null);
        return;
      }
      const combo = normalizeEventCombo(e);
      if (!combo) return;

      const next: KeybindMap = { ...keybinds };
      const conflict = KEYBIND_DEFS.find(
        (d) => d.id !== recordingId && next[d.id]?.toLowerCase() === combo.toLowerCase()
      );
      if (conflict) {
        next[conflict.id] = '';
        setNotice(`Moved "${combo}" from "${conflict.label}" to "${KEYBIND_DEFS.find((d) => d.id === recordingId)?.label}".`);
      } else {
        setNotice('');
      }
      next[recordingId] = combo;
      onChangeKeybinds(next);
      setRecordingId(null);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingId, keybinds, onChangeKeybinds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return KEYBIND_DEFS.filter((d) => {
      if (activeCat !== 'All' && d.category !== activeCat) return false;
      if (!q) return true;
      const bound = (keybinds[d.id] || '').toLowerCase();
      return d.label.toLowerCase().includes(q) || d.category.toLowerCase().includes(q) || bound.includes(q);
    });
  }, [search, activeCat, keybinds]);

  return (
    <div className="ab-modal-backdrop" onClick={onClose}>
      <div className="ab-modal ab-modal--lg" onClick={(e) => e.stopPropagation()}>
        <div className="ab-modal__header">
          <div>
            <div className="ab-row">
              <Settings size={18} color="#38bdf8" />
              <h2>Settings &amp; Keyboard Shortcuts</h2>
            </div>
            <p>
              Configure canvas behavior, stylus buttons, and keyboard shortcuts. Changes save automatically.
            </p>
          </div>
          <button onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
            <X size={16} />
          </button>
        </div>

        <div className="ab-modal__body">
          {(onChangeDoubleClickEquation || onChangeMiddleClickPan) && (
            <div className="ab-card-box" style={{ marginBottom: 12, borderColor: 'rgba(56, 189, 248, 0.35)' }}>
              {onChangeDoubleClickEquation && (
                <div className="ab-row ab-row--between ab-row--wrap" style={{ gap: 8 }}>
                  <label className="ab-row" style={{ gap: 9, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={doubleClickEquation}
                      onChange={(e) => onChangeDoubleClickEquation(e.target.checked)}
                      style={{ width: 16, height: 16, accentColor: '#38bdf8', cursor: 'pointer' }}
                    />
                    <strong style={{ fontSize: 13.5 }}>Double-click empty canvas to insert equation</strong>
                  </label>
                  <span className="ab-muted" style={{ fontSize: 11.5 }}>
                    Double-clicking existing math or text boxes still edits them.
                  </span>
                </div>
              )}
              {onChangeMiddleClickPan && (
                <div
                  className="ab-row ab-row--between ab-row--wrap"
                  style={{
                    gap: 8,
                    marginTop: onChangeDoubleClickEquation ? 10 : 0,
                    paddingTop: onChangeDoubleClickEquation ? 10 : 0,
                    borderTop: onChangeDoubleClickEquation ? '1px solid rgba(148, 163, 184, 0.16)' : undefined,
                  }}
                >
                  <label className="ab-row" style={{ gap: 9, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={middleClickPan}
                      onChange={(e) => onChangeMiddleClickPan(e.target.checked)}
                      style={{ width: 16, height: 16, accentColor: '#38bdf8', cursor: 'pointer' }}
                    />
                    <strong style={{ fontSize: 13.5 }}>Middle-click drag to pan / scroll canvas</strong>
                  </label>
                  <span className="ab-muted" style={{ fontSize: 11.5 }}>
                    Off by default to prevent accidental page scrolling when middle-clicking.
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="ab-row ab-row--between ab-row--wrap" style={{ gap: 10 }}>
            <div className="ab-keybinds-search">
              <Search size={14} color="#94a3b8" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter functions or keys..."
                aria-label="Filter keybinds"
              />
            </div>
            <div className="ab-chip-list">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCat(cat)}
                  className={`ab-chip ${activeCat === cat ? 'is-active' : ''}`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {notice && (
            <div className="ab-card-box" style={{ borderColor: 'rgba(56, 189, 248, 0.45)', fontSize: 12, color: '#bae6fd' }}>
              {notice}
            </div>
          )}

          <div className="ab-keybinds-list">
            {filtered.map((def) => {
              const current = keybinds[def.id] || '';
              const isRecording = recordingId === def.id;
              const isCustomized = current !== def.defaultCombo;
              return (
                <div key={def.id} className="ab-keybinds-row">
                  <div className="ab-keybinds-row__info">
                    <span className="ab-keybinds-row__label">{def.label}</span>
                    <span className="ab-muted">
                      {def.category}
                      {isCustomized ? ` · Default: ${def.defaultCombo || 'None'}` : ''}
                    </span>
                  </div>
                  <div className="ab-row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      aria-label={`Change keybind for ${def.label}`}
                      onClick={() => setRecordingId(isRecording ? null : def.id)}
                      className={`ab-keybind-pill ${isRecording ? 'is-recording' : ''} ${!current ? 'is-unbound' : ''}`}
                    >
                      {isRecording ? 'Press keys… (Esc)' : current || 'Unbound'}
                    </button>
                    {current && (
                      <button
                        type="button"
                        title={`Clear shortcut for ${def.label}`}
                        aria-label={`Clear keybind for ${def.label}`}
                        onClick={() => {
                          setRecordingId(null);
                          onChangeKeybinds({ ...keybinds, [def.id]: '' });
                        }}
                        className="ab-btn ab-btn--ghost ab-btn--icon"
                        style={{ width: 26, height: 26 }}
                      >
                        <X size={13} />
                      </button>
                    )}
                    {isCustomized && (
                      <button
                        type="button"
                        title={`Reset to default (${def.defaultCombo})`}
                        aria-label={`Reset keybind for ${def.label}`}
                        onClick={() => {
                          setRecordingId(null);
                          onChangeKeybinds({ ...keybinds, [def.id]: def.defaultCombo });
                        }}
                        className="ab-btn ab-btn--secondary ab-btn--icon"
                        style={{ width: 26, height: 26 }}
                      >
                        <RotateCcw size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="ab-muted" style={{ padding: 16, textAlign: 'center' }}>
                No matching actions found.
              </div>
            )}
          </div>

          {stylusBindings && onChangeStylusBindings && (
            <div className="ab-card-box" style={{ marginTop: 12 }}>
              <div className="ab-row ab-row--between">
                <strong style={{ fontSize: 13 }}>Drawing Pen / Stylus Barrel Buttons (Hold to Switch)</strong>
                <span className="ab-muted" style={{ fontSize: 11 }}>
                  Press &amp; hold barrel button on pen to switch modes temporarily; release to return.
                </span>
              </div>
              <div className="ab-grid-3" style={{ marginTop: 8 }}>
                {(
                  [
                    { key: 'barrel1', label: 'Lower Barrel (Right-Click)' },
                    { key: 'barrel2', label: 'Upper Barrel (Middle-Click)' },
                    { key: 'eraserEnd', label: 'Stylus Tail Eraser' },
                  ] as const
                ).map((item) => (
                  <label key={item.key}>
                    <span className="ab-label">{item.label}</span>
                    <select
                      value={stylusBindings[item.key]}
                      onChange={(e) =>
                        onChangeStylusBindings({
                          ...stylusBindings,
                          [item.key]: e.target.value as StylusButtonAction,
                        })
                      }
                      className="ab-select"
                    >
                      {STYLUS_ACTION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="ab-modal__footer ab-modal__footer--between">
          <button
            type="button"
            onClick={() => {
              setRecordingId(null);
              setNotice('All keybinds reset to defaults.');
              onChangeKeybinds(getDefaultKeybinds());
              onChangeStylusBindings?.(getDefaultStylusBindings());
              onChangeDoubleClickEquation?.(true);
              onChangeMiddleClickPan?.(false);
            }}
            className="ab-btn ab-btn--secondary"
          >
            <RotateCcw size={14} /> Reset All Defaults
          </button>
          <button type="button" onClick={onClose} className="ab-btn ab-btn--primary">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
