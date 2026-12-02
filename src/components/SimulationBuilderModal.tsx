'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, Plus, Trash2, Play, RotateCcw, Check, Wrench, Save } from 'lucide-react';
import type { CustomBody2D, CustomBuilderParam, CustomOdeVar, CustomSimConfig } from '../types/canvas';
import {
  createBuiltSimState,
  DEFAULT_BUILDER_CONFIG,
  drawBuiltSim,
  stepBuiltSim,
} from '../simulations/builder';
import { api } from '../lib/api';

interface SimulationBuilderModalProps {
  notebookId: string;
  initialTitle?: string;
  initialConfig?: CustomSimConfig;
  onInsert: (title: string, config: CustomSimConfig, modelFilename?: string, storagePath?: string) => void;
  onClose: () => void;
}

const COLORS = ['#38bdf8', '#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#fb7185'];

export function SimulationBuilderModal({
  notebookId,
  initialTitle = 'My Custom STEM Model',
  initialConfig,
  onInsert,
  onClose,
}: SimulationBuilderModalProps) {
  const [title, setTitle] = useState(initialTitle);
  const [config, setConfig] = useState<CustomSimConfig>(() =>
    initialConfig ? JSON.parse(JSON.stringify(initialConfig)) : JSON.parse(JSON.stringify(DEFAULT_BUILDER_CONFIG))
  );
  const [saveMsg, setSaveMsg] = useState('');
  const [savedMeta, setSavedMeta] = useState<{ filename?: string; path?: string }>({});

  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<any>(createBuiltSimState(config));

  const resetPreview = (nextCfg = config) => {
    stateRef.current = createBuiltSimState(nextCfg);
  };

  useEffect(() => {
    resetPreview(config);
  }, [config.mode, config.odeVars?.length, config.bodies?.length]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const numericParams: Record<string, number> = {};
      for (const p of config.params) numericParams[p.key] = p.defaultValue;
      stepBuiltSim(stateRef.current, dt, numericParams, config);
      const canvas = previewRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) drawBuiltSim(ctx, canvas.width, canvas.height, stateRef.current, numericParams, config);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [config]);

  const addParam = () => {
    const key = `p${config.params.length + 1}`;
    const next: CustomBuilderParam = { key, label: `Param ${key}`, min: 0, max: 10, step: 0.1, defaultValue: 1 };
    setConfig((c) => ({ ...c, params: [...c.params, next] }));
  };

  const addOdeVar = () => {
    const names = ['x', 'y', 'z', 'w', 'u', 'v'];
    const used = new Set((config.odeVars || []).map((v) => v.name));
    const name = names.find((n) => !used.has(n)) || `v${(config.odeVars?.length || 0) + 1}`;
    const next: CustomOdeVar = {
      name,
      initial: 1,
      expr: `-0.2 * ${name}`,
      color: COLORS[(config.odeVars?.length || 0) % COLORS.length],
    };
    setConfig((c) => ({ ...c, odeVars: [...(c.odeVars || []), next] }));
  };

  const addBody = () => {
    const next: CustomBody2D = {
      name: `Body ${(config.bodies?.length || 0) + 1}`,
      x: 0.25 + Math.random() * 0.5,
      y: 0.25 + Math.random() * 0.5,
      vx: (Math.random() - 0.5) * 0.4,
      vy: (Math.random() - 0.5) * 0.4,
      mass: 1,
      charge: 0,
      radius: 7,
      color: COLORS[(config.bodies?.length || 0) % COLORS.length],
      fixed: false,
    };
    setConfig((c) => ({ ...c, bodies: [...(c.bodies || []), next] }));
  };

  const handleSaveToDisk = async () => {
    try {
      const filename = `${title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.axiom-model.json`;
      const res = await api.saveModelFile({
        filename,
        notebookId,
        modelData: { title, builderConfig: config },
      });
      setSavedMeta({ filename: res.savedFilename, path: res.storagePath });
      setSaveMsg(`Saved as ${res.savedFilename}`);
      setTimeout(() => setSaveMsg(''), 3000);
    } catch (err: any) {
      setSaveMsg(err?.message || 'Save failed');
    }
  };

  return (
    <div className="ab-modal-backdrop">
      <div className="ab-modal ab-modal--xl">
        <div className="ab-modal__header">
          <div className="ab-row" style={{ gap: 10 }}>
            <Wrench size={20} color="#34d399" />
            <div>
              <h2>Build Custom Science Simulation</h2>
              <p>
                Design your own runnable ODE/Biology/Chemistry equations, 2D Physics bodies & forces, or custom Canvas code.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
            <X size={16} />
          </button>
        </div>

        <div className="ab-builder-split">
          <div className="ab-builder-split__left">
            <div className="ab-grid-2">
              <div>
                <label className="ab-label">Model Title</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} className="ab-input" />
              </div>
              <div>
                <label className="ab-label">Simulation Engine</label>
                <div className="ab-segmented">
                  {(
                    [
                      { id: 'ode', label: 'ODE / Chem / Bio' },
                      { id: 'physics2d', label: '2D Physics' },
                      { id: 'code', label: 'JS Code' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={config.mode === m.id ? 'is-active-emerald' : ''}
                      onClick={() => setConfig((c) => ({ ...c, mode: m.id }))}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {config.mode === 'ode' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="ab-row ab-row--between">
                  <span style={{ fontSize: 12, fontWeight: 600 }}>State Variables & Differential Equations (dVar/dt)</span>
                  <button type="button" onClick={addOdeVar} className="ab-btn ab-btn--soft-emerald ab-btn--sm">
                    <Plus size={12} /> Add Variable
                  </button>
                </div>
                {(config.odeVars || []).map((v, i) => (
                  <div key={i} className="ab-card-box" style={{ flexDirection: 'row', alignItems: 'center', padding: 8, gap: 6 }}>
                    <input
                      value={v.name}
                      onChange={(e) =>
                        setConfig((c) => ({
                          ...c,
                          odeVars: c.odeVars!.map((x, idx) => (idx === i ? { ...x, name: e.target.value } : x)),
                        }))
                      }
                      title="Variable name"
                      className="ab-input ab-mono"
                      style={{ width: 58, padding: '5px 8px', fontSize: 12 }}
                    />
                    <input
                      type="number"
                      step="0.1"
                      value={v.initial}
                      onChange={(e) =>
                        setConfig((c) => ({
                          ...c,
                          odeVars: c.odeVars!.map((x, idx) =>
                            idx === i ? { ...x, initial: Number(e.target.value) || 0 } : x
                          ),
                        }))
                      }
                      title="Initial value"
                      className="ab-input ab-mono"
                      style={{ width: 68, padding: '5px 8px', fontSize: 12, color: '#7dd3fc' }}
                    />
                    <input
                      value={v.expr}
                      onChange={(e) =>
                        setConfig((c) => ({
                          ...c,
                          odeVars: c.odeVars!.map((x, idx) => (idx === i ? { ...x, expr: e.target.value } : x)),
                        }))
                      }
                      placeholder="e.g. a*x - b*x*y"
                      className="ab-input ab-mono"
                      style={{ flex: 1, padding: '5px 8px', fontSize: 12, color: '#6ee7b7' }}
                    />
                    <input
                      type="color"
                      value={v.color}
                      onChange={(e) =>
                        setConfig((c) => ({
                          ...c,
                          odeVars: c.odeVars!.map((x, idx) => (idx === i ? { ...x, color: e.target.value } : x)),
                        }))
                      }
                      style={{ width: 26, height: 26, background: 'transparent', border: 'none', cursor: 'pointer' }}
                    />
                    <button
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, odeVars: c.odeVars!.filter((_, idx) => idx !== i) }))}
                      className="ab-btn ab-btn--danger ab-btn--icon"
                      style={{ width: 26, height: 26 }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {config.mode === 'physics2d' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="ab-card-box">
                  <div className="ab-grid-3">
                    {(
                      [
                        ['gravityY', 'Gravity Y'],
                        ['drag', 'Air Drag'],
                        ['centralG', 'Gravity G'],
                        ['coulombK', 'Coulomb k'],
                        ['springK', 'Center Spring'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <label key={k}>
                        <span className="ab-label" style={{ fontSize: 10.5 }}>{lbl}</span>
                        <input
                          type="number"
                          step="0.005"
                          value={(config.physicsLaws as any)?.[k] ?? 0}
                          onChange={(e) =>
                            setConfig((c) => ({
                              ...c,
                              physicsLaws: {
                                ...(c.physicsLaws || DEFAULT_BUILDER_CONFIG.physicsLaws!),
                                [k]: Number(e.target.value) || 0,
                              },
                            }))
                          }
                          className="ab-input ab-mono"
                          style={{ padding: '5px 8px', fontSize: 12 }}
                        />
                      </label>
                    ))}
                    <label className="ab-row" style={{ fontSize: 12, paddingTop: 18, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={config.physicsLaws?.bounceWalls ?? true}
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            physicsLaws: {
                              ...(c.physicsLaws || DEFAULT_BUILDER_CONFIG.physicsLaws!),
                              bounceWalls: e.target.checked,
                            },
                          }))
                        }
                      />
                      Bounce Walls
                    </label>
                  </div>
                </div>

                <div className="ab-row ab-row--between">
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Bodies / Particles</span>
                  <button type="button" onClick={addBody} className="ab-btn ab-btn--soft-emerald ab-btn--sm">
                    <Plus size={12} /> Add Body
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 165, overflowY: 'auto' }}>
                  {(config.bodies || []).map((b, i) => (
                    <div key={i} className="ab-card-box" style={{ flexDirection: 'row', alignItems: 'center', padding: 7, gap: 6 }}>
                      <input
                        value={b.name}
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            bodies: c.bodies!.map((x, idx) => (idx === i ? { ...x, name: e.target.value } : x)),
                          }))
                        }
                        className="ab-input"
                        style={{ flex: 1, padding: '5px 8px', fontSize: 12 }}
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={b.mass}
                        title="Mass"
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            bodies: c.bodies!.map((x, idx) => (idx === i ? { ...x, mass: Number(e.target.value) || 1 } : x)),
                          }))
                        }
                        className="ab-input ab-mono"
                        style={{ width: 64, padding: '5px 8px', fontSize: 12 }}
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={b.charge}
                        title="Charge q"
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            bodies: c.bodies!.map((x, idx) => (idx === i ? { ...x, charge: Number(e.target.value) || 0 } : x)),
                          }))
                        }
                        className="ab-input ab-mono"
                        style={{ width: 64, padding: '5px 8px', fontSize: 12 }}
                      />
                      <label className="ab-row" style={{ fontSize: 11, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={!!b.fixed}
                          onChange={(e) =>
                            setConfig((c) => ({
                              ...c,
                              bodies: c.bodies!.map((x, idx) => (idx === i ? { ...x, fixed: e.target.checked } : x)),
                            }))
                          }
                        />
                        Fixed
                      </label>
                      <input
                        type="color"
                        value={b.color}
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            bodies: c.bodies!.map((x, idx) => (idx === i ? { ...x, color: e.target.value } : x)),
                          }))
                        }
                        style={{ width: 24, height: 24, background: 'transparent', border: 'none', cursor: 'pointer' }}
                      />
                      <button
                        type="button"
                        onClick={() => setConfig((c) => ({ ...c, bodies: c.bodies!.filter((_, idx) => idx !== i) }))}
                        className="ab-btn ab-btn--danger ab-btn--icon"
                        style={{ width: 26, height: 26 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {config.mode === 'code' && (
              <div>
                <label className="ab-label">Custom JavaScript Render Function (ctx, w, h, t, params, state)</label>
                <textarea
                  rows={8}
                  value={config.code || ''}
                  onChange={(e) => setConfig((c) => ({ ...c, code: e.target.value }))}
                  className="ab-textarea"
                />
              </div>
            )}

            <div style={{ borderTop: '1px solid rgba(148,163,184,0.16)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="ab-row ab-row--between">
                <span style={{ fontSize: 12, fontWeight: 600 }}>Interactive Parameter Sliders</span>
                <button type="button" onClick={addParam} className="ab-btn ab-btn--secondary ab-btn--sm">
                  <Plus size={12} /> Add Slider
                </button>
              </div>
              {config.params.map((p, i) => (
                <div key={i} className="ab-card-box" style={{ flexDirection: 'row', alignItems: 'center', padding: 7, gap: 6 }}>
                  <input
                    value={p.key}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        params: c.params.map((x, idx) => (idx === i ? { ...x, key: e.target.value } : x)),
                      }))
                    }
                    title="Variable key"
                    className="ab-input ab-mono"
                    style={{ width: 60, padding: '5px 8px', fontSize: 12, color: '#7dd3fc' }}
                  />
                  <input
                    value={p.label}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        params: c.params.map((x, idx) => (idx === i ? { ...x, label: e.target.value } : x)),
                      }))
                    }
                    title="Label"
                    className="ab-input"
                    style={{ flex: 1, padding: '5px 8px', fontSize: 12 }}
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={p.min}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        params: c.params.map((x, idx) => (idx === i ? { ...x, min: Number(e.target.value) } : x)),
                      }))
                    }
                    title="Min"
                    className="ab-input ab-mono"
                    style={{ width: 58, padding: '5px 8px', fontSize: 12 }}
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={p.max}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        params: c.params.map((x, idx) => (idx === i ? { ...x, max: Number(e.target.value) } : x)),
                      }))
                    }
                    title="Max"
                    className="ab-input ab-mono"
                    style={{ width: 58, padding: '5px 8px', fontSize: 12 }}
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={p.defaultValue}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        params: c.params.map((x, idx) =>
                          idx === i ? { ...x, defaultValue: Number(e.target.value) } : x
                        ),
                      }))
                    }
                    title="Default"
                    className="ab-input ab-mono"
                    style={{ width: 62, padding: '5px 8px', fontSize: 12, color: '#6ee7b7' }}
                  />
                  <button
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, params: c.params.filter((_, idx) => idx !== i) }))}
                    className="ab-btn ab-btn--danger ab-btn--icon"
                    style={{ width: 26, height: 26 }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="ab-builder-split__right">
            <div className="ab-row ab-row--between">
              <span className="ab-row" style={{ fontSize: 12.5, fontWeight: 600 }}>
                <Play size={14} color="#34d399" /> Live Preview
              </span>
              <button type="button" onClick={() => resetPreview()} className="ab-btn ab-btn--secondary ab-btn--sm">
                <RotateCcw size={12} /> Reset
              </button>
            </div>
            <canvas
              ref={previewRef}
              width={420}
              height={270}
              style={{ width: '100%', aspectRatio: '420 / 270', borderRadius: 12, border: '1px solid rgba(148,163,184,0.2)', background: '#090d16' }}
            />
            <div>
              <label className="ab-label">Optional Display Equation (LaTeX)</label>
              <input
                value={config.equationLatex || ''}
                onChange={(e) => setConfig((c) => ({ ...c, equationLatex: e.target.value }))}
                placeholder="e.g. \dot{x} = ax - bxy"
                className="ab-input ab-mono"
              />
            </div>
            {saveMsg && <div className="ab-alert ab-alert--ok">{saveMsg}</div>}
          </div>
        </div>

        <div className="ab-modal__footer ab-modal__footer--between">
          <button type="button" onClick={handleSaveToDisk} className="ab-btn ab-btn--secondary">
            <Save size={14} color="#7dd3fc" /> Save Model to Storage Folder
          </button>
          <div className="ab-row">
            <button type="button" onClick={onClose} className="ab-btn ab-btn--ghost">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onInsert(title, config, savedMeta.filename, savedMeta.path)}
              className="ab-btn ab-btn--emerald"
            >
              <Check size={15} /> Add Model to Canvas
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
