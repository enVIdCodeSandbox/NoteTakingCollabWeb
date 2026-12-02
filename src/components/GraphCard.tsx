'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, ZoomIn, ZoomOut, Edit3, Trash2, Box, LineChart } from 'lucide-react';
import type { GraphObject } from '../types/canvas';
import { drawGraphToCanvas } from '../lib/graphRenderer';

interface GraphCardProps {
  obj: GraphObject;
  liveGraphTimes: React.MutableRefObject<Map<string, number>>;
  onUpdate: (updated: GraphObject) => void;
  onEdit: (obj: GraphObject) => void;
  onDelete: () => void;
  onStartDrag: (e: React.PointerEvent) => void;
  selected: boolean;
  onSelect: () => void;
}

export function GraphCard({
  obj,
  liveGraphTimes,
  onUpdate,
  onEdit,
  onDelete,
  onStartDrag,
  selected,
  onSelect,
}: GraphCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const orbitRef = useRef<{ startX: number; startY: number; yaw: number; pitch: number } | null>(null);
  const [hoverPt, setHoverPt] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let t = liveGraphTimes.current.get(obj.id) ?? 0;
      if (obj.animated && obj.playing !== false) {
        t += dt;
        liveGraphTimes.current.set(obj.id, t);
      }
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawGraphToCanvas(ctx, canvas.width, canvas.height, obj, t);
        }
      }
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [obj, liveGraphTimes]);

  const zoomRange = (factor: number) => {
    const cx = (obj.xRange[0] + obj.xRange[1]) * 0.5;
    const cy = (obj.yRange[0] + obj.yRange[1]) * 0.5;
    const hw = ((obj.xRange[1] - obj.xRange[0]) * 0.5) * factor;
    const hh = ((obj.yRange[1] - obj.yRange[0]) * 0.5) * factor;
    onUpdate({
      ...obj,
      xRange: [cx - hw, cx + hw],
      yRange: [cy - hh, cy + hh],
    });
  };

  return (
    <div
      onPointerDown={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className={`ab-sim-card ab-graph-card ${selected ? 'is-selected' : ''}`}
    >
      <div onPointerDown={onStartDrag} className="ab-sim-card__header">
        <div className="ab-sim-card__title">
          {obj.dimension === '3d' ? <Box size={13} color="#a78bfa" /> : <LineChart size={13} color="#38bdf8" />}
          <span className="ab-truncate">{obj.title}</span>
          <span className={`ab-badge ${obj.dimension === '3d' ? 'ab-badge--violet' : ''}`} style={{ padding: '1px 6px', fontSize: 10 }}>
            {obj.dimension.toUpperCase()}
          </span>
        </div>
        <div className="ab-sim-card__actions" onPointerDown={(e) => e.stopPropagation()}>
          {obj.animated && (
            <>
              <button
                title={obj.playing !== false ? 'Pause' : 'Play'}
                onClick={() => onUpdate({ ...obj, playing: obj.playing === false })}
                className={obj.playing !== false ? 'is-playing' : 'is-paused'}
              >
                {obj.playing !== false ? <Pause size={13} /> : <Play size={13} />}
              </button>
              <button
                title="Reset time t=0"
                onClick={() => liveGraphTimes.current.set(obj.id, 0)}
              >
                <RotateCcw size={13} />
              </button>
            </>
          )}
          <button title="Zoom In" onClick={() => zoomRange(0.75)}>
            <ZoomIn size={13} />
          </button>
          <button title="Zoom Out" onClick={() => zoomRange(1.33)}>
            <ZoomOut size={13} />
          </button>
          <button title="Edit Prompt / Equations" onClick={() => onEdit(obj)}>
            <Edit3 size={13} color="#7dd3fc" />
          </button>
          <button title="Delete Graph" onClick={onDelete}>
            <Trash2 size={13} color="#fb7185" />
          </button>
        </div>
      </div>

      <div
        className="ab-sim-card__stage"
        style={{ cursor: obj.dimension === '3d' ? 'grab' : 'crosshair' }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onSelect();
          if (obj.dimension === '3d') {
            orbitRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              yaw: obj.yaw ?? 0.72,
              pitch: obj.pitch ?? 0.52,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerMove={(e) => {
          if (orbitRef.current) {
            const dx = e.clientX - orbitRef.current.startX;
            const dy = e.clientY - orbitRef.current.startY;
            onUpdate({
              ...obj,
              yaw: orbitRef.current.yaw + dx * 0.01,
              pitch: Math.max(-1.2, Math.min(1.4, orbitRef.current.pitch + dy * 0.01)),
            });
            return;
          }
          if (obj.dimension === '2d') {
            const rect = e.currentTarget.getBoundingClientRect();
            const ux = (e.clientX - rect.left) / Math.max(1, rect.width);
            const uy = 1 - (e.clientY - rect.top) / Math.max(1, rect.height);
            setHoverPt({
              x: obj.xRange[0] + ux * (obj.xRange[1] - obj.xRange[0]),
              y: obj.yRange[0] + uy * (obj.yRange[1] - obj.yRange[0]),
            });
          }
        }}
        onPointerUp={() => {
          orbitRef.current = null;
        }}
        onPointerLeave={() => {
          orbitRef.current = null;
          setHoverPt(null);
        }}
      >
        <canvas
          ref={canvasRef}
          width={Math.max(260, Math.round(obj.width))}
          height={Math.max(180, Math.round(obj.height - 32))}
        />
        {hoverPt && obj.dimension === '2d' && (
          <div className="ab-graph-card__coords">
            ({hoverPt.x.toFixed(2)}, {hoverPt.y.toFixed(2)})
          </div>
        )}
      </div>
    </div>
  );
}
