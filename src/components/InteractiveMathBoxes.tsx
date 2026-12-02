'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { Plus, Minus, X, Eraser } from 'lucide-react';
import { expandMathKeywords } from '../lib/latex';
import {
  INTERACTIVE_SLOT_TEMPLATES,
  parseLatexToNodes,
  serializeLatexNodes,
  type LatexSlotNode,
  type SlotTemplateDef,
} from '../lib/latexSlots';

interface InteractiveMathBoxesProps {
  latex: string;
  onChange: (nextLatex: string) => void;
  autoConvertKeywords: boolean;
}

function SlotInput({
  value,
  placeholder,
  className = '',
  minCols = 2,
  ariaLabel,
  autoConvertKeywords,
  onChangeVal,
  onMatrixNav,
}: {
  value: string;
  placeholder?: string;
  className?: string;
  minCols?: number;
  ariaLabel: string;
  autoConvertKeywords: boolean;
  onChangeVal: (val: string) => void;
  onMatrixNav?: (dir: 'up' | 'down') => void;
}) {
  const chWidth = Math.max(minCols, Math.min(28, (value || placeholder || '').length + 1.4));
  return (
    <input
      type="text"
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      data-slot-input="true"
      onChange={(e) => {
        const v = autoConvertKeywords ? expandMathKeywords(e.target.value, false) : e.target.value;
        onChangeVal(v);
      }}
      onBlur={(e) => {
        if (!autoConvertKeywords) return;
        const expanded = expandMathKeywords(e.target.value, true);
        if (expanded !== value) onChangeVal(expanded);
      }}
      onKeyDown={(e) => {
        if (onMatrixNav && e.key === 'ArrowUp') {
          e.preventDefault();
          onMatrixNav('up');
        } else if (onMatrixNav && (e.key === 'ArrowDown' || e.key === 'Enter')) {
          e.preventDefault();
          onMatrixNav('down');
        }
      }}
      style={{ width: `${chWidth}ch` }}
      className={`ab-slot-input ${className}`}
    />
  );
}

const BIGOP_GLYPH: Record<string, string> = {
  '\\int': '∫',
  '\\iint': '∬',
  '\\iiint': '∭',
  '\\oint': '∮',
  '\\sum': '∑',
  '\\prod': '∏',
};

export function InteractiveMathBoxes({
  latex,
  onChange,
  autoConvertKeywords,
}: InteractiveMathBoxesProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trailingTextRef = useRef<HTMLInputElement | null>(null);
  const pendingFocusEndIdxRef = useRef<number | null>(null);
  const nodes = useMemo(() => parseLatexToNodes(latex), [latex]);

  // Keep a small append slot at end if there isn't a trailing text box
  const hasTrailingText = nodes.length > 0 && nodes[nodes.length - 1].kind === 'text';

  const commitNodes = (nextNodes: LatexSlotNode[]) => {
    onChange(serializeLatexNodes(nextNodes));
  };

  const updateNodeAt = (idx: number, updater: (n: LatexSlotNode) => LatexSlotNode) => {
    const next = nodes.map((n, i) => (i === idx ? updater(n) : n));
    commitNodes(next);
  };

  const removeNodeAt = (idx: number) => {
    const next = nodes.filter((_, i) => i !== idx);
    commitNodes(next);
  };

  const focusNodeIndexSoon = (targetNodeIdx: number) => {
    requestAnimationFrame(() => {
      if (!containerRef.current) return;
      const nodeEl = containerRef.current.querySelector(`[data-slot-node="${targetNodeIdx}"]`);
      const firstInput = nodeEl?.querySelector('input[data-slot-input="true"]') as HTMLInputElement | null;
      if (firstInput) {
        firstInput.focus();
        firstInput.select();
      }
    });
  };

  const handleInsertTemplate = (tpl: SlotTemplateDef) => {
    const inserted = tpl.createNodes();
    const trimmed = nodes.filter((n) => !(n.kind === 'text' && !n.value.trim()));
    const insertStartIdx = trimmed.length;
    commitNodes([...trimmed, ...inserted]);
    focusNodeIndexSoon(insertStartIdx);
  };

  useEffect(() => {
    if (pendingFocusEndIdxRef.current !== null && containerRef.current) {
      const idx = pendingFocusEndIdxRef.current;
      pendingFocusEndIdxRef.current = null;
      const input = containerRef.current.querySelector(
        `[data-slot-node="${idx}"] input[data-slot-input="true"]`
      ) as HTMLInputElement | null;
      if (input) {
        input.focus();
        const len = input.value.length;
        input.setSelectionRange(len, len);
      }
    }
  }, [nodes.length]);

  return (
    <div className="ab-slot-editor">
      <div className="ab-slot-editor__toolbar">
        <span className="ab-slot-editor__hint">Type straight into any box (Tab jumps next · keywords convert to symbols):</span>
        <div className="ab-slot-editor__templates">
          {INTERACTIVE_SLOT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => handleInsertTemplate(tpl)}
              className="ab-slot-tpl-btn"
              title={`Insert ${tpl.label} interactive boxes`}
            >
              <span>+ {tpl.label}</span>
            </button>
          ))}
          {latex.trim().length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                requestAnimationFrame(() => trailingTextRef.current?.focus());
              }}
              className="ab-slot-tpl-btn ab-slot-tpl-btn--clear"
              title="Clear equation"
            >
              <Eraser size={11} /> Clear
            </button>
          )}
        </div>
      </div>

      <div ref={containerRef} className="ab-slot-canvas">
        {nodes.map((node, idx) => {
          if (node.kind === 'text') {
            return (
              <div key={`${node.id}-${idx}`} data-slot-node={idx} className="ab-slot-wrap">
                <SlotInput
                  value={node.value}
                  placeholder="expr"
                  ariaLabel={`Math expression segment ${idx + 1}`}
                  autoConvertKeywords={autoConvertKeywords}
                  minCols={3}
                  className="ab-slot-input--inline"
                  onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, value: v }))}
                />
              </div>
            );
          }

          if (node.kind === 'sup') {
            return (
              <div key={`${node.id}-${idx}`} data-slot-node={idx} className="ab-slot-node ab-slot-sup">
                <SlotInput
                  value={node.body}
                  placeholder="exp"
                  ariaLabel="Exponent / Superscript"
                  autoConvertKeywords={autoConvertKeywords}
                  minCols={2}
                  className="ab-slot-input--mini"
                  onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, body: v }))}
                />
                <button
                  type="button"
                  onClick={() => removeNodeAt(idx)}
                  className="ab-slot-node__rm"
                  title="Remove exponent"
                >
                  <X size={10} />
                </button>
              </div>
            );
          }

          if (node.kind === 'sub') {
            return (
              <div key={`${node.id}-${idx}`} data-slot-node={idx} className="ab-slot-node ab-slot-sub">
                <SlotInput
                  value={node.body}
                  placeholder="sub"
                  ariaLabel="Subscript"
                  autoConvertKeywords={autoConvertKeywords}
                  minCols={2}
                  className="ab-slot-input--mini"
                  onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, body: v }))}
                />
                <button
                  type="button"
                  onClick={() => removeNodeAt(idx)}
                  className="ab-slot-node__rm"
                  title="Remove subscript"
                >
                  <X size={10} />
                </button>
              </div>
            );
          }

          if (node.kind === 'frac') {
            const isDeriv =
              (/^(d|\\partial)/.test(node.num.trim()) && /^(d|\\partial)/.test(node.den.trim()));
            return (
              <div key={`${node.id}-${idx}`} data-slot-node={idx} className="ab-slot-node ab-slot-frac">
                {isDeriv && <span className="ab-slot-node__tag">Derivative</span>}
                <SlotInput
                  value={node.num}
                  placeholder="num"
                  ariaLabel="Fraction numerator"
                  autoConvertKeywords={autoConvertKeywords}
                  minCols={3}
                  className="ab-slot-input--centered"
                  onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, num: v }))}
                />
                <div className="ab-slot-frac__bar" />
                <SlotInput
                  value={node.den}
                  placeholder="den"
                  ariaLabel="Fraction denominator"
                  autoConvertKeywords={autoConvertKeywords}
                  minCols={3}
                  className="ab-slot-input--centered"
                  onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, den: v }))}
                />
                <button
                  type="button"
                  onClick={() => removeNodeAt(idx)}
                  className="ab-slot-node__rm"
                  title="Remove fraction"
                >
                  <X size={10} />
                </button>
              </div>
            );
          }

          if (node.kind === 'matrix') {
            const leftDelim =
              node.env === 'pmatrix'
                ? '('
                : node.env === 'vmatrix'
                  ? '|'
                  : node.env === 'cases'
                    ? '{'
                    : node.env === 'matrix'
                      ? ''
                      : '[';
            const rightDelim =
              node.env === 'pmatrix'
                ? ')'
                : node.env === 'vmatrix'
                  ? '|'
                  : node.env === 'cases' || node.env === 'matrix'
                    ? ''
                    : ']';
            const cols = node.rows[0]?.length || 2;
            const navigateMatrix = (rIdx: number, cIdx: number, dir: 'up' | 'down') => {
              const targetR = dir === 'up' ? rIdx - 1 : rIdx + 1;
              if (targetR < 0 || targetR >= node.rows.length) return;
              const nodeEl = containerRef.current?.querySelector(`[data-slot-node="${idx}"]`);
              const target = nodeEl?.querySelector(
                `[data-mat-cell="${targetR}-${cIdx}"] input`
              ) as HTMLInputElement | null;
              target?.focus();
            };

            return (
              <div key={`${node.id}-${idx}`} data-slot-node={idx} className="ab-slot-node ab-slot-matrix">
                <div className="ab-slot-matrix__controls">
                  <button
                    type="button"
                    title="Add matrix row"
                    onClick={() =>
                      updateNodeAt(idx, () => ({
                        ...node,
                        rows: [...node.rows, Array(cols).fill('0')],
                      }))
                    }
                  >
                    <Plus size={10} />R
                  </button>
                  {node.rows.length > 1 && (
                    <button
                      type="button"
                      title="Remove last row"
                      onClick={() =>
                        updateNodeAt(idx, () => ({
                          ...node,
                          rows: node.rows.slice(0, -1),
                        }))
                      }
                    >
                      <Minus size={10} />R
                    </button>
                  )}
                  {node.env !== 'cases' && (
                    <>
                      <button
                        type="button"
                        title="Add matrix column"
                        onClick={() =>
                          updateNodeAt(idx, () => ({
                            ...node,
                            rows: node.rows.map((r) => [...r, '0']),
                          }))
                        }
                      >
                        <Plus size={10} />C
                      </button>
                      {cols > 1 && (
                        <button
                          type="button"
                          title="Remove last column"
                          onClick={() =>
                            updateNodeAt(idx, () => ({
                              ...node,
                              rows: node.rows.map((r) => r.slice(0, -1)),
                            }))
                          }
                        >
                          <Minus size={10} />C
                        </button>
                      )}
                    </>
                  )}
                </div>

                <div className="ab-slot-matrix__body">
                  {leftDelim && <span className="ab-slot-matrix__delim">{leftDelim}</span>}
                  <div
                    className="ab-slot-matrix__grid"
                    style={{ gridTemplateColumns: `repeat(${cols}, minmax(34px, auto))` }}
                  >
                    {node.rows.map((row, rIdx) =>
                      row.map((cell, cIdx) => (
                        <div key={`${rIdx}-${cIdx}`} data-mat-cell={`${rIdx}-${cIdx}`}>
                          <SlotInput
                            value={cell}
                            placeholder="0"
                            ariaLabel={`Matrix row ${rIdx + 1} column ${cIdx + 1}`}
                            autoConvertKeywords={autoConvertKeywords}
                            minCols={3}
                            className="ab-slot-input--centered ab-slot-input--cell"
                            onMatrixNav={(dir) => navigateMatrix(rIdx, cIdx, dir)}
                            onChangeVal={(v) =>
                              updateNodeAt(idx, () => ({
                                ...node,
                                rows: node.rows.map((rr, ri) =>
                                  ri === rIdx ? rr.map((cc, ci) => (ci === cIdx ? v : cc)) : rr
                                ),
                              }))
                            }
                          />
                        </div>
                      ))
                    )}
                  </div>
                  {rightDelim && <span className="ab-slot-matrix__delim">{rightDelim}</span>}
                </div>

                <button
                  type="button"
                  onClick={() => removeNodeAt(idx)}
                  className="ab-slot-node__rm"
                  title="Remove matrix"
                >
                  <X size={10} />
                </button>
              </div>
            );
          }

          if (node.kind === 'bigop') {
            return (
              <div key={`${node.id}-${idx}`} data-slot-node={idx} className="ab-slot-node ab-slot-bigop">
                <SlotInput
                  value={node.upper}
                  placeholder="top"
                  ariaLabel={`${node.op} upper bound`}
                  autoConvertKeywords={autoConvertKeywords}
                  minCols={2}
                  className="ab-slot-input--mini ab-slot-input--centered"
                  onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, upper: v }))}
                />
                <span className="ab-slot-bigop__glyph">{BIGOP_GLYPH[node.op] || '∫'}</span>
                <SlotInput
                  value={node.lower}
                  placeholder="sub"
                  ariaLabel={`${node.op} lower bound`}
                  autoConvertKeywords={autoConvertKeywords}
                  minCols={2}
                  className="ab-slot-input--mini ab-slot-input--centered"
                  onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, lower: v }))}
                />
                <button
                  type="button"
                  onClick={() => removeNodeAt(idx)}
                  className="ab-slot-node__rm"
                  title="Remove operator"
                >
                  <X size={10} />
                </button>
              </div>
            );
          }

          if (node.kind === 'lim') {
            return (
              <div key={`${node.id}-${idx}`} data-slot-node={idx} className="ab-slot-node ab-slot-lim">
                <span className="ab-slot-lim__word">lim</span>
                <SlotInput
                  value={node.sub}
                  placeholder="x -> inf"
                  ariaLabel="Limit target"
                  autoConvertKeywords={autoConvertKeywords}
                  minCols={5}
                  className="ab-slot-input--mini ab-slot-input--centered"
                  onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, sub: v }))}
                />
                <button
                  type="button"
                  onClick={() => removeNodeAt(idx)}
                  className="ab-slot-node__rm"
                  title="Remove limit"
                >
                  <X size={10} />
                </button>
              </div>
            );
          }

          if (node.kind === 'sqrt') {
            return (
              <div key={`${node.id}-${idx}`} data-slot-node={idx} className="ab-slot-node ab-slot-sqrt">
                {node.index ? (
                  <SlotInput
                    value={node.index}
                    placeholder="n"
                    ariaLabel="Root index"
                    autoConvertKeywords={autoConvertKeywords}
                    minCols={2}
                    className="ab-slot-input--mini"
                    onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, index: v }))}
                  />
                ) : null}
                <span className="ab-slot-sqrt__glyph">√</span>
                <div className="ab-slot-sqrt__body">
                  <SlotInput
                    value={node.body}
                    placeholder="x"
                    ariaLabel="Square root radicand"
                    autoConvertKeywords={autoConvertKeywords}
                    minCols={3}
                    onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, body: v }))}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeNodeAt(idx)}
                  className="ab-slot-node__rm"
                  title="Remove root"
                >
                  <X size={10} />
                </button>
              </div>
            );
          }

          if (node.kind === 'accent') {
            const mark = node.cmd === '\\vec' ? '→' : node.cmd === '\\hat' ? '^' : '¯';
            return (
              <div key={`${node.id}-${idx}`} data-slot-node={idx} className="ab-slot-node ab-slot-accent">
                <span className="ab-slot-accent__mark">{mark}</span>
                <SlotInput
                  value={node.body}
                  placeholder="v"
                  ariaLabel="Accented symbol"
                  autoConvertKeywords={autoConvertKeywords}
                  minCols={2}
                  className="ab-slot-input--centered"
                  onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, body: v }))}
                />
                <button
                  type="button"
                  onClick={() => removeNodeAt(idx)}
                  className="ab-slot-node__rm"
                  title="Remove accent"
                >
                  <X size={10} />
                </button>
              </div>
            );
          }

          if (node.kind === 'paren') {
            return (
              <div key={`${node.id}-${idx}`} data-slot-node={idx} className="ab-slot-node ab-slot-paren">
                <span className="ab-slot-paren__delim">(</span>
                <SlotInput
                  value={node.inner}
                  placeholder="f(x)"
                  ariaLabel="Parenthesized expression"
                  autoConvertKeywords={autoConvertKeywords}
                  minCols={4}
                  onChangeVal={(v) => updateNodeAt(idx, () => ({ ...node, inner: v }))}
                />
                <span className="ab-slot-paren__delim">)</span>
                <button
                  type="button"
                  onClick={() => removeNodeAt(idx)}
                  className="ab-slot-node__rm"
                  title="Remove parentheses"
                >
                  <X size={10} />
                </button>
              </div>
            );
          }

          return null;
        })}

        {!hasTrailingText && (
          <input
            ref={trailingTextRef}
            type="text"
            value=""
            placeholder="+ type…"
            aria-label="Append expression"
            data-slot-input="true"
            onChange={(e) => {
              const v = autoConvertKeywords ? expandMathKeywords(e.target.value, false) : e.target.value;
              if (!v) return;
              pendingFocusEndIdxRef.current = nodes.length;
              commitNodes([...nodes, { id: `trail-${Date.now()}`, kind: 'text', value: v }]);
            }}
            style={{ width: '8ch' }}
            className="ab-slot-input ab-slot-input--inline ab-slot-input--append"
          />
        )}
      </div>
    </div>
  );
}
