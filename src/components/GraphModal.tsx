'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, LineChart, Check, Sparkles, Globe, Box, ExternalLink } from 'lucide-react';
import { interpretHumanMath } from '../lib/mathInterpreter';
import { drawGraphToCanvas } from '../lib/graphRenderer';
import { api } from '../lib/api';
import type { GraphObject } from '../types/canvas';

interface GraphModalProps {
  initialTab?: 'interpret' | 'desmos';
  initialPrompt?: string;
  editingGraph?: GraphObject | null;
  onInsertGraph: (graphData: {
    prompt: string;
    title: string;
    dimension: '2d' | '3d';
    expressions: GraphObject['expressions'];
    xRange: [number, number];
    yRange: [number, number];
    zRange?: [number, number];
    notes?: string;
    animated?: boolean;
    yaw?: number;
    pitch?: number;
  }) => void;
  onInsertDesmos: (desmosData: {
    dimension: '2d' | '3d' | 'scientific';
    title: string;
    url: string;
    embedUrl: string;
    extractedExpressions?: string[];
    thumbUrl?: string;
    xRange?: [number, number];
    yRange?: [number, number];
  }) => void;
  onClose: () => void;
}

const EXAMPLES = [
  'projectile launched at 35 m/s at 50 degrees',
  'damped sine wave',
  'z = sin(sqrt(x^2 + y^2) - 2*t) / (1 + 0.1*(x^2 + y^2))',
  'derivative of x^3 - 3x',
  'particle in a box n=3',
  '3d electric dipole',
  'saddle',
  'r = 3 * cos(4 * theta)',
];

export function GraphModal({
  initialTab = 'interpret',
  initialPrompt = 'projectile launched at 35 m/s at 50 degrees',
  editingGraph,
  onInsertGraph,
  onInsertDesmos,
  onClose,
}: GraphModalProps) {
  const [tab, setTab] = useState<'interpret' | 'desmos'>(initialTab);
  const [prompt, setPrompt] = useState(editingGraph?.prompt || initialPrompt);
  const [yaw, setYaw] = useState(editingGraph?.yaw ?? 0.72);
  const [pitch, setPitch] = useState(editingGraph?.pitch ?? 0.52);

  // Desmos import state
  const [desmosUrl, setDesmosUrl] = useState('');
  const [desmosDim, setDesmosDim] = useState<'2d' | '3d' | 'scientific'>('2d');
  const [desmosLoading, setDesmosLoading] = useState(false);
  const [desmosErr, setDesmosErr] = useState('');
  const [desmosPreview, setDesmosPreview] = useState<{
    dimension: '2d' | '3d' | 'scientific';
    title: string;
    url: string;
    embedUrl: string;
    extractedExpressions: string[];
    thumbUrl?: string;
    xRange?: [number, number];
    yRange?: [number, number];
  } | null>(null);

  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const orbitRef = useRef<{ sx: number; sy: number; y0: number; p0: number } | null>(null);

  const interpreted = useMemo(() => interpretHumanMath(prompt), [prompt]);

  useEffect(() => {
    if (tab !== 'interpret' || !interpreted) return;
    let raf = 0;
    const t0 = performance.now();
    const render = (now: number) => {
      const canvas = previewRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawGraphToCanvas(
            ctx,
            canvas.width,
            canvas.height,
            { ...interpreted, yaw, pitch },
            interpreted.animated ? (now - t0) / 1000 : 0
          );
        }
      }
      if (interpreted.animated) raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [tab, interpreted, yaw, pitch]);

  const handleFetchDesmos = async (overrideUrl?: string, overrideDim?: '2d' | '3d' | 'scientific') => {
    setDesmosErr('');
    setDesmosLoading(true);
    try {
      const res = await api.fetchDesmos(overrideUrl ?? desmosUrl, overrideDim ?? desmosDim);
      setDesmosPreview(res);
    } catch (err: any) {
      setDesmosErr(err?.message || 'Failed to inspect Desmos link');
    } finally {
      setDesmosLoading(false);
    }
  };

  return (
    <div className="ab-modal-backdrop">
      <div className="ab-modal ab-modal--lg">
        <div className="ab-modal__header">
          <div className="ab-row">
            <LineChart size={20} color="#38bdf8" />
            <div>
              <h2>Smart Math/Physics Grapher &amp; Desmos Import</h2>
              <p>
                Write natural math or physics descriptions to auto-graph in 2D/3D, or embed interactive Desmos 2D, 3D, or Scientific calculators.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
            <X size={16} />
          </button>
        </div>

        <div className="ab-modal__body">
          <div className="ab-segmented">
            <button onClick={() => setTab('interpret')} className={tab === 'interpret' ? 'is-active' : ''}>
              <Sparkles size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
              Interpret Human Text → 2D/3D Graph
            </button>
            <button onClick={() => setTab('desmos')} className={tab === 'desmos' ? 'is-active-emerald' : ''}>
              <Globe size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
              Import Desmos (2D / 3D / Sci)
            </button>
          </div>

          {tab === 'interpret' ? (
            <>
              <div>
                <label className="ab-label">Describe a Math / Physics Graph or Enter Equations</label>
                <textarea
                  rows={2}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="e.g. projectile launched at 35 m/s at 50 degrees, OR z = sin(x)*cos(y), OR derivative of x^3 - 3x"
                  className="ab-textarea"
                />
              </div>

              <div className="ab-chip-list">
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => setPrompt(ex)}
                    className={`ab-chip ${prompt === ex ? 'is-active' : ''}`}
                    style={{ fontSize: 11, padding: '4px 9px' }}
                  >
                    {ex}
                  </button>
                ))}
              </div>

              {interpreted ? (
                <div className="ab-card-box">
                  <div className="ab-row ab-row--between">
                    <span style={{ fontSize: 13, fontWeight: 700, color: '#fff' }}>{interpreted.title}</span>
                    <div className="ab-row" style={{ gap: 6 }}>
                      <span className={`ab-badge ${interpreted.dimension === '3d' ? 'ab-badge--violet' : ''}`}>
                        {interpreted.dimension === '3d' ? <Box size={11} /> : <LineChart size={11} />}
                        {interpreted.dimension.toUpperCase()} Graph
                      </span>
                      {interpreted.animated && <span className="ab-badge ab-badge--emerald">Animated</span>}
                    </div>
                  </div>
                  <canvas
                    ref={previewRef}
                    width={640}
                    height={260}
                    onPointerDown={(e) => {
                      if (interpreted.dimension === '3d') {
                        orbitRef.current = { sx: e.clientX, sy: e.clientY, y0: yaw, p0: pitch };
                        e.currentTarget.setPointerCapture(e.pointerId);
                      }
                    }}
                    onPointerMove={(e) => {
                      if (!orbitRef.current) return;
                      setYaw(orbitRef.current.y0 + (e.clientX - orbitRef.current.sx) * 0.01);
                      setPitch(Math.max(-1.2, Math.min(1.4, orbitRef.current.p0 + (e.clientY - orbitRef.current.sy) * 0.01)));
                    }}
                    onPointerUp={() => {
                      orbitRef.current = null;
                    }}
                    style={{
                      width: '100%',
                      height: 240,
                      borderRadius: 10,
                      border: '1px solid rgba(148,163,184,0.2)',
                      background: '#090d16',
                      cursor: interpreted.dimension === '3d' ? 'grab' : 'default',
                    }}
                  />
                </div>
              ) : (
                <div className="ab-alert ab-alert--err">
                  Could not interpret that text as a graph yet. Try phrases like &quot;projectile launched at 30 m/s at 45 degrees&quot;, &quot;damped sine wave&quot;, &quot;z = x^2 - y^2&quot;, or &quot;y = sin(x); y = cos(x)&quot;.
                </div>
              )}
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="ab-card-box">
                <label className="ab-label" style={{ marginBottom: 0 }}>
                  Paste a Desmos 2D, 3D, or Scientific URL (or &lt;iframe&gt; embed)
                </label>
                <div className="ab-row ab-row--wrap">
                  <input
                    value={desmosUrl}
                    onChange={(e) => setDesmosUrl(e.target.value)}
                    placeholder="https://www.desmos.com/calculator, /3d, or /scientific"
                    className="ab-input"
                    style={{ flex: 1, minWidth: 200 }}
                  />
                  <select
                    value={desmosDim}
                    onChange={(e) => setDesmosDim(e.target.value as '2d' | '3d' | 'scientific')}
                    className="ab-select"
                    style={{ width: 112 }}
                  >
                    <option value="2d">2D</option>
                    <option value="3d">3D</option>
                    <option value="scientific">Scientific</option>
                  </select>
                  <button
                    type="button"
                    disabled={desmosLoading}
                    onClick={() => handleFetchDesmos()}
                    className="ab-btn ab-btn--primary"
                  >
                    {desmosLoading ? 'Loading...' : 'Load Link'}
                  </button>
                </div>

                <div className="ab-row ab-row--wrap" style={{ gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setDesmosUrl('https://www.desmos.com/calculator');
                      setDesmosDim('2d');
                      handleFetchDesmos('https://www.desmos.com/calculator', '2d');
                    }}
                    className="ab-btn ab-btn--secondary ab-btn--sm"
                  >
                    + Blank Desmos 2D Calculator
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDesmosUrl('https://www.desmos.com/3d');
                      setDesmosDim('3d');
                      handleFetchDesmos('https://www.desmos.com/3d', '3d');
                    }}
                    className="ab-btn ab-btn--secondary ab-btn--sm"
                  >
                    + Blank Desmos 3D Calculator
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDesmosUrl('https://www.desmos.com/scientific');
                      setDesmosDim('scientific');
                      handleFetchDesmos('https://www.desmos.com/scientific', 'scientific');
                    }}
                    className="ab-btn ab-btn--secondary ab-btn--sm"
                  >
                    + Blank Desmos Scientific Calculator
                  </button>
                </div>
              </div>

              {desmosErr && <div className="ab-alert ab-alert--err">{desmosErr}</div>}

              {desmosPreview && (
                <div className="ab-card-box">
                  <div className="ab-row ab-row--between">
                    <div className="ab-row">
                      <span
                        className={`ab-badge ${
                          desmosPreview.dimension === '3d'
                            ? 'ab-badge--violet'
                            : desmosPreview.dimension === 'scientific'
                              ? 'ab-badge--amber'
                              : 'ab-badge--emerald'
                        }`}
                      >
                        Desmos {desmosPreview.dimension === 'scientific' ? 'SCI' : desmosPreview.dimension.toUpperCase()}
                      </span>
                      <strong style={{ fontSize: 13 }}>{desmosPreview.title}</strong>
                    </div>
                    <a
                      href={desmosPreview.url}
                      target="_blank"
                      rel="noreferrer"
                      className="ab-btn ab-btn--ghost ab-btn--sm"
                    >
                      <ExternalLink size={12} /> Open
                    </a>
                  </div>

                  <iframe
                    src={desmosPreview.embedUrl}
                    title={desmosPreview.title}
                    style={{ width: '100%', height: 240, border: '1px solid rgba(148,163,184,0.2)', borderRadius: 10, background: '#fff' }}
                  />

                  {desmosPreview.extractedExpressions.length > 0 && (
                    <div className="ab-row ab-row--between ab-row--wrap" style={{ fontSize: 11.5 }}>
                      <span className="ab-muted">
                        Extracted {desmosPreview.extractedExpressions.length} expression(s) from Desmos link.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = interpretHumanMath(desmosPreview.extractedExpressions.join('\n'));
                          if (parsed) {
                            onInsertGraph({ ...parsed, title: desmosPreview.title });
                          }
                        }}
                        className="ab-btn ab-btn--soft-amber ab-btn--sm"
                      >
                        Also Insert as Native Exportable Graph
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="ab-modal__footer">
          <button type="button" onClick={onClose} className="ab-btn ab-btn--ghost">
            Cancel
          </button>
          {tab === 'interpret' ? (
            <button
              type="button"
              disabled={!interpreted}
              onClick={() => interpreted && onInsertGraph({ ...interpreted, yaw, pitch })}
              className="ab-btn ab-btn--primary"
            >
              <Check size={15} /> {editingGraph ? 'Update Graph' : 'Insert Graph'}
            </button>
          ) : (
            <button
              type="button"
              disabled={!desmosPreview}
              onClick={() => desmosPreview && onInsertDesmos(desmosPreview)}
              className="ab-btn ab-btn--emerald"
            >
              <Check size={15} /> Insert Desmos{' '}
              {desmosPreview?.dimension === 'scientific' ? 'Scientific' : desmosPreview?.dimension.toUpperCase() || ''}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
