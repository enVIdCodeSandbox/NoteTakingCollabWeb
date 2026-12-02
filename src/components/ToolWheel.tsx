'use client';

import React, { useState } from 'react';
import {
  Pen,
  Feather,
  Pencil,
  Highlighter,
  Paintbrush,
  Eraser,
  Lasso,
  Hand,
  Minus,
  MoveUpRight,
  Square,
  Circle,
  Axis3d,
  Type,
  Sigma,
  Atom,
  ImagePlus,
  MessageSquarePlus,
  Palette,
  LineChart,
  Wand2,
  FileUp,
} from 'lucide-react';
import type { ToolType } from '../types/canvas';

const PALETTE = [
  '#f8fafc',
  '#38bdf8',
  '#818cf8',
  '#f472b6',
  '#fb7185',
  '#fb923c',
  '#fbbf24',
  '#34d399',
  '#22d3ee',
  '#0f172a',
];

interface ToolWheelProps {
  tool: ToolType;
  setTool: (t: ToolType) => void;
  color: string;
  setColor: (c: string) => void;
  size: number;
  setSize: (s: number) => void;
  opacity: number;
  setOpacity: (o: number) => void;
  onOpenMath: () => void;
  onInkToMath: () => void;
  onOpenSim: () => void;
  onOpenGraph: () => void;
  onUploadFileClick: () => void;
  onImportSketch: () => void;
}

export function ToolWheel({
  tool,
  setTool,
  color,
  setColor,
  size,
  setSize,
  opacity,
  setOpacity,
  onOpenMath,
  onInkToMath,
  onOpenSim,
  onOpenGraph,
  onUploadFileClick,
  onImportSketch,
}: ToolWheelProps) {
  const [paletteOpen, setPaletteOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 768 : true
  );

  const inkTools: { id: ToolType; label: string; icon: React.ReactNode }[] = [
    { id: 'fountain', label: 'Fountain Pen (Pressure)', icon: <Feather size={16} /> },
    { id: 'pen', label: 'Technical Pen', icon: <Pen size={16} /> },
    { id: 'pencil', label: 'Graphite Pencil', icon: <Pencil size={16} /> },
    { id: 'highlighter', label: 'Highlighter', icon: <Highlighter size={16} /> },
    { id: 'marker', label: 'Chisel Marker', icon: <Paintbrush size={16} /> },
    { id: 'eraser', label: 'Stroke Eraser', icon: <Eraser size={16} /> },
    { id: 'lasso', label: 'Lasso Select Ink / Move Objects (Convert Ink → LaTeX)', icon: <Lasso size={16} /> },
    { id: 'hand', label: 'Pan Canvas (Space)', icon: <Hand size={16} /> },
  ];

  const shapeTools: { id: ToolType; label: string; icon: React.ReactNode }[] = [
    { id: 'line', label: 'Line', icon: <Minus size={14} /> },
    { id: 'arrow', label: 'Vector Arrow', icon: <MoveUpRight size={14} /> },
    { id: 'rect', label: 'Rectangle', icon: <Square size={14} /> },
    { id: 'ellipse', label: 'Circle / Ellipse', icon: <Circle size={14} /> },
    { id: 'axes', label: '2D Coordinate Axes', icon: <Axis3d size={14} /> },
    { id: 'text', label: 'Text Box', icon: <Type size={14} /> },
    { id: 'comment', label: 'Pin Comment (View/Comment/Edit)', icon: <MessageSquarePlus size={14} /> },
  ];

  return (
    <>
      <nav className="ab-tool-dock" aria-label="Drawing and STEM Tools">
        <div className="ab-tool-dock__group">
          {inkTools.map((t) => (
            <button
              key={t.id}
              title={t.label}
              aria-label={t.label}
              onClick={() => setTool(t.id)}
              className={`ab-tool-dock__btn ${tool === t.id ? 'is-active' : ''}`}
            >
              {t.icon}
            </button>
          ))}
        </div>

        <div className="ab-tool-dock__sep" />

        <div className="ab-tool-dock__grid">
          {shapeTools.map((t) => (
            <button
              key={t.id}
              title={t.label}
              aria-label={t.label}
              onClick={() => setTool(t.id)}
              className={`ab-tool-dock__btn ab-tool-dock__btn--sm ${tool === t.id ? 'is-active' : ''}`}
            >
              {t.icon}
            </button>
          ))}
        </div>

        <div className="ab-tool-dock__sep" />

        <div className="ab-tool-dock__group">
          <button
            title="Toggle Color & Brush Size"
            aria-label="Toggle Color and Brush Size"
            onClick={() => setPaletteOpen((v) => !v)}
            className={`ab-tool-dock__btn ab-mobile-only ${paletteOpen ? 'is-active' : ''}`}
          >
            <Palette size={16} color={color} />
          </button>
          <button
            title="Insert LaTeX Math / Physics Equation (Shortcut: L)"
            aria-label="Insert LaTeX Equation (L)"
            onClick={onOpenMath}
            className="ab-tool-dock__btn ab-tool-dock__btn--math"
          >
            <Sigma size={16} />
          </button>
          <button
            title="Convert Handwritten Ink to Crisp LaTeX"
            aria-label="Convert Handwritten Ink to LaTeX"
            onClick={onInkToMath}
            className="ab-tool-dock__btn ab-tool-dock__btn--wand"
          >
            <Wand2 size={16} />
          </button>
          <button
            title="Graph Human Math/Physics Text or Import Desmos (2D & 3D)"
            aria-label="Graph Text or Import Desmos"
            onClick={onOpenGraph}
            className="ab-tool-dock__btn ab-tool-dock__btn--graph"
          >
            <LineChart size={16} />
          </button>
          <button
            title="Insert or Build Runnable Science Simulation"
            aria-label="Insert or Build Science Simulation"
            onClick={onOpenSim}
            className="ab-tool-dock__btn ab-tool-dock__btn--sim"
          >
            <Atom size={16} />
          </button>
          <button
            title="Upload Image, Video, PDF, or File"
            aria-label="Upload Media or File"
            onClick={onUploadFileClick}
            className="ab-tool-dock__btn ab-tool-dock__btn--media"
          >
            <ImagePlus size={16} />
          </button>
          <button
            title="Import Sketch (Freeform, Concepts, SVG, PDF, Xournal++, Image)"
            aria-label="Import Sketch"
            onClick={onImportSketch}
            className="ab-tool-dock__btn ab-tool-dock__btn--import"
          >
            <FileUp size={16} />
          </button>
        </div>
      </nav>

      <div className={`ab-palette-bar ${paletteOpen ? '' : 'is-collapsed-mobile'}`} aria-label="Brush Color and Size">
        <div className="ab-palette-bar__swatches">
          {PALETTE.map((c) => (
            <button
              key={c}
              title={c}
              aria-label={`Color ${c}`}
              onClick={() => setColor(c)}
              style={{ backgroundColor: c }}
              className={`ab-palette-bar__swatch ${
                color.toLowerCase() === c.toLowerCase() ? 'is-active' : ''
              }`}
            />
          ))}
          <input
            type="color"
            title="Custom Color"
            aria-label="Custom Color Picker"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            style={{ width: 24, height: 24, borderRadius: '50%', background: 'transparent', border: 'none', cursor: 'pointer' }}
          />
        </div>

        <div className="ab-palette-bar__sep" />

        <label className="ab-palette-bar__slider">
          <span style={{ width: 32 }}>{size}px</span>
          <input
            type="range"
            aria-label="Brush Size"
            min={1}
            max={36}
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
          />
        </label>

        <label className="ab-palette-bar__slider">
          <span style={{ width: 34 }}>{Math.round(opacity * 100)}%</span>
          <input
            type="range"
            aria-label="Brush Opacity"
            min={0.15}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
          />
        </label>
      </div>
    </>
  );
}
