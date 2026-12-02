'use client';

import React, { useMemo, useRef, useState } from 'react';
import { X, Sparkles, Check, Lightbulb, Keyboard } from 'lucide-react';
import {
  autoFormatLatex,
  DESMOS_SPECIAL_SYMBOLS,
  formatDesmosInput,
  getLatexRecommendations,
  LATEX_CATEGORIES,
  renderLatexToHtml,
  type LatexSnippet,
} from '../lib/latex';

interface MathEditorModalProps {
  initialLatex?: string;
  initialColor?: string;
  initialFontSize?: number;
  onSave: (latex: string, color: string, fontSize: number) => void;
  onClose: () => void;
}

export function MathEditorModal({
  initialLatex = '',
  initialColor = '#f1f5f9',
  initialFontSize = 22,
  onSave,
  onClose,
}: MathEditorModalProps) {
  const [raw, setRaw] = useState(initialLatex);
  const [desmosMode, setDesmosMode] = useState(true);
  const [color, setColor] = useState(initialColor);
  const [fontSize, setFontSize] = useState(initialFontSize);
  const [cursorPos, setCursorPos] = useState(initialLatex.length);
  const [dismissedToken, setDismissedToken] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [showSymbolPad, setShowSymbolPad] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const categories = Object.keys(LATEX_CATEGORIES);
  const [activeCat, setActiveCat] = useState(categories[0]);

  const currentTokenInfo = useMemo(() => {
    const before = raw.slice(0, cursorPos);
    const match = before.match(/([\\a-zA-Z0-9_]+)$/);
    if (!match) return { token: '', start: cursorPos };
    return { token: match[1], start: cursorPos - match[1].length };
  }, [raw, cursorPos]);

  const recommendations = useMemo(() => {
    if (!currentTokenInfo.token || currentTokenInfo.token === dismissedToken) return [];
    return getLatexRecommendations(currentTokenInfo.token, 6);
  }, [currentTokenInfo.token, dismissedToken]);

  const rendered = useMemo(
    () => renderLatexToHtml(raw || String.raw`\text{Start typing an equation...}`, true),
    [raw]
  );

  const insertAtCursor = (snippet: string, cursorOffset = 0) => {
    const pos = textareaRef.current?.selectionStart ?? cursorPos;
    const end = textareaRef.current?.selectionEnd ?? pos;
    const before = raw.slice(0, pos);
    const after = raw.slice(end);
    const next = `${before}${snippet}${after}`;
    const nextPos = Math.max(0, before.length + snippet.length + cursorOffset);
    setRaw(next);
    setCursorPos(nextPos);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const acceptRecommendation = (rec: LatexSnippet) => {
    const before = raw.slice(0, currentTokenInfo.start);
    const after = raw.slice(cursorPos);
    const next = `${before}${rec.latex}${after}`;
    const nextPos = before.length + rec.latex.length;
    setRaw(next);
    setCursorPos(nextPos);
    setSelectedIdx(0);
    setDismissedToken('');
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      const finalLatex = desmosMode ? autoFormatLatex(raw) : raw;
      if (finalLatex.trim()) onSave(finalLatex, color, fontSize);
      return;
    }
    if (recommendations.length === 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => (i + 1) % recommendations.length);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => (i - 1 + recommendations.length) % recommendations.length);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      acceptRecommendation(recommendations[selectedIdx] || recommendations[0]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDismissedToken(currentTokenInfo.token);
    }
  };

  return (
    <div className="ab-modal-backdrop" onClick={onClose}>
      <div className="ab-modal ab-modal--lg" onClick={(e) => e.stopPropagation()}>
        <div className="ab-modal__header">
          <div>
            <h2>Equation Box (Desmos-Style Formatter)</h2>
            <p>
              Type naturally (<code>1/2</code> → fraction, <code>sqrt</code>, <code>alpha</code>, <code>theta</code>,{' '}
              <code>integral</code>, <code>x^2</code>). Press <strong>Tab</strong> for full topics or click the corner{' '}
              <strong>Symbols</strong> button.
            </p>
          </div>
          <button onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
            <X size={16} />
          </button>
        </div>

        <div className="ab-modal__body">
          <div className="ab-math-preview">
            <div style={{ color, fontSize: `${fontSize}px` }} dangerouslySetInnerHTML={{ __html: rendered.html }} />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, position: 'relative' }}>
            <div className="ab-row ab-row--between ab-row--wrap">
              <span className="ab-label" style={{ marginBottom: 0 }}>Expression Input</span>
              <div className="ab-row" style={{ gap: 12, fontSize: 12 }}>
                <label className="ab-row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={desmosMode} onChange={(e) => setDesmosMode(e.target.checked)} />
                  <Sparkles size={13} color="#fbbf24" />
                  Desmos Auto-Format
                </label>
                <label className="ab-row" style={{ gap: 6 }}>
                  <span className="ab-muted">Size</span>
                  <input
                    type="number"
                    min={12}
                    max={48}
                    value={fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value) || 22)}
                    className="ab-input ab-mono"
                    style={{ width: 62, padding: '3px 7px', fontSize: 12 }}
                  />
                </label>
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  style={{ width: 26, height: 26, background: 'transparent', border: 'none', cursor: 'pointer' }}
                />
              </div>
            </div>

            <div className="ab-desmos-input-wrap">
              <textarea
                ref={textareaRef}
                autoFocus
                rows={2}
                value={raw}
                onKeyDown={handleKeyDown}
                onClick={(e) => setCursorPos(e.currentTarget.selectionStart)}
                onKeyUp={(e) => setCursorPos(e.currentTarget.selectionStart)}
                onChange={(e) => {
                  const val = e.target.value;
                  const pos = e.currentTarget.selectionStart ?? val.length;
                  setSelectedIdx(0);
                  setDismissedToken('');
                  if (desmosMode) {
                    const res = formatDesmosInput(val, pos);
                    setRaw(res.value);
                    setCursorPos(res.cursor);
                    requestAnimationFrame(() => {
                      if (textareaRef.current) {
                        textareaRef.current.setSelectionRange(res.cursor, res.cursor);
                      }
                    });
                  } else {
                    setRaw(val);
                    setCursorPos(pos);
                  }
                }}
                placeholder="Type an equation like 2x^2 + 1, 1/2, cos(theta), sqrt x, or stokes..."
                className="ab-textarea"
                style={{ paddingRight: 105 }}
              />
              <button
                type="button"
                onClick={() => setShowSymbolPad((v) => !v)}
                className={`ab-btn ab-btn--sm ab-desmos-corner-btn ${showSymbolPad ? 'ab-btn--primary' : 'ab-btn--secondary'}`}
                title="Insert special math & physics symbols"
              >
                <Keyboard size={13} /> Symbols
              </button>
            </div>

            {showSymbolPad && (
              <div className="ab-symbol-pad">
                {DESMOS_SPECIAL_SYMBOLS.map((sym) => (
                  <button
                    key={sym.label}
                    type="button"
                    onClick={() => insertAtCursor(sym.insert, sym.cursorOffset ?? 0)}
                    className="ab-symbol-pad__btn"
                    title={sym.latex}
                  >
                    <span dangerouslySetInnerHTML={{ __html: renderLatexToHtml(sym.latex, false).html }} />
                  </button>
                ))}
              </div>
            )}

            {recommendations.length > 0 && (
              <div className="ab-recommender">
                <div className="ab-row ab-row--between" style={{ fontSize: 11.5 }}>
                  <span className="ab-row" style={{ color: '#7dd3fc', fontWeight: 600 }}>
                    <Lightbulb size={14} color="#fbbf24" />
                    Replace <code>{currentTokenInfo.token}</code> with:
                  </span>
                  <button
                    type="button"
                    onClick={() => setDismissedToken(currentTokenInfo.token)}
                    className="ab-btn ab-btn--ghost ab-btn--sm"
                  >
                    Ignore (Esc)
                  </button>
                </div>
                <div className="ab-row ab-row--wrap" style={{ gap: 6 }}>
                  {recommendations.map((rec, idx) => (
                    <button
                      key={rec.label + idx}
                      type="button"
                      onClick={() => acceptRecommendation(rec)}
                      className={`ab-recommender__item ${idx === selectedIdx ? 'is-active' : ''}`}
                    >
                      <span style={{ color: '#7dd3fc', fontWeight: 600, fontSize: 11 }}>{rec.label}</span>
                      <span dangerouslySetInnerHTML={{ __html: renderLatexToHtml(rec.preview, false).html }} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="ab-chip-list">
              {categories.map((cat) => (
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
            <div className="ab-grid-3">
              {LATEX_CATEGORIES[activeCat].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => insertAtCursor(item.latex)}
                  className="ab-tile-btn"
                  style={{ padding: 10 }}
                >
                  <span className="ab-muted" style={{ fontSize: 11, fontWeight: 600 }}>{item.label}</span>
                  <div
                    style={{ fontSize: 12, color: '#f1f5f9', overflow: 'hidden' }}
                    dangerouslySetInnerHTML={{ __html: renderLatexToHtml(item.preview, false).html }}
                  />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="ab-modal__footer">
          <button type="button" onClick={onClose} className="ab-btn ab-btn--ghost">
            Cancel
          </button>
          <button
            type="button"
            disabled={!raw.trim()}
            onClick={() => onSave(desmosMode ? autoFormatLatex(raw) : raw, color, fontSize)}
            className="ab-btn ab-btn--primary"
          >
            <Check size={15} /> Insert Equation
          </button>
        </div>
      </div>
    </div>
  );
}
