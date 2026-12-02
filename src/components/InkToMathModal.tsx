'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Wand2, Sparkles, Check, ArrowDownToLine, Replace, Lightbulb, Loader2 } from 'lucide-react';
import {
  autoFormatLatex,
  getLatexRecommendations,
  renderLatexToHtml,
  type LatexSnippet,
} from '../lib/latex';
import type { InkMathCandidate } from '../lib/inkToMath';

export interface InkRecognitionApiResult {
  latex: string;
  candidates: InkMathCandidate[];
  provider: string;
  configuredAiProvider: string | null;
}

interface InkToMathModalProps {
  strokeCount: number;
  initialResult: InkRecognitionApiResult | null;
  loading: boolean;
  previewImageUrl: string;
  onReplaceInk: (latex: string, color: string, fontSize: number) => void;
  onKeepInkInsertBelow: (latex: string, color: string, fontSize: number) => void;
  onClose: () => void;
}

export function InkToMathModal({
  strokeCount,
  initialResult,
  loading,
  previewImageUrl,
  onReplaceInk,
  onKeepInkInsertBelow,
  onClose,
}: InkToMathModalProps) {
  const [raw, setRaw] = useState(initialResult?.latex || '');
  const [editedByUser, setEditedByUser] = useState(false);
  const [autoFmt, setAutoFmt] = useState(false);
  const [color, setColor] = useState('#f1f5f9');
  const [fontSize, setFontSize] = useState(22);
  const [cursorPos, setCursorPos] = useState(0);
  const [dismissedToken, setDismissedToken] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Sync server AI response when it arrives, unless user already started editing manually
  useEffect(() => {
    if (initialResult?.latex && !editedByUser) {
      setRaw(initialResult.latex);
      setCursorPos(initialResult.latex.length);
    }
  }, [initialResult, editedByUser]);

  const currentTokenInfo = useMemo(() => {
    const before = raw.slice(0, cursorPos);
    const match = before.match(/([\\a-zA-Z0-9_]+)$/);
    if (!match) return { token: '', start: cursorPos };
    return { token: match[1], start: cursorPos - match[1].length };
  }, [raw, cursorPos]);

  const recommendations = useMemo(() => {
    if (!currentTokenInfo.token || currentTokenInfo.token === dismissedToken) return [];
    return getLatexRecommendations(currentTokenInfo.token, 5);
  }, [currentTokenInfo.token, dismissedToken]);

  const formatted = useMemo(() => (autoFmt ? autoFormatLatex(raw) : raw), [raw, autoFmt]);
  const rendered = useMemo(() => renderLatexToHtml(formatted, true), [formatted]);

  const acceptRecommendation = (rec: LatexSnippet) => {
    const before = raw.slice(0, currentTokenInfo.start);
    const after = raw.slice(cursorPos);
    const next = `${before}${rec.latex}${after}`;
    const nextPos = before.length + rec.latex.length;
    setEditedByUser(true);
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

  const candidates = initialResult?.candidates || [];

  return (
    <div className="ab-modal-backdrop" onClick={onClose}>
      <div className="ab-modal ab-modal--lg" onClick={(e) => e.stopPropagation()}>
        <div className="ab-modal__header">
          <div>
            <div className="ab-row">
              <Wand2 size={17} color="#38bdf8" />
              <h2>Convert Handwritten Ink to LaTeX</h2>
              <span className="ab-badge ab-badge--sky">
                {loading ? (
                  <>
                    <Loader2 size={11} className="ab-spin" /> Analyzing…
                  </>
                ) : (
                  initialResult?.provider || 'Offline Math Engine'
                )}
              </span>
            </div>
            <p>
              Interpreting {strokeCount} handwritten stroke(s) into crisp KaTeX. Pick a candidate match or refine the LaTeX below.
            </p>
          </div>
          <button onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
            <X size={16} />
          </button>
        </div>

        <div className="ab-modal__body">
          <div className="ab-ink-modal__compare">
            <div className="ab-ink-modal__preview-card">
              <span className="ab-label">Handwritten Ink</span>
              <div className="ab-ink-modal__img-wrap">
                {previewImageUrl ? (
                  <img src={previewImageUrl} alt="Selected handwritten ink" />
                ) : (
                  <span className="ab-muted">No ink preview</span>
                )}
              </div>
            </div>

            <div className="ab-ink-modal__preview-card">
              <span className="ab-label">Typeset KaTeX Card Preview</span>
              <div className="ab-math-preview" style={{ minHeight: 112 }}>
                <div style={{ color, fontSize: `${fontSize}px` }} dangerouslySetInnerHTML={{ __html: rendered.html }} />
              </div>
            </div>
          </div>

          {candidates.length > 0 && (
            <div>
              <span className="ab-label">Interpreted Matches (Click to Switch)</span>
              <div className="ab-ink-modal__candidates">
                {candidates.map((cand, idx) => {
                  const isActive = formatted.replace(/\s+/g, '') === cand.latex.replace(/\s+/g, '');
                  return (
                    <button
                      key={`${cand.label}-${idx}`}
                      type="button"
                      onClick={() => {
                        setEditedByUser(true);
                        setRaw(cand.latex);
                        setCursorPos(cand.latex.length);
                      }}
                      className={`ab-ink-modal__cand-btn ${isActive ? 'is-active' : ''}`}
                    >
                      <span className="ab-ink-modal__cand-title">{cand.label}</span>
                      <span
                        className="ab-ink-modal__cand-math"
                        dangerouslySetInnerHTML={{ __html: renderLatexToHtml(cand.latex, false).html }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="ab-row ab-row--between ab-row--wrap">
              <span className="ab-label" style={{ marginBottom: 0 }}>Edit LaTeX Source</span>
              <div className="ab-row" style={{ gap: 12, fontSize: 12 }}>
                <label className="ab-row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={autoFmt} onChange={(e) => setAutoFmt(e.target.checked)} />
                  <Sparkles size={13} color="#fbbf24" />
                  Auto-Format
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
              rows={2}
              value={raw}
              onKeyDown={handleKeyDown}
              onClick={(e) => setCursorPos(e.currentTarget.selectionStart)}
              onKeyUp={(e) => setCursorPos(e.currentTarget.selectionStart)}
              onChange={(e) => {
                setEditedByUser(true);
                setRaw(e.target.value);
                setCursorPos(e.target.selectionStart);
                setSelectedIdx(0);
                setDismissedToken('');
              }}
              className="ab-textarea"
            />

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

          {!initialResult?.configuredAiProvider && (
            <div className="ab-card-box" style={{ fontSize: 11.5, color: '#94a3b8' }}>
              <span>
                Running with built-in <strong>Offline Geometric + STEM Recognizer</strong>. Want arbitrary Vision AI OCR?
                Set <code>GEMINI_API_KEY</code>, <code>OPENAI_API_KEY</code>, <code>OLLAMA_URL</code>, or{' '}
                <code>MATHPIX_APP_ID</code>/<code>MATHPIX_APP_KEY</code> in your environment or Docker Compose.
              </span>
            </div>
          )}
        </div>

        <div className="ab-modal__footer ab-modal__footer--between">
          <button type="button" onClick={onClose} className="ab-btn ab-btn--ghost">
            Cancel
          </button>
          <div className="ab-row" style={{ gap: 8 }}>
            <button
              type="button"
              disabled={!formatted.trim()}
              onClick={() => onKeepInkInsertBelow(formatted, color, fontSize)}
              className="ab-btn ab-btn--secondary"
            >
              <ArrowDownToLine size={14} /> Keep Ink &amp; Place Below
            </button>
            <button
              type="button"
              disabled={!formatted.trim()}
              onClick={() => onReplaceInk(formatted, color, fontSize)}
              className="ab-btn ab-btn--primary"
            >
              <Replace size={14} /> <Check size={14} /> Replace Handwritten Ink
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
