'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, StepForward, Sliders, Code2, Save, Trash2, Wrench } from 'lucide-react';
import type { SimulationObject } from '../types/canvas';
import { getDefaultParams, getSimulationById } from '../simulations/registry';
import { DEFAULT_CUSTOM_SIM_CODE } from '../simulations/custom';
import {
  createBuiltSimState,
  DEFAULT_BUILDER_CONFIG,
  drawBuiltSim,
  stepBuiltSim,
  USER_BUILT_SIM_ID,
} from '../simulations/builder';
import { renderLatexToHtml } from '../lib/latex';
import { api } from '../lib/api';

interface SimulationCardProps {
  obj: SimulationObject;
  notebookId: string;
  liveSimStates: React.MutableRefObject<Map<string, any>>;
  onUpdate: (updated: SimulationObject) => void;
  onEditBuilder?: (obj: SimulationObject) => void;
  onDelete: () => void;
  onStartDrag: (e: React.PointerEvent) => void;
  selected: boolean;
  onSelect: () => void;
}

export function SimulationCard({
  obj,
  notebookId,
  liveSimStates,
  onUpdate,
  onEditBuilder,
  onDelete,
  onStartDrag,
  selected,
  onSelect,
}: SimulationCardProps) {
  const isUserBuilt = obj.simId === USER_BUILT_SIM_ID;
  const builderCfg = obj.builderConfig || DEFAULT_BUILDER_CONFIG;
  const def = isUserBuilt ? undefined : getSimulationById(obj.simId);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showControls, setShowControls] = useState(true);
  const [showCode, setShowCode] = useState(false);
  const [codeDraft, setCodeDraft] = useState(obj.customCode || DEFAULT_CUSTOM_SIM_CODE);
  const [saveToast, setSaveToast] = useState('');

  const paramDefs = isUserBuilt ? builderCfg.params : def?.params || [];
  const equationLatex = isUserBuilt ? builderCfg.equationLatex : def?.equationLatex;

  const numericParams: Record<string, number> = {
    ...(isUserBuilt
      ? Object.fromEntries(builderCfg.params.map((p) => [p.key, p.defaultValue]))
      : def
        ? getDefaultParams(def)
        : {}),
  };
  for (const [k, v] of Object.entries(obj.params || {})) {
    if (typeof v === 'number') numericParams[k] = v;
  }

  useEffect(() => {
    if (!isUserBuilt && !def) return;
    if (!liveSimStates.current.has(obj.id)) {
      liveSimStates.current.set(
        obj.id,
        isUserBuilt ? createBuiltSimState(builderCfg) : def!.createState(numericParams, obj.customCode)
      );
    }

    let raf = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = liveSimStates.current.get(obj.id);
      if (obj.playing && st) {
        if (isUserBuilt) stepBuiltSim(st, dt * (obj.speed || 1), numericParams, builderCfg);
        else def!.step(st, dt * (obj.speed || 1), numericParams, obj.customCode);
      }
      const canvas = canvasRef.current;
      if (canvas && st) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (isUserBuilt) drawBuiltSim(ctx, canvas.width, canvas.height, st, numericParams, builderCfg);
          else def!.draw(ctx, canvas.width, canvas.height, st, numericParams, obj.customCode);
        }
      }
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });

  if (!isUserBuilt && !def) {
    return (
      <div className="ab-sim-card" style={{ padding: 12 }}>
        <span className="ab-alert ab-alert--err">Unknown simulation: {obj.simId}</span>
      </div>
    );
  }

  const handleReset = () => {
    liveSimStates.current.set(
      obj.id,
      isUserBuilt ? createBuiltSimState(builderCfg) : def!.createState(numericParams, obj.customCode)
    );
  };

  const handleStep = () => {
    const st = liveSimStates.current.get(obj.id);
    if (!st) return;
    if (isUserBuilt) stepBuiltSim(st, 0.03 * (obj.speed || 1), numericParams, builderCfg);
    else def!.step(st, 0.03 * (obj.speed || 1), numericParams, obj.customCode);
  };

  const handleSaveModelToDisk = async () => {
    try {
      const filename =
        obj.modelFilename || `${obj.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.axiom-model.json`;
      const res = await api.saveModelFile({
        filename,
        notebookId,
        modelData: {
          simId: obj.simId,
          title: obj.title,
          params: obj.params,
          speed: obj.speed,
          customCode: obj.customCode,
          builderConfig: obj.builderConfig,
        },
      });
      onUpdate({ ...obj, modelFilename: res.savedFilename, storagePath: res.storagePath });
      setSaveToast(`Saved: ${res.savedFilename}`);
      setTimeout(() => setSaveToast(''), 2800);
    } catch (err: any) {
      setSaveToast(err?.message || 'Save failed');
      setTimeout(() => setSaveToast(''), 3000);
    }
  };

  return (
    <div
      onPointerDown={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className={`ab-sim-card ${selected ? 'is-selected' : ''}`}
    >
      <div onPointerDown={onStartDrag} className="ab-sim-card__header">
        <div className="ab-sim-card__title">
          <span className="ab-sim-card__dot" />
          <span className="ab-truncate">{obj.title}</span>
          {saveToast && <span className="ab-badge ab-badge--emerald">{saveToast}</span>}
        </div>
        <div className="ab-sim-card__actions" onPointerDown={(e) => e.stopPropagation()}>
          <button
            title={obj.playing ? 'Pause simulation' : 'Run simulation'}
            onClick={() => onUpdate({ ...obj, playing: !obj.playing })}
            className={obj.playing ? 'is-playing' : 'is-paused'}
          >
            {obj.playing ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button title="Step forward" onClick={handleStep}>
            <StepForward size={13} />
          </button>
          <button title="Reset simulation" onClick={handleReset}>
            <RotateCcw size={13} />
          </button>
          <button title="Save model to storage folder" onClick={handleSaveModelToDisk}>
            <Save size={13} color="#7dd3fc" />
          </button>
          {isUserBuilt && onEditBuilder && (
            <button title="Edit in Simulation Builder" onClick={() => onEditBuilder(obj)}>
              <Wrench size={13} color="#6ee7b7" />
            </button>
          )}
          {obj.simId === 'custom-sandbox' && (
            <button title="Edit custom model code" onClick={() => setShowCode((v) => !v)}>
              <Code2 size={13} />
            </button>
          )}
          <button title="Toggle parameters" onClick={() => setShowControls((v) => !v)}>
            <Sliders size={13} />
          </button>
          <button title="Remove simulation" onClick={onDelete}>
            <Trash2 size={13} color="#fb7185" />
          </button>
        </div>
      </div>

      <div className="ab-sim-card__stage">
        {showCode ? (
          <div
            style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', padding: 8, gap: 6 }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <textarea
              value={codeDraft}
              onChange={(e) => setCodeDraft(e.target.value)}
              className="ab-textarea"
              style={{ flex: 1, fontSize: 11 }}
            />
            <button
              onClick={() => {
                onUpdate({ ...obj, customCode: codeDraft });
                setShowCode(false);
              }}
              className="ab-btn ab-btn--primary ab-btn--sm"
            >
              Apply Model Code
            </button>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            width={Math.max(240, Math.round(obj.width))}
            height={Math.max(140, Math.round(obj.height - (showControls ? 92 : 34)))}
          />
        )}
      </div>

      {showControls && !showCode && (
        <div className="ab-sim-card__controls" onPointerDown={(e) => e.stopPropagation()}>
          {equationLatex && (
            <div
              style={{ fontSize: 11, color: '#cbd5e1', overflowX: 'auto' }}
              dangerouslySetInnerHTML={{ __html: renderLatexToHtml(equationLatex, false).html }}
            />
          )}
          <div className="ab-sim-card__sliders">
            {paramDefs.map((p) => {
              const val = numericParams[p.key] ?? p.defaultValue;
              return (
                <label key={p.key}>
                  <div className="ab-row ab-row--between">
                    <span>{p.label}</span>
                    <span className="ab-mono" style={{ color: '#7dd3fc' }}>
                      {val}
                      {p.unit || ''}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    value={val}
                    onChange={(e) => {
                      const nextVal = Number(e.target.value);
                      onUpdate({
                        ...obj,
                        params: { ...obj.params, [p.key]: nextVal },
                      });
                    }}
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
