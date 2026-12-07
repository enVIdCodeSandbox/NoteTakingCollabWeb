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
  Target,
  Lock,
  Unlock,
} from 'lucide-react';
import type { EraserMode, ToolType } from '../types/canvas';
import type { KeybindActionId, KeybindMap } from '../lib/keybinds';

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
  effectiveTool?: ToolType;
  setTool: (t: ToolType) => void;
  eraserMode: EraserMode;
  setEraserMode: (m: EraserMode) => void;
  color: string;
  setColor: (c: string) => void;
  size: number;
  setSize: (s: number) => void;
  fixedPenSize?: boolean;
  setFixedPenSize?: (fixed: boolean) => void;
  opacity: number;
  setOpacity: (o: number) => void;
  keybinds: KeybindMap;
  onOpenMath: () => void;
  onInkToMath: () => void;
  onOpenGraph: () => void;
  onQuickDesmos2d: () => void;
  onQuickDesmos3d: () => void;
  onQuickDesmosSci: () => void;
  onOpenSim: () => void;
  onUploadFileClick: () => void;
  onImportSketch: () => void;
}

function DockBtn({
  label,
  shortcut,
  ariaLabel,
  onClick,
  className = '',
  children,
}: {
  label: string;
  shortcut?: string;
  ariaLabel?: string;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel || (shortcut ? `${label} (${shortcut})` : label)}
      onClick={onClick}
      className={`ab-tool-dock__btn ${className}`}
    >
      {children}
      <span className="ab-dock-tooltip" role="tooltip">
        <span className="ab-dock-tooltip__label">{label}</span>
        {shortcut && <kbd className="ab-dock-tooltip__kbd">{shortcut}</kbd>}
      </span>
    </button>
  );
}

export function ToolWheel({
  tool,
  effectiveTool,
  setTool,
  eraserMode,
  setEraserMode,
  color,
  setColor,
  size,
  setSize,
  fixedPenSize = false,
  setFixedPenSize,
  opacity,
  setOpacity,
  keybinds,
  onOpenMath,
  onInkToMath,
  onOpenGraph,
  onQuickDesmos2d,
  onQuickDesmos3d,
  onQuickDesmosSci,
  onOpenSim,
  onUploadFileClick,
  onImportSketch,
}: ToolWheelProps) {
  const [paletteOpen, setPaletteOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 768 : true
  );

  const activeTool = effectiveTool ?? tool;
  const k = (id: KeybindActionId) => keybinds[id] || '';

  const inkTools: { id: ToolType; label: string; keyId: KeybindActionId; icon: React.ReactNode }[] = [
    { id: 'fountain', label: 'Fountain Pen', keyId: 'tool.fountain', icon: <Feather size={16} /> },
    { id: 'pen', label: 'Technical Pen', keyId: 'tool.pen', icon: <Pen size={16} /> },
    { id: 'pencil', label: 'Graphite Pencil', keyId: 'tool.pencil', icon: <Pencil size={16} /> },
    { id: 'highlighter', label: 'Highlighter', keyId: 'tool.highlighter', icon: <Highlighter size={16} /> },
    { id: 'marker', label: 'Chisel Marker', keyId: 'tool.marker', icon: <Paintbrush size={16} /> },
    { id: 'eraser', label: 'Eraser', keyId: 'tool.eraser', icon: <Eraser size={16} /> },
    { id: 'laser', label: 'Laser Pointer', keyId: 'tool.laser', icon: <Target size={16} /> },
    { id: 'lasso', label: 'Lasso Select / Move', keyId: 'tool.lasso', icon: <Lasso size={16} /> },
    { id: 'hand', label: 'Hand / Pan', keyId: 'tool.hand', icon: <Hand size={16} /> },
  ];

  const shapeTools: { id: ToolType; label: string; keyId: KeybindActionId; icon: React.ReactNode }[] = [
    { id: 'line', label: 'Line', keyId: 'tool.line', icon: <Minus size={14} /> },
    { id: 'arrow', label: 'Vector Arrow', keyId: 'tool.arrow', icon: <MoveUpRight size={14} /> },
    { id: 'rect', label: 'Rectangle', keyId: 'tool.rect', icon: <Square size={14} /> },
    { id: 'ellipse', label: 'Circle / Ellipse', keyId: 'tool.ellipse', icon: <Circle size={14} /> },
    { id: 'axes', label: '2D Axes', keyId: 'tool.axes', icon: <Axis3d size={14} /> },
    { id: 'text', label: 'Text Box', keyId: 'tool.text', icon: <Type size={14} /> },
    { id: 'comment', label: 'Pin Comment', keyId: 'tool.comment', icon: <MessageSquarePlus size={14} /> },
  ];

  return (
    <>
      <nav className="ab-tool-dock" aria-label="Drawing and STEM Tools">
        <div className="ab-tool-dock__draw-row">
          <div className="ab-tool-dock__group">
            {inkTools.map((t) => (
              <DockBtn
                key={t.id}
                label={t.label}
                shortcut={k(t.keyId)}
                onClick={() => setTool(t.id)}
                className={`${activeTool === t.id ? 'is-active' : ''} ${t.id === 'laser' ? 'ab-tool-dock__btn--laser' : ''}`}
              >
                {t.icon}
              </DockBtn>
            ))}
          </div>

          <div className="ab-tool-dock__sep" />

          <div className="ab-tool-dock__grid">
            {shapeTools.map((t) => (
              <DockBtn
                key={t.id}
                label={t.label}
                shortcut={k(t.keyId)}
                onClick={() => setTool(t.id)}
                className={`ab-tool-dock__btn--sm ${activeTool === t.id ? 'is-active' : ''}`}
              >
                {t.icon}
              </DockBtn>
            ))}
          </div>
        </div>

        <div className="ab-tool-dock__stem-row">
          <div className="ab-tool-dock__sep ab-hide-mobile" />

          <div className="ab-tool-dock__group">
            <DockBtn
              label="Color & Brush Size"
              onClick={() => setPaletteOpen((v) => !v)}
              className={`ab-mobile-only ${paletteOpen ? 'is-active' : ''}`}
            >
              <Palette size={16} color={color} />
            </DockBtn>
            <DockBtn
              label="Insert Equation Box"
              shortcut={k('action.openMath')}
              ariaLabel="Insert LaTeX Equation"
              onClick={onOpenMath}
              className="ab-tool-dock__btn--math"
            >
              <Sigma size={16} />
            </DockBtn>
            <DockBtn
              label="Ink to LaTeX"
              shortcut={k('action.inkToMath')}
              ariaLabel="Convert Handwritten Ink to LaTeX"
              onClick={onInkToMath}
              className="ab-tool-dock__btn--wand"
            >
              <Wand2 size={16} />
            </DockBtn>
            <DockBtn
              label="Smart Graph / Import"
              shortcut={k('action.openGraph')}
              ariaLabel="Graph Text or Import Desmos"
              onClick={onOpenGraph}
              className="ab-tool-dock__btn--graph"
            >
              <LineChart size={16} />
            </DockBtn>
            <div className="ab-tool-dock__grid">
              <DockBtn
                label="Quick Desmos 2D"
                shortcut={k('action.insertDesmos2d')}
                ariaLabel="Insert Desmos 2D Graph"
                onClick={onQuickDesmos2d}
                className="ab-tool-dock__btn--sm ab-tool-dock__btn--desmos"
              >
                <span className="ab-dock-mini-tag">2D</span>
              </DockBtn>
              <DockBtn
                label="Quick Desmos 3D"
                shortcut={k('action.insertDesmos3d')}
                ariaLabel="Insert Desmos 3D Graph"
                onClick={onQuickDesmos3d}
                className="ab-tool-dock__btn--sm ab-tool-dock__btn--desmos3d"
              >
                <span className="ab-dock-mini-tag">3D</span>
              </DockBtn>
            </div>
            <DockBtn
              label="Desmos Scientific Calc"
              shortcut={k('action.insertDesmosSci')}
              ariaLabel="Insert Desmos Scientific Calculator"
              onClick={onQuickDesmosSci}
              className="ab-tool-dock__btn--desmos-sci"
            >
              <span className="ab-dock-mini-tag">Sci</span>
            </DockBtn>
            <DockBtn
              label="Science Simulation"
              shortcut={k('action.openSim')}
              ariaLabel="Insert or Build Science Simulation"
              onClick={onOpenSim}
              className="ab-tool-dock__btn--sim"
            >
              <Atom size={16} />
            </DockBtn>
            <DockBtn
              label="Upload Media / PDF"
              shortcut={k('action.uploadMedia')}
              ariaLabel="Upload Media or File"
              onClick={onUploadFileClick}
              className="ab-tool-dock__btn--media"
            >
              <ImagePlus size={16} />
            </DockBtn>
            <DockBtn
              label="Import Sketch"
              shortcut={k('action.importSketch')}
              ariaLabel="Import Sketch"
              onClick={onImportSketch}
              className="ab-tool-dock__btn--import"
            >
              <FileUp size={16} />
            </DockBtn>
          </div>
        </div>
      </nav>

      <div className={`ab-palette-bar ${paletteOpen ? '' : 'is-collapsed-mobile'}`} aria-label="Brush Color and Size">
        {activeTool === 'eraser' && (
          <>
            <div className="ab-row" style={{ gap: 4 }}>
              <button
                type="button"
                onClick={() => setEraserMode('partial')}
                className={`ab-chip ${eraserMode === 'partial' ? 'is-active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 11 }}
              >
                Area Cut
              </button>
              <button
                type="button"
                onClick={() => setEraserMode('stroke')}
                className={`ab-chip ${eraserMode === 'stroke' ? 'is-active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 11 }}
              >
                Whole Stroke
              </button>
            </div>
            <div className="ab-palette-bar__sep" />
          </>
        )}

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

        {setFixedPenSize && (
          <button
            type="button"
            onClick={() => setFixedPenSize(!fixedPenSize)}
            aria-label={fixedPenSize ? 'Fixed Pen Size (click to scale with view)' : 'View-Scaled Pen Size (click to fix world size)'}
            title={
              fixedPenSize
                ? 'Fixed world pen size (does not change when zooming). Click to scale with view.'
                : 'Pen size scales with zoom view. Click to keep pen size fixed.'
            }
            className={`ab-btn ab-btn--xs ${fixedPenSize ? 'ab-btn--primary' : 'ab-btn--ghost'}`}
            style={{ padding: '2px 7px', fontSize: 11, gap: 4, borderRadius: 999 }}
          >
            {fixedPenSize ? <Lock size={11} /> : <Unlock size={11} />}
            <span>{fixedPenSize ? 'Fixed' : 'View'}</span>
          </button>
        )}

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
