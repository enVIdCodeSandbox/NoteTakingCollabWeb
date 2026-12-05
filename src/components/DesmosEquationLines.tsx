'use client';

import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';

export interface DesmosEquationLinesHandle {
  insertLatex: (snippet: string) => void;
  focusLine: (idx?: number) => void;
}

interface DesmosEquationLinesProps {
  latex: string;
  color: string;
  fontSize: number;
  onChange: (nextLatex: string) => void;
  onDone: () => void;
}

let mathliveInitPromise: Promise<any> | null = null;
function ensureMathliveReady() {
  if (!mathliveInitPromise && typeof window !== 'undefined') {
    mathliveInitPromise = import('mathlive').then((ml) => {
      try {
        ml.MathfieldElement.fontsDirectory = '/mathlive/fonts';
        ml.MathfieldElement.soundsDirectory = null;
      } catch {}
      return ml;
    });
  }
  return mathliveInitPromise;
}

function MathLineField({
  value,
  color,
  fontSize,
  autoFocus,
  ready,
  onInput,
  onFocusLine,
  onPressEnter,
  onBackspaceEmpty,
  onArrowLine,
  onEscapeDone,
  fieldRef,
}: {
  value: string;
  color: string;
  fontSize: number;
  autoFocus: boolean;
  ready: boolean;
  onInput: (val: string) => void;
  onFocusLine: () => void;
  onPressEnter: () => void;
  onBackspaceEmpty: () => void;
  onArrowLine: (dir: -1 | 1) => void;
  onEscapeDone: () => void;
  fieldRef: (el: any) => void;
}) {
  const hostRef = useRef<any>(null);
  const lastEmittedRef = useRef<string>(value);
  const latestRef = useRef({
    onInput,
    onFocusLine,
    onPressEnter,
    onBackspaceEmpty,
    onArrowLine,
    onEscapeDone,
  });
  latestRef.current = {
    onInput,
    onFocusLine,
    onPressEnter,
    onBackspaceEmpty,
    onArrowLine,
    onEscapeDone,
  };

  useEffect(() => {
    const mf = hostRef.current;
    if (mf && ready && autoFocus) {
      mf.focus?.();
    }
  }, [autoFocus, ready]);

  useEffect(() => {
    const mf = hostRef.current;
    if (!mf || !ready) return;

    try {
      mf.smartMode = false;
      mf.smartFence = true;
      mf.smartSuperscript = true;
      mf.mathVirtualKeyboardPolicy = 'manual';
      mf.inlineShortcuts = {
        ...(mf.inlineShortcuts || {}),
        inf: '\\infty',
        infinity: '\\infty',
        int: '\\int',
        iint: '\\iint',
        oint: '\\oint',
        sum: '\\sum',
        prod: '\\prod',
        sqrt: '\\sqrt{#@}',
        pi: '\\pi',
        theta: '\\theta',
        alpha: '\\alpha',
        beta: '\\beta',
        gamma: '\\gamma',
        delta: '\\delta',
        Delta: '\\Delta',
        epsilon: '\\varepsilon',
        lambda: '\\lambda',
        mu: '\\mu',
        rho: '\\rho',
        sigma: '\\sigma',
        phi: '\\phi',
        psi: '\\psi',
        omega: '\\omega',
        Omega: '\\Omega',
        hbar: '\\hbar',
        nabla: '\\nabla',
        partial: '\\partial',
        '<=': '\\le',
        '>=': '\\ge',
        '!=': '\\neq',
        '->': '\\to',
        '=>': '\\implies',
        '*': '\\cdot',
      };
      if (mf.value !== value) {
        mf.setValue(value, { silenceNotifications: true });
      }
    } catch {}

    const handleInput = () => {
      let nextVal = mf.value || '';
      // Guard against synthetic/IME duplicate '/' inserted inside newly opened fraction denominator
      const cleaned = nextVal.replace(/\\frac\{([^}]*)\}\{\/([^}]*)\}/g, '\\frac{$1}{$2}');
      if (cleaned !== nextVal) {
        nextVal = cleaned;
        try {
          mf.setValue(cleaned, { silenceNotifications: true });
        } catch {}
      }
      lastEmittedRef.current = nextVal;
      latestRef.current.onInput(nextVal);
    };
    const handleFocus = () => {
      latestRef.current.onFocusLine();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        latestRef.current.onEscapeDone();
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        latestRef.current.onPressEnter();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        latestRef.current.onEscapeDone();
        return;
      }
      if (e.key === 'Backspace' && !(mf.value || '').trim()) {
        e.preventDefault();
        latestRef.current.onBackspaceEmpty();
        return;
      }
      if (e.key === 'ArrowUp' && e.altKey) {
        e.preventDefault();
        latestRef.current.onArrowLine(-1);
      } else if (e.key === 'ArrowDown' && e.altKey) {
        e.preventDefault();
        latestRef.current.onArrowLine(1);
      }
    };

    mf.addEventListener('input', handleInput);
    mf.addEventListener('focus', handleFocus);
    mf.addEventListener('keydown', handleKeyDown);
    if (autoFocus) {
      requestAnimationFrame(() => mf.focus?.());
    }
    return () => {
      mf.removeEventListener('input', handleInput);
      mf.removeEventListener('focus', handleFocus);
      mf.removeEventListener('keydown', handleKeyDown);
    };
  }, [ready]);

  useEffect(() => {
    const mf = hostRef.current;
    if (mf && ready && autoFocus) {
      mf.focus?.();
    }
  }, [autoFocus, ready]);

  useEffect(() => {
    const mf = hostRef.current;
    if (mf && ready && value !== lastEmittedRef.current && mf.value !== value) {
      lastEmittedRef.current = value;
      try {
        mf.setValue(value, { silenceNotifications: true });
      } catch {}
    }
  }, [value, ready]);

  return React.createElement('math-field', {
    ref: (node: any) => {
      hostRef.current = node;
      fieldRef(node);
    },
    className: 'ab-desmos-mf',
    style: {
      color,
      fontSize: `${Math.max(16, fontSize)}px`,
    },
  });
}

export const DesmosEquationLines = React.forwardRef<DesmosEquationLinesHandle, DesmosEquationLinesProps>(
  function DesmosEquationLines({ latex, color, fontSize, onChange, onDone }, ref) {
    const [ready, setReady] = useState(false);
    const [activeLineIdx, setActiveLineIdx] = useState(0);
    const [focusLineReq, setFocusLineReq] = useState<{ idx: number; nonce: number } | null>({ idx: 0, nonce: 0 });
    const fieldRefs = useRef<(any | null)[]>([]);

    const lines = latex ? latex.split('\n') : [''];

    useEffect(() => {
      let alive = true;
      ensureMathliveReady()?.then(() => {
        if (alive) setReady(true);
      });
      return () => {
        alive = false;
      };
    }, []);

    useImperativeHandle(ref, () => ({
      insertLatex: (snippet: string) => {
        const idx = Math.min(activeLineIdx, lines.length - 1);
        const mf = fieldRefs.current[idx];
        if (mf && typeof mf.executeCommand === 'function') {
          mf.focus();
          mf.executeCommand(['insert', snippet]);
          const nextLines = [...lines];
          nextLines[idx] = mf.value || '';
          onChange(nextLines.join('\n'));
        }
      },
      focusLine: (idx = 0) => {
        const target = fieldRefs.current[idx];
        if (target) target.focus?.();
      },
    }));

    const updateLine = (idx: number, val: string) => {
      const next = [...lines];
      next[idx] = val;
      onChange(next.join('\n'));
    };

    const addLineAfter = (idx: number) => {
      const next = [...lines];
      next.splice(idx + 1, 0, '');
      onChange(next.join('\n'));
      setActiveLineIdx(idx + 1);
      setFocusLineReq({ idx: idx + 1, nonce: Date.now() });
    };

    const removeLine = (idx: number) => {
      if (lines.length <= 1) return;
      const next = [...lines];
      next.splice(idx, 1);
      onChange(next.join('\n'));
      const targetIdx = Math.max(0, idx - 1);
      setActiveLineIdx(targetIdx);
      setFocusLineReq({ idx: targetIdx, nonce: Date.now() });
    };

    return (
      <div className="ab-desmos-lines" onPointerDown={(e) => e.stopPropagation()}>
        {lines.map((lineVal, idx) => (
          <div
            key={idx}
            className={`ab-desmos-line ${activeLineIdx === idx ? 'is-focused' : ''}`}
            onClick={() => fieldRefs.current[idx]?.focus?.()}
          >
            <span className="ab-desmos-line__num">{idx + 1}</span>
            <div className="ab-desmos-line__field">
              <MathLineField
                value={lineVal}
                color={color}
                fontSize={fontSize}
                autoFocus={focusLineReq?.idx === idx}
                ready={ready}
                onInput={(val) => updateLine(idx, val)}
                onFocusLine={() => setActiveLineIdx(idx)}
                onPressEnter={() => addLineAfter(idx)}
                onBackspaceEmpty={() => removeLine(idx)}
                onArrowLine={(dir) => {
                  const target = Math.max(0, Math.min(lines.length - 1, idx + dir));
                  fieldRefs.current[target]?.focus?.();
                }}
                onEscapeDone={onDone}
                fieldRef={(el) => {
                  fieldRefs.current[idx] = el;
                }}
              />
            </div>
            {lines.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeLine(idx);
                }}
                className="ab-desmos-line__del"
                aria-label="Remove equation line"
                title="Remove line"
              >
                <X size={12} />
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => addLineAfter(lines.length - 1)}
          className="ab-desmos-lines__add"
          title="Add equation line (Enter)"
        >
          <Plus size={12} /> Add line
        </button>
      </div>
    );
  }
);
