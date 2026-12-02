'use client';

import React from 'react';
import { RotateCcw, AlertTriangle } from 'lucide-react';

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="ab-modal-backdrop" style={{ background: '#070b14' }}>
      <div className="ab-modal ab-modal--sm">
        <div className="ab-modal__header">
          <div className="ab-row">
            <AlertTriangle size={18} color="#fbbf24" />
            <div>
              <h2>AxiomBoard Recovered From an Error</h2>
              <p>Your notebooks and strokes are safely saved in SQLite.</p>
            </div>
          </div>
        </div>
        <div className="ab-modal__body">
          <div className="ab-card-box ab-mono" style={{ fontSize: 12, color: '#fda4af', wordBreak: 'break-word' }}>
            {error?.message || 'Unexpected rendering error.'}
          </div>
        </div>
        <div className="ab-modal__footer">
          <button
            onClick={() => {
              reset();
              window.location.reload();
            }}
            className="ab-btn ab-btn--primary"
          >
            <RotateCcw size={14} /> Reload Workspace
          </button>
        </div>
      </div>
    </div>
  );
}
