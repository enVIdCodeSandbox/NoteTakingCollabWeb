'use client';

import React, { useState } from 'react';
import { X, Atom, FlaskConical, Dna, Code2, Play, Wrench, TrendingUp, Grid3x3 } from 'lucide-react';
import { ALL_SIMULATIONS, getDefaultParams } from '../simulations/registry';
import type { SimCategory, SimulationDef } from '../simulations/types';
import { renderLatexToHtml } from '../lib/latex';

interface SimulationPickerModalProps {
  onSelect: (def: SimulationDef, defaultParams: Record<string, number>) => void;
  onOpenBuilder: () => void;
  onClose: () => void;
}

const CATEGORIES: SimCategory[] = [
  'Calculus (1/2/3)',
  'Linear Algebra',
  'Physics: Mechanics',
  'Physics: E&M & Waves',
  'Physics: Quantum',
  'Chemistry',
  'Biology',
  'Custom',
];

export function SimulationPickerModal({ onSelect, onOpenBuilder, onClose }: SimulationPickerModalProps) {
  const [activeCat, setActiveCat] = useState<SimCategory | 'All'>('All');

  const filtered =
    activeCat === 'All' ? ALL_SIMULATIONS : ALL_SIMULATIONS.filter((s) => s.category === activeCat);

  const iconFor = (cat: SimCategory) => {
    if (cat === 'Calculus (1/2/3)') return <TrendingUp size={16} color="#fbbf24" />;
    if (cat === 'Linear Algebra') return <Grid3x3 size={16} color="#22d3ee" />;
    if (cat.startsWith('Physics')) return <Atom size={16} color="#38bdf8" />;
    if (cat === 'Chemistry') return <FlaskConical size={16} color="#a78bfa" />;
    if (cat === 'Biology') return <Dna size={16} color="#34d399" />;
    return <Code2 size={16} color="#fbbf24" />;
  };

  return (
    <div className="ab-modal-backdrop">
      <div className="ab-modal ab-modal--lg">
        <div className="ab-modal__header">
          <div>
            <h2>Insert or Build Runnable Science Simulation</h2>
            <p>
              Interactive Physics (Mechanics → Quantum), Chemistry, Biology, or build your own model from scratch.
            </p>
          </div>
          <button onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '12px 20px', borderBottom: '1px solid rgba(148,163,184,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div className="ab-chip-list">
            <button
              onClick={() => setActiveCat('All')}
              className={`ab-chip ${activeCat === 'All' ? 'is-active' : ''}`}
            >
              All ({ALL_SIMULATIONS.length})
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c}
                onClick={() => setActiveCat(c)}
                className={`ab-chip ${activeCat === c ? 'is-active' : ''}`}
              >
                {c}
              </button>
            ))}
          </div>
          <button onClick={onOpenBuilder} className="ab-btn ab-btn--emerald">
            <Wrench size={14} /> Build Custom Simulation
          </button>
        </div>

        <div className="ab-modal__body">
          <div className="ab-grid-2">
            {filtered.map((sim) => (
              <button
                key={sim.id}
                onClick={() => onSelect(sim, getDefaultParams(sim))}
                className="ab-tile-btn"
              >
                <div className="ab-row ab-row--between" style={{ width: '100%' }}>
                  <div className="ab-row">
                    {iconFor(sim.category)}
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#ffffff' }}>{sim.title}</div>
                      <div className="ab-muted" style={{ fontSize: 11 }}>{sim.category}</div>
                    </div>
                  </div>
                  <span className="ab-badge">
                    <Play size={12} /> Run
                  </span>
                </div>
                <p className="ab-muted" style={{ margin: 0, lineHeight: 1.4 }}>{sim.description}</p>
                {sim.equationLatex && (
                  <div
                    className="ab-card-box"
                    style={{ width: '100%', padding: '6px 10px', fontSize: 11.5, overflowX: 'auto' }}
                    dangerouslySetInnerHTML={{ __html: renderLatexToHtml(sim.equationLatex, false).html }}
                  />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
