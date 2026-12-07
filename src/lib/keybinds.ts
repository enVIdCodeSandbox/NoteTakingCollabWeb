import type { StylusButtonAction, StylusButtonMap } from '../types/canvas';

export type KeybindCategory =
  | 'Drawing Tools'
  | 'Shapes & Annotations'
  | 'STEM & Modals'
  | 'Canvas & History';

export type KeybindActionId =
  | 'tool.fountain'
  | 'tool.pen'
  | 'tool.pencil'
  | 'tool.highlighter'
  | 'tool.marker'
  | 'tool.eraser'
  | 'tool.laser'
  | 'tool.lasso'
  | 'tool.hand'
  | 'tool.line'
  | 'tool.arrow'
  | 'tool.rect'
  | 'tool.ellipse'
  | 'tool.axes'
  | 'tool.text'
  | 'tool.comment'
  | 'action.openMath'
  | 'action.inkToMath'
  | 'action.openGraph'
  | 'action.insertDesmos2d'
  | 'action.insertDesmos3d'
  | 'action.insertDesmosSci'
  | 'action.openSim'
  | 'action.importSketch'
  | 'action.uploadMedia'
  | 'action.openExport'
  | 'action.openShare'
  | 'action.toggleLayers'
  | 'action.openKeybinds'
  | 'action.undo'
  | 'action.redo'
  | 'action.zoomIn'
  | 'action.zoomOut'
  | 'action.zoomReset'
  | 'action.brushLarger'
  | 'action.brushSmaller';

export interface KeybindDef {
  id: KeybindActionId;
  label: string;
  category: KeybindCategory;
  defaultCombo: string;
}

export const KEYBIND_DEFS: KeybindDef[] = [
  // Drawing Tools
  { id: 'tool.fountain', label: 'Fountain Pen (Pressure)', category: 'Drawing Tools', defaultCombo: 'P' },
  { id: 'tool.pen', label: 'Technical Pen', category: 'Drawing Tools', defaultCombo: 'Shift+P' },
  { id: 'tool.pencil', label: 'Graphite Pencil', category: 'Drawing Tools', defaultCombo: 'N' },
  { id: 'tool.highlighter', label: 'Highlighter', category: 'Drawing Tools', defaultCombo: 'K' },
  { id: 'tool.marker', label: 'Chisel Marker', category: 'Drawing Tools', defaultCombo: 'B' },
  { id: 'tool.eraser', label: 'Eraser (Partial / Stroke)', category: 'Drawing Tools', defaultCombo: 'E' },
  { id: 'tool.laser', label: 'Laser Pointer', category: 'Drawing Tools', defaultCombo: 'Q' },
  { id: 'tool.lasso', label: 'Lasso Select Ink / Move', category: 'Drawing Tools', defaultCombo: 'V' },
  { id: 'tool.hand', label: 'Hand / Pan Canvas', category: 'Drawing Tools', defaultCombo: 'H' },

  // Shapes & Annotations
  { id: 'tool.line', label: 'Line', category: 'Shapes & Annotations', defaultCombo: '\\' },
  { id: 'tool.arrow', label: 'Vector Arrow', category: 'Shapes & Annotations', defaultCombo: 'A' },
  { id: 'tool.rect', label: 'Rectangle', category: 'Shapes & Annotations', defaultCombo: 'R' },
  { id: 'tool.ellipse', label: 'Circle / Ellipse', category: 'Shapes & Annotations', defaultCombo: 'O' },
  { id: 'tool.axes', label: '2D Coordinate Axes', category: 'Shapes & Annotations', defaultCombo: 'X' },
  { id: 'tool.text', label: 'Text Box', category: 'Shapes & Annotations', defaultCombo: 'T' },
  { id: 'tool.comment', label: 'Pin Comment', category: 'Shapes & Annotations', defaultCombo: 'C' },

  // STEM & Modals
  { id: 'action.openMath', label: 'Insert Equation Box (Desmos-Style)', category: 'STEM & Modals', defaultCombo: 'L' },
  { id: 'action.inkToMath', label: 'Convert Handwritten Ink to LaTeX', category: 'STEM & Modals', defaultCombo: 'M' },
  { id: 'action.openGraph', label: 'Graph Text / Import Desmos', category: 'STEM & Modals', defaultCombo: 'G' },
  { id: 'action.insertDesmos2d', label: 'Quick Insert Desmos 2D', category: 'STEM & Modals', defaultCombo: 'Alt+2' },
  { id: 'action.insertDesmos3d', label: 'Quick Insert Desmos 3D', category: 'STEM & Modals', defaultCombo: 'Alt+3' },
  { id: 'action.insertDesmosSci', label: 'Quick Insert Desmos Scientific', category: 'STEM & Modals', defaultCombo: 'Alt+1' },
  { id: 'action.openSim', label: 'Insert / Build Science Simulation', category: 'STEM & Modals', defaultCombo: 'S' },
  { id: 'action.importSketch', label: 'Import Sketch (Freeform / Concepts / SVG)', category: 'STEM & Modals', defaultCombo: 'I' },
  { id: 'action.uploadMedia', label: 'Upload Image, Video, PDF, or File', category: 'STEM & Modals', defaultCombo: 'U' },
  { id: 'action.openExport', label: 'Export Notebook / Video', category: 'STEM & Modals', defaultCombo: 'Ctrl+E' },
  { id: 'action.openShare', label: 'Share & Permissions', category: 'STEM & Modals', defaultCombo: 'Ctrl+Shift+S' },
  { id: 'action.toggleLayers', label: 'Toggle Layers & Page Setup', category: 'STEM & Modals', defaultCombo: 'Ctrl+Shift+L' },
  { id: 'action.openKeybinds', label: 'Open Keybinds Settings', category: 'STEM & Modals', defaultCombo: 'Ctrl+/' },

  // Canvas & History
  { id: 'action.undo', label: 'Undo', category: 'Canvas & History', defaultCombo: 'Ctrl+Z' },
  { id: 'action.redo', label: 'Redo', category: 'Canvas & History', defaultCombo: 'Ctrl+Y' },
  { id: 'action.zoomIn', label: 'Zoom In', category: 'Canvas & History', defaultCombo: '=' },
  { id: 'action.zoomOut', label: 'Zoom Out', category: 'Canvas & History', defaultCombo: '-' },
  { id: 'action.zoomReset', label: 'Reset View (100%)', category: 'Canvas & History', defaultCombo: '0' },
  { id: 'action.brushLarger', label: 'Increase Brush Size', category: 'Canvas & History', defaultCombo: ']' },
  { id: 'action.brushSmaller', label: 'Decrease Brush Size', category: 'Canvas & History', defaultCombo: '[' },
];

export type KeybindMap = Record<KeybindActionId, string>;

export function getDefaultKeybinds(): KeybindMap {
  const out = {} as KeybindMap;
  for (const def of KEYBIND_DEFS) {
    out[def.id] = def.defaultCombo;
  }
  return out;
}

export function mergeKeybinds(raw?: Record<string, unknown> | null): KeybindMap {
  const base = getDefaultKeybinds();
  if (!raw || typeof raw !== 'object') return base;
  for (const def of KEYBIND_DEFS) {
    const val = raw[def.id];
    if (typeof val === 'string') {
      base[def.id] = val.trim();
    }
  }
  return base;
}

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS']);

export function normalizeEventCombo(e: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(e.key)) return null;

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');

  let keyName = e.key;
  if (keyName === ' ') keyName = 'Space';
  else if (keyName.length === 1 && /[a-z]/i.test(keyName)) keyName = keyName.toUpperCase();

  // Include Shift for letters/named keys, or when combined with Ctrl/Alt (avoid Shift+? on US keyboards)
  const isShiftedPunct = keyName.length === 1 && !/[A-Z0-9]/.test(keyName) && !e.ctrlKey && !e.metaKey && !e.altKey;
  if (e.shiftKey && !isShiftedPunct) {
    parts.push('Shift');
  }

  parts.push(keyName);
  return parts.join('+');
}

export function matchKeybind(e: KeyboardEvent, map: KeybindMap): KeybindActionId | null {
  const combo = normalizeEventCombo(e);
  if (!combo) return null;

  for (const def of KEYBIND_DEFS) {
    const bound = map[def.id];
    if (bound && bound.toLowerCase() === combo.toLowerCase()) {
      return def.id;
    }
  }

  // Standard Ctrl+Shift+Z bonus alias for Redo if Ctrl+Y is default
  if (combo === 'Ctrl+Shift+Z' && map['action.redo'] === 'Ctrl+Y') {
    return 'action.redo';
  }
  return null;
}

export function formatShortcutHint(map: KeybindMap, id: KeybindActionId): string {
  const val = map[id];
  return val ? ` (${val})` : '';
}

export const STYLUS_ACTION_OPTIONS: { value: StylusButtonAction; label: string }[] = [
  { value: 'eraser', label: 'Eraser (Temporary)' },
  { value: 'hand', label: 'Pan / Move Canvas (Temporary)' },
  { value: 'lasso', label: 'Lasso Select (Temporary)' },
  { value: 'laser', label: 'Laser Pointer (Temporary)' },
  { value: 'none', label: 'Disabled' },
];

export function getDefaultStylusBindings(): StylusButtonMap {
  return {
    barrel1: 'eraser',
    barrel2: 'hand',
    eraserEnd: 'eraser',
  };
}

export function mergeStylusBindings(raw?: Record<string, unknown> | null): StylusButtonMap {
  const base = getDefaultStylusBindings();
  if (!raw || typeof raw !== 'object') return base;
  const valid = new Set<StylusButtonAction>(['none', 'eraser', 'hand', 'lasso', 'laser']);
  if (valid.has(raw.barrel1 as StylusButtonAction)) base.barrel1 = raw.barrel1 as StylusButtonAction;
  if (valid.has(raw.barrel2 as StylusButtonAction)) base.barrel2 = raw.barrel2 as StylusButtonAction;
  if (valid.has(raw.eraserEnd as StylusButtonAction)) base.eraserEnd = raw.eraserEnd as StylusButtonAction;
  return base;
}
