'use client';

import React, { useMemo, useRef, useState } from 'react';
import { X, Sparkles, Check, Lightbulb } from 'lucide-react';
import {
  autoFormatLatex,
  expandMathKeywords,
  getLatexRecommendations,
  LATEX_CATEGORIES,
  renderLatexToHtml,
  type LatexSnippet,
} from '../lib/latex';
import { InteractiveMathBoxes } from './InteractiveMathBoxes';

interface MathEditorModalProps {
  initialLatex?: string;
  initialColor?: string;
  initialFontSize?: number;
  onSave: (latex: string, color: string, fontSize: number) => void;
  onClose: () => void;
}

export function MathEditorModal({
  initialLatex = String.raw`\int_{0}^{\infty} e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}`,
  initialColor = '#f1f5f9',
  initialFontSize = 22,
  onSave,
  onClose,
}: MathEditorModalProps) {
  const [raw, setRaw] = useState(initialLatex);
  const [autoFmt, setAutoFmt] = useState(true);
  const [color, setColor] = useState(initialColor);
  const [fontSize, setFontSize] = useState(initialFontSize);
  const [cursorPos, setCursorPos] = useState(initialLatex.length);
  const [dismissedToken, setDismissedToken] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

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

  const formatted = useMemo(() => (autoFmt ? expandMathKeywords(raw, false) : raw), [raw, autoFmt]);
  const rendered = useMemo(() => renderLatexToHtml(formatted, true), [formatted]);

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

  const insertSnippet = (snippet: string) => {
    const before = raw.slice(0, cursorPos);
    const after = raw.slice(cursorPos);
    const spacer = before.trim().length > 0 && !before.endsWith(' ') ? ' ' : '';
    const next = `${before}${spacer}${snippet}${after}`;
    const nextPos = before.length + spacer.length + snippet.length;
    setRaw(next);
    setCursorPos(nextPos);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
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
    <div className="ab-modal-backdrop">
      <div className="ab-modal ab-modal--lg">
        <div className="ab-modal__header">
          <div>
            <h2>LaTeX Equation & Smart Symbol Recommender</h2>
            <p>
              Type any symbol or topic (e.g. <code>integral, matrix, schrodinger, maxwell, eigen, gibbs, alpha</code>) for live suggestions. Press <strong>Tab</strong> to accept or <strong>Esc</strong> to ignore.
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

          <InteractiveMathBoxes
            latex={raw}
            onChange={(nextLatex) => {
              setRaw(nextLatex);
              setCursorPos(nextLatex.length);
            }}
            autoConvertKeywords={autoFmt}
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="ab-row ab-row--between ab-row--wrap">
              <span className="ab-label" style={{ marginBottom: 0 }}>LaTeX / Symbol Input</span>
              <div className="ab-row" style={{ gap: 12, fontSize: 12 }}>
                <label className="ab-row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={autoFmt} onChange={(e) => setAutoFmt(e.target.checked)} />
                  <Sparkles size={13} color="#fbbf24" />
                  Auto-Convert Keywords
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

            <textarea
              ref={textareaRef}
              rows={3}
              value={raw}
              onKeyDown={handleKeyDown}
              onClick={(e) => setCursorPos(e.currentTarget.selectionStart)}
              onKeyUp={(e) => setCursorPos(e.currentTarget.selectionStart)}
              onChange={(e) => {
                const nextRaw = autoFmt ? expandMathKeywords(e.target.value, false) : e.target.value;
                setRaw(nextRaw);
                setCursorPos(Math.min(nextRaw.length, e.target.selectionStart));
                setSelectedIdx(0);
                setDismissedToken('');
              }}
              onBlur={(e) => {
                if (!autoFmt) return;
                const finalized = autoFormatLatex(e.target.value);
                if (finalized !== raw) {
                  setRaw(finalized);
                  setCursorPos(finalized.length);
                }
              }}
              placeholder="Type a symbol or topic name like: schrodinger, integral, matrix, eigen, alpha..."
              className="ab-textarea"
            />

            {recommendations.length > 0 && (
              <div className="ab-recommender">
                <div className="ab-row ab-row--between" style={{ fontSize: 11.5 }}>
                  <span className="ab-row" style={{ color: '#7dd3fc', fontWeight: 600 }}>
                    <Lightbulb size={14} color="#fbbf24" />
                    Replace <code style={{ padding: '1px 5px', borderRadius: 4, background: '#1e293b', color: '#fff' }}>{currentTokenInfo.token}</code> with:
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
                  onClick={() => insertSnippet(item.latex)}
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
            onClick={() => onSave(autoFmt ? autoFormatLatex(raw) : raw, color, fontSize)}
            className="ab-btn ab-btn--primary"
          >
            <Check size={15} /> Insert Equation
          </button>
        </div>
      </div>
    </div>
  );
}
