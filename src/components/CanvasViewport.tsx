'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, FileText, Download, Edit3, MessageSquare, CheckCircle2, Sparkles, ExternalLink, Lock, Unlock, Wand2, X, Keyboard, Check, Copy, Camera, Frame } from 'lucide-react';
import type {
  CanvasComment,
  CanvasObject,
  CollaboratorPresence,
  DesmosObject,
  EraserMode,
  GraphObject,
  MathObject,
  NotebookDocument,
  SimulationObject,
  Stroke,
  StylusButtonMap,
  TextObject,
  ToolType,
  Viewport,
} from '../types/canvas';
import {
  clampPointToPagedBounds,
  clampRectToPagedBounds,
  drawPaperBackground,
  drawStroke,
  getPageNumberAtWorldY,
  getPageStride,
  getStrokeBBox,
  getViewportWorldBounds,
  intersectsBounds,
  isPointInsidePagedArea,
  PAGE_OFFSET_X,
  PAGE_OFFSET_Y,
} from '../lib/renderer';
import {
  DESMOS_SPECIAL_SYMBOLS,
  renderLatexToHtml,
  splitTopLevelLatexLines,
} from '../lib/latex';
import { eraseStrokesPartial } from '../lib/eraser';
import { interpretHumanMath } from '../lib/mathInterpreter';
import { captureSingleDesmosCard } from '../lib/captureDesmos';
import { SimulationCard } from './SimulationCard';
import { GraphCard } from './GraphCard';
import { DesmosEquationLines, type DesmosEquationLinesHandle } from './DesmosEquationLines';

interface CanvasViewportProps {
  doc: NotebookDocument;
  viewport: Viewport;
  setViewport: React.Dispatch<React.SetStateAction<Viewport>>;
  tool: ToolType;
  eraserMode?: EraserMode;
  stylusBindings?: StylusButtonMap;
  doubleClickEquation?: boolean;
  middleClickPan?: boolean;
  onEffectiveToolChange?: (effectiveTool: ToolType) => void;
  autoFocusMathTrigger?: { id: string; nonce: number } | null;
  color: string;
  size: number;
  fixedPenSize?: boolean;
  opacity: number;
  activeLayerId: string;
  readOnly: boolean;
  canComment: boolean;
  anyModalOpen?: boolean;
  peers: CollaboratorPresence[];
  remoteLiveStrokes: Record<string, Stroke>;
  liveSimStates: React.MutableRefObject<Map<string, any>>;
  liveGraphTimes: React.MutableRefObject<Map<string, number>>;
  onCommitStroke: (stroke: Stroke) => void;
  onLiveStroke: (stroke: Stroke | null) => void;
  onEraseStrokes: (ids: string[]) => void;
  onReplaceStrokesPartial?: (deletedIds: string[], addedStrokes: Stroke[]) => void;
  selectedStrokeIds: string[];
  onSelectStrokeIds: (ids: string[]) => void;
  onMoveStrokes: (ids: string[], dx: number, dy: number) => void;
  onConvertStrokesToMath: (ids: string[]) => void;
  onUpsertObject: (obj: CanvasObject) => void;
  onDeleteObject: (id: string) => void;
  onEditMath: (obj: MathObject) => void;
  onEditBuilder: (obj: SimulationObject) => void;
  onEditGraph: (obj: GraphObject) => void;
  onGraphFromText: (text: string, sourceObj: CanvasObject) => void;
  onAddCommentAt: (pt: { x: number; y: number }) => void;
  onUpsertComment: (c: CanvasComment) => void;
  onDeleteComment: (id: string) => void;
  onEnsurePageCount?: (minPages: number) => void;
  onBlockedOutsidePage?: () => void;
  onToast?: (msg: string) => void;
  onCursorMove: (pt: { x: number; y: number }) => void;
  onDropFiles: (files: FileList, worldPt: { x: number; y: number }) => void;
}

const INK_TOOLS = new Set([
  'pen',
  'fountain',
  'pencil',
  'highlighter',
  'marker',
  'line',
  'arrow',
  'rect',
  'ellipse',
  'axes',
]);

function pointInPolygon(pt: { x: number; y: number }, poly: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function AutoSizedMathPreview({
  obj,
  readOnly,
  onAutoResize,
}: {
  obj: MathObject;
  readOnly: boolean;
  onAutoResize: (nextW: number, nextH: number) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const lastAppliedKeyRef = useRef('');

  useEffect(() => {
    const el = ref.current;
    if (!el || readOnly) return;
    const raf = requestAnimationFrame(() => {
      if (!ref.current) return;
      const katexEl = (ref.current.querySelector('.katex') as HTMLElement | null) || ref.current;
      const contentW = Math.max(ref.current.scrollWidth, katexEl.scrollWidth);
      const contentH = Math.max(ref.current.scrollHeight, katexEl.scrollHeight);
      const neededW = Math.max(260, Math.min(960, Math.ceil(contentW + 40)));
      const neededH = Math.max(84, Math.ceil(contentH + 28));
      const key = `${obj.id}:${obj.latex}:${obj.fontSize}:${neededW}x${neededH}`;
      if (lastAppliedKeyRef.current === key) return;
      const needsGrow = neededW > obj.width + 2 || neededH > obj.height + 2;
      const lineCount = splitTopLevelLatexLines(obj.latex || '').length;
      const needsTighten = lineCount > 1 && Math.abs(neededH - obj.height) > 10;
      if (needsGrow || needsTighten) {
        lastAppliedKeyRef.current = key;
        onAutoResize(Math.max(obj.width, neededW), neededH);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [obj.id, obj.latex, obj.fontSize, obj.width, obj.height, obj.displayMode, readOnly, onAutoResize]);

  return (
    <div
      ref={ref}
      dangerouslySetInnerHTML={{
        __html: renderLatexToHtml(obj.latex || String.raw`\text{Double-click to type math...}`, obj.displayMode).html,
      }}
    />
  );
}

export function CanvasViewport({
  doc,
  viewport,
  setViewport,
  tool,
  eraserMode = 'partial',
  stylusBindings,
  doubleClickEquation = true,
  middleClickPan = false,
  onEffectiveToolChange,
  autoFocusMathTrigger,
  color,
  size,
  fixedPenSize = false,
  opacity,
  activeLayerId,
  readOnly,
  canComment,
  anyModalOpen = false,
  peers,
  remoteLiveStrokes,
  liveSimStates,
  liveGraphTimes,
  onCommitStroke,
  onLiveStroke,
  onEraseStrokes,
  onReplaceStrokesPartial,
  selectedStrokeIds,
  onSelectStrokeIds,
  onMoveStrokes,
  onConvertStrokesToMath,
  onUpsertObject,
  onDeleteObject,
  onEditMath,
  onEditBuilder,
  onEditGraph,
  onGraphFromText,
  onAddCommentAt,
  onUpsertComment,
  onDeleteComment,
  onEnsurePageCount,
  onBlockedOutsidePage,
  onToast,
  onCursorMove,
  onDropFiles,
}: CanvasViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const laserCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cursorRingRef = useRef<HTMLDivElement | null>(null);
  const [dims, setDims] = useState({ w: 1200, h: 800 });
  const [selectedObjId, setSelectedObjId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingMathId, setEditingMathId] = useState<string | null>(null);
  const [showInlineSymPad, setShowInlineSymPad] = useState(false);
  const desmosEqRef = useRef<DesmosEquationLinesHandle | null>(null);
  const [openCommentId, setOpenCommentId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [spaceDown, setSpaceDown] = useState(false);
  const [unlockedDesmos, setUnlockedDesmos] = useState<Record<string, boolean>>({});
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [stylusOverrideTool, setStylusOverrideTool] = useState<ToolType | null>(null);

  const activeStrokeRef = useRef<Stroke | null>(null);
  const prevEraseWorldPtRef = useRef<{ x: number; y: number } | null>(null);
  const laserTrailRef = useRef<{ x: number; y: number; t: number }[]>([]);
  const lastLaserSampleRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastLaserMovingAtRef = useRef<number>(0);
  const laserOpacityRef = useRef<number>(0);
  const laserRafRef = useRef<number | null>(null);
  const lassoPathRef = useRef<{ x: number; y: number }[] | null>(null);
  const draggingStrokesRef = useRef<{
    ids: string[];
    startWorld: { x: number; y: number };
    dx: number;
    dy: number;
  } | null>(null);
  const panningRef = useRef<{ startX: number; startY: number; vpX: number; vpY: number } | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; midX: number; midY: number; vp: Viewport } | null>(null);
  const draggingObjRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    axis?: 'both' | 'x' | 'y';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) setDims({ w: Math.max(1, Math.floor(r.width)), h: Math.max(1, Math.floor(r.height)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const effectiveTool: ToolType = stylusOverrideTool ?? tool;

  useEffect(() => {
    onEffectiveToolChange?.(effectiveTool);
  }, [effectiveTool, onEffectiveToolChange]);

  useEffect(() => {
    if (!autoFocusMathTrigger) return;
    setSelectedObjId(autoFocusMathTrigger.id);
    setEditingMathId(autoFocusMathTrigger.id);
    setShowInlineSymPad(false);
    requestAnimationFrame(() => {
      desmosEqRef.current?.focusLine(0);
    });
  }, [autoFocusMathTrigger]);

  const resolveStylusOverride = (buttons: number, pointerType: string): ToolType | null => {
    const map = stylusBindings || { barrel1: 'eraser', barrel2: 'hand', eraserEnd: 'eraser' };
    if ((buttons & 32) !== 0 && map.eraserEnd !== 'none') return map.eraserEnd;
    if ((buttons & 2) !== 0 && (pointerType === 'pen' || pointerType === 'mouse') && map.barrel1 !== 'none') {
      return map.barrel1;
    }
    if ((buttons & 4) !== 0 && map.barrel2 !== 'none' && (pointerType === 'pen' || middleClickPan)) {
      return map.barrel2;
    }
    return null;
  };

  const syncStylusButtonState = (e: React.PointerEvent<HTMLDivElement>) => {
    const next = resolveStylusOverride(e.buttons, e.pointerType);
    if (next !== stylusOverrideTool) {
      if (activeStrokeRef.current && next !== null) {
        const finished = activeStrokeRef.current;
        activeStrokeRef.current = null;
        onLiveStroke(null);
        if (finished.points.length >= 2) onCommitStroke(finished);
      }
      if (panningRef.current && next !== 'hand') {
        panningRef.current = null;
      }
      setStylusOverrideTool(next);
    }
    return next ?? tool;
  };

  const updateCursorRing = (clientX: number, clientY: number, curTool: ToolType, visible: boolean) => {
    const ring = cursorRingRef.current;
    const stage = containerRef.current;
    if (!ring || !stage) return;
    const isBrush =
      curTool === 'pen' ||
      curTool === 'fountain' ||
      curTool === 'pencil' ||
      curTool === 'highlighter' ||
      curTool === 'marker';
    const isEraser = curTool === 'eraser';
    const isLaser = curTool === 'laser';
    if (!visible || (!isBrush && !isEraser && !isLaser) || anyModalOpen) {
      ring.style.display = 'none';
      return;
    }
    const rect = stage.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const effectiveStrokeSize = fixedPenSize ? size : Math.max(0.08, size / Math.max(0.1, viewport.zoom));
    let diam = Math.max(4, effectiveStrokeSize * viewport.zoom);
    if (isEraser) {
      diam = Math.max(12, size * 1.6) * 2;
      ring.dataset.kind = 'eraser';
      ring.style.borderColor = '#fb7185';
      ring.style.backgroundColor = 'rgba(244, 63, 94, 0.1)';
    } else if (isLaser) {
      diam = 12;
      ring.dataset.kind = 'laser';
      ring.style.borderColor = '#fb7185';
      ring.style.backgroundColor = 'rgba(244, 63, 94, 0.35)';
    } else {
      ring.dataset.kind = 'brush';
      ring.style.borderColor = color;
      ring.style.backgroundColor = 'transparent';
    }
    ring.style.display = 'block';
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    ring.style.width = `${diam}px`;
    ring.style.height = `${diam}px`;
  };

  const ensureLaserLoop = () => {
    if (laserRafRef.current !== null) return;
    const tick = () => {
      const lc = laserCanvasRef.current;
      if (!lc) {
        laserRafRef.current = null;
        return;
      }
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(dims.w * dpr);
      const targetH = Math.round(dims.h * dpr);
      if (lc.width !== targetW || lc.height !== targetH) {
        lc.width = targetW;
        lc.height = targetH;
      }
      const lctx = lc.getContext('2d');
      if (!lctx) {
        laserRafRef.current = null;
        return;
      }
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lctx.clearRect(0, 0, dims.w, dims.h);

      const now = performance.now();
      const idleMs = now - lastLaserMovingAtRef.current;
      if (idleMs > 110) {
        laserOpacityRef.current = Math.max(0, 1 - (idleMs - 110) / 360);
      }

      const maxAgeMs = 420;
      laserTrailRef.current = laserTrailRef.current.filter((pt) => now - pt.t <= maxAgeMs);
      const pts = laserTrailRef.current;
      const masterAlpha = laserOpacityRef.current;

      if (pts.length > 0 && masterAlpha > 0.01) {
        lctx.save();
        lctx.lineCap = 'round';
        lctx.lineJoin = 'round';
        for (let i = 1; i < pts.length; i++) {
          const p0 = pts[i - 1];
          const p1 = pts[i];
          const ageFrac = 1 - Math.min(1, (now - p1.t) / maxAgeMs);
          const alpha = ageFrac * masterAlpha;
          if (alpha <= 0.01) continue;

          // Outer glow
          lctx.strokeStyle = `rgba(244, 63, 94, ${(alpha * 0.45).toFixed(3)})`;
          lctx.lineWidth = 4 + ageFrac * 8;
          lctx.beginPath();
          lctx.moveTo(p0.x, p0.y);
          lctx.lineTo(p1.x, p1.y);
          lctx.stroke();

          // Bright white-hot core
          lctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.92).toFixed(3)})`;
          lctx.lineWidth = 1.5 + ageFrac * 3;
          lctx.beginPath();
          lctx.moveTo(p0.x, p0.y);
          lctx.lineTo(p1.x, p1.y);
          lctx.stroke();
        }

        const head = pts[pts.length - 1];
        const grad = lctx.createRadialGradient(head.x, head.y, 1, head.x, head.y, 14);
        grad.addColorStop(0, `rgba(255, 255, 255, ${masterAlpha.toFixed(3)})`);
        grad.addColorStop(0.35, `rgba(251, 113, 133, ${(masterAlpha * 0.9).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(244, 63, 94, 0)');
        lctx.fillStyle = grad;
        lctx.beginPath();
        lctx.arc(head.x, head.y, 14, 0, Math.PI * 2);
        lctx.fill();
        lctx.restore();
      }

      if (masterAlpha > 0.01 || pts.length > 0) {
        laserRafRef.current = requestAnimationFrame(tick);
      } else {
        laserRafRef.current = null;
      }
    };
    laserRafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    return () => {
      if (laserRafRef.current !== null) cancelAnimationFrame(laserRafRef.current);
    };
  }, []);

  const copyImageToClipboard = async (src: string, name?: string) => {
    try {
      const resp = await fetch(src);
      const blob = await resp.blob();
      const pngBlob =
        blob.type === 'image/png'
          ? blob
          : await new Promise<Blob>((resolve, reject) => {
              const objUrl = URL.createObjectURL(blob);
              const img = new Image();
              img.crossOrigin = 'anonymous';
              img.onload = () => {
                const c = document.createElement('canvas');
                c.width = img.naturalWidth || img.width;
                c.height = img.naturalHeight || img.height;
                c.getContext('2d')!.drawImage(img, 0, 0);
                URL.revokeObjectURL(objUrl);
                c.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
              };
              img.onerror = () => {
                URL.revokeObjectURL(objUrl);
                reject(new Error('Image load failed'));
              };
              img.src = objUrl;
            });

      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        onToast?.(`Copied "${name || 'image'}" to clipboard!`);
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      await navigator.clipboard.writeText(new URL(src, window.location.origin).href);
      onToast?.('Copied image link to clipboard!');
    } catch {
      onToast?.('Browser blocked clipboard copy.');
    }
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        setSpaceDown(true);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedObjId) {
        if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
          const sel = doc.objects.find((o) => o.id === selectedObjId);
          if (sel?.type === 'image') {
            e.preventDefault();
            copyImageToClipboard(sel.src, sel.originalFilename || sel.alt);
            return;
          }
          if (sel?.type === 'video') {
            e.preventDefault();
            navigator.clipboard?.writeText(new URL(sel.src, window.location.origin).href).catch(() => {});
            onToast?.(`Copied video link "${sel.originalFilename}"!`);
            return;
          }
          if (sel?.type === 'math') {
            e.preventDefault();
            navigator.clipboard?.writeText(sel.latex).catch(() => {});
            onToast?.('Copied LaTeX equation!');
            return;
          }
        }
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !editingTextId && !editingMathId) {
        if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
          if (selectedStrokeIds.length > 0 && !readOnly) {
            onEraseStrokes(selectedStrokeIds);
            onSelectStrokeIds([]);
            return;
          }
          if (selectedObjId) {
            onDeleteObject(selectedObjId);
            setSelectedObjId(null);
          }
        }
      }
      if (e.key === 'Escape') {
        if (editingMathId) {
          setEditingMathId(null);
          setShowInlineSymPad(false);
        }
        if (editingTextId) setEditingTextId(null);
        if (selectedStrokeIds.length > 0) onSelectStrokeIds([]);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [selectedObjId, selectedStrokeIds, editingTextId, editingMathId, readOnly, doc.objects, onDeleteObject, onEraseStrokes, onSelectStrokeIds, onToast]);

  const docRef = useRef(doc);
  docRef.current = doc;

  // Non-passive native wheel listener so scroll / Ctrl+wheel / trackpad pinch ALWAYS zooms canvas, NEVER the browser
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
        setViewport((vp) => ({ ...vp, x: vp.x - e.deltaX - e.deltaY, y: vp.y }));
        return;
      }

      const speed = e.ctrlKey || e.metaKey ? 0.008 : 0.0018;
      const rawFactor = Math.exp(-e.deltaY * speed);
      const factor = Math.max(0.75, Math.min(1.35, rawFactor));
      setViewport((vp) => {
        const currentDoc = docRef.current;
        if (!e.ctrlKey && !e.metaKey && currentDoc.mode === 'paged') {
          const worldPt = {
            x: (mx - vp.x) / vp.zoom,
            y: (my - vp.y) / vp.zoom,
          };
          if (!isPointInsidePagedArea(currentDoc, worldPt)) {
            return {
              ...vp,
              x: vp.x - e.deltaX,
              y: vp.y - e.deltaY,
            };
          }
        }
        const nextZoom = Math.max(0.1, Math.min(30, vp.zoom * factor));
        const ratio = nextZoom / vp.zoom;
        return {
          zoom: nextZoom,
          x: mx - (mx - vp.x) * ratio,
          y: my - (my - vp.y) * ratio,
        };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setViewport]);

  const selectedStrokeSet = useMemo(() => new Set(selectedStrokeIds), [selectedStrokeIds]);

  const selectionBBox = useMemo(() => {
    if (selectedStrokeIds.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of doc.strokes) {
      if (!selectedStrokeSet.has(s.id)) continue;
      for (const p of s.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
    }
    if (!Number.isFinite(minX)) return null;
    return { minX: minX - 10, minY: minY - 10, maxX: maxX + 10, maxY: maxY + 10 };
  }, [doc.strokes, selectedStrokeIds.length, selectedStrokeSet]);

  // Viewport world bounds for frustum culling & DOM virtualization
  const viewBounds = useMemo(
    () => getViewportWorldBounds(dims.w, dims.h, viewport, 140),
    [dims.w, dims.h, viewport]
  );

  const domBounds = useMemo(
    () => getViewportWorldBounds(dims.w, dims.h, viewport, 320),
    [dims.w, dims.h, viewport]
  );

  // Virtualized visible objects & comments — offscreen simulations unmount so they consume 0 CPU!
  const visibleObjects = useMemo(
    () =>
      doc.objects.filter((obj) => {
        if (obj.id === selectedObjId) return true;
        return intersectsBounds(
          { minX: obj.x, minY: obj.y, maxX: obj.x + obj.width, maxY: obj.y + obj.height },
          domBounds
        );
      }),
    [doc.objects, domBounds, selectedObjId]
  );

  const visibleComments = useMemo(
    () =>
      (doc.comments || []).filter((c) => {
        if (c.id === openCommentId) return true;
        return intersectsBounds(
          { minX: c.x - 40, minY: c.y - 40, maxX: c.x + 280, maxY: c.y + 220 },
          domBounds
        );
      }),
    [doc.comments, domBounds, openCommentId]
  );

  const drawnStrokeCountRef = useRef(0);

  const renderInkCanvas = (ctx: CanvasRenderingContext2D) => {
    ctx.clearRect(0, 0, dims.w, dims.h);
    ctx.translate(viewport.x, viewport.y);
    ctx.scale(viewport.zoom, viewport.zoom);

    const layerMap = new Map(doc.layers.map((l) => [l.id, l]));
    const drag = draggingStrokesRef.current;

    // Clip all ink inside printable page area when in Paged PDF mode
    ctx.save();
    if (doc.mode === 'paged') {
      ctx.beginPath();
      if (doc.seamlessExport) {
        const totalH = Math.max(doc.pageHeight, doc.pageCount * getPageStride(doc));
        ctx.rect(PAGE_OFFSET_X, PAGE_OFFSET_Y, doc.pageWidth, totalH * 2);
      } else {
        const stride = Math.max(100, getPageStride(doc));
        const visPages = Math.max(doc.pageCount, getPageNumberAtWorldY(doc, viewBounds.maxY) + 1);
        for (let p = 0; p < visPages; p++) {
          ctx.rect(PAGE_OFFSET_X, PAGE_OFFSET_Y + p * stride, doc.pageWidth, doc.pageHeight);
        }
      }
      ctx.clip();
    }

    let rendered = 0;
    for (const s of doc.strokes) {
      const layer = layerMap.get(s.layerId);
      if (layer && !layer.visible) continue;
      if (!intersectsBounds(getStrokeBBox(s), viewBounds) && !selectedStrokeSet.has(s.id)) continue;

      const isSelected = selectedStrokeSet.has(s.id);
      if (isSelected && drag) {
        ctx.save();
        ctx.translate(drag.dx, drag.dy);
        ctx.shadowColor = 'rgba(56, 189, 248, 0.75)';
        ctx.shadowBlur = 10;
        drawStroke(ctx, s, layer?.opacity ?? 1, viewport.zoom);
        ctx.restore();
      } else if (isSelected) {
        ctx.save();
        ctx.shadowColor = 'rgba(56, 189, 248, 0.75)';
        ctx.shadowBlur = 10;
        drawStroke(ctx, s, layer?.opacity ?? 1, viewport.zoom);
        ctx.restore();
      } else {
        drawStroke(ctx, s, layer?.opacity ?? 1, viewport.zoom);
      }
      rendered++;
    }
    drawnStrokeCountRef.current = rendered;

    for (const ls of Object.values(remoteLiveStrokes)) {
      if (ls) drawStroke(ctx, ls, 0.9, viewport.zoom);
    }

    if (activeStrokeRef.current) {
      drawStroke(ctx, activeStrokeRef.current, 1, viewport.zoom);
    }
    ctx.restore();

    if (selectionBBox) {
      const dx = drag?.dx || 0;
      const dy = drag?.dy || 0;
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
      ctx.lineWidth = 1.5 / viewport.zoom;
      ctx.setLineDash([6 / viewport.zoom, 4 / viewport.zoom]);
      const bx = selectionBBox.minX + dx;
      const by = selectionBBox.minY + dy;
      const bw = selectionBBox.maxX - selectionBBox.minX;
      const bh = selectionBBox.maxY - selectionBBox.minY;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.restore();
    }

    if (lassoPathRef.current && lassoPathRef.current.length >= 2) {
      const pts = lassoPathRef.current;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8 / viewport.zoom;
      ctx.setLineDash([6 / viewport.zoom, 4 / viewport.zoom]);
      ctx.stroke();
      ctx.restore();
    }
  };

  // Render background paper/grid separately underneath DOM objects
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = dims.w * dpr;
    canvas.height = dims.h * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    drawPaperBackground(ctx, dims.w, dims.h, doc, viewport);
    ctx.restore();
  }, [
    dims,
    doc.template,
    doc.mode,
    doc.pageWidth,
    doc.pageHeight,
    doc.pageCount,
    doc.infinitePages,
    doc.seamlessExport,
    viewport,
  ]);

  // Render ink strokes above DOM objects (so drawing over pasted images renders on top)
  useEffect(() => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = dims.w * dpr;
    canvas.height = dims.h * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    renderInkCanvas(ctx);
    ctx.restore();
  }, [dims, doc, viewport, viewBounds, remoteLiveStrokes, selectedStrokeSet, selectionBBox]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - viewport.x) / viewport.zoom,
      y: (clientY - rect.top - viewport.y) / viewport.zoom,
    };
  };

  const redrawImmediate = () => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderInkCanvas(ctx);
    ctx.restore();
  };

  const eraseAt = (pt: { x: number; y: number }, prevPt?: { x: number; y: number } | null) => {
    const radius = Math.max(12, size * 1.6) / viewport.zoom;
    const sampleCenters: { x: number; y: number }[] = [];
    if (prevPt) {
      const dist = Math.hypot(pt.x - prevPt.x, pt.y - prevPt.y);
      const steps = Math.max(1, Math.min(16, Math.ceil(dist / Math.max(4, radius * 0.4))));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        sampleCenters.push({
          x: prevPt.x + (pt.x - prevPt.x) * t,
          y: prevPt.y + (pt.y - prevPt.y) * t,
        });
      }
    } else {
      sampleCenters.push(pt);
    }

    if (eraserMode === 'partial' && onReplaceStrokesPartial) {
      const activeLayerObj = doc.layers.find((l) => l.id === activeLayerId);
      if (activeLayerObj?.locked || activeLayerObj?.visible === false) return;
      const { deletedIds, addedStrokes } = eraseStrokesPartial(
        doc.strokes,
        activeLayerId,
        sampleCenters,
        radius
      );
      if (deletedIds.length > 0) {
        onReplaceStrokesPartial(deletedIds, addedStrokes);
      }
      return;
    }

    const r2 = radius * radius;
    const hitIds: string[] = [];
    for (const s of doc.strokes) {
      const layer = doc.layers.find((l) => l.id === s.layerId);
      if (layer?.locked || !layer?.visible) continue;
      const box = getStrokeBBox(s);
      if (
        pt.x + radius < box.minX ||
        pt.x - radius > box.maxX ||
        pt.y + radius < box.minY ||
        pt.y - radius > box.maxY
      ) {
        continue;
      }
      let hit = false;
      for (const center of sampleCenters) {
        for (const p of s.points) {
          const dx = p.x - center.x;
          const dy = p.y - center.y;
          if (dx * dx + dy * dy <= r2) {
            hit = true;
            break;
          }
        }
        if (hit) break;
      }
      if (hit) hitIds.push(s.id);
    }
    if (hitIds.length > 0) {
      onEraseStrokes(hitIds);
    }
  };

  const maybeExpandPages = (maxWorldY: number) => {
    if (doc.mode === 'paged' && doc.infinitePages !== false && onEnsurePageCount) {
      const pageNum = getPageNumberAtWorldY(doc, maxWorldY);
      if (pageNum > doc.pageCount) {
        onEnsurePageCount(pageNum);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const activeTool = syncStylusButtonState(e);
    updateCursorRing(e.clientX, e.clientY, activeTool, true);

    // Multi-touch pinch-to-zoom & two-finger pan for mobile/tablet
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const midX = (pts[0].x + pts[1].x) * 0.5 - rect.left;
      const midY = (pts[0].y + pts[1].y) * 0.5 - rect.top;
      if (activeStrokeRef.current) {
        activeStrokeRef.current = null;
        onLiveStroke(null);
        redrawImmediate();
      }
      panningRef.current = null;
      pinchRef.current = { dist, midX, midY, vp: { ...viewport } };
      return;
    }

    if (e.button === 1 && !middleClickPan) {
      e.preventDefault();
      return;
    }

    if ((e.button === 1 && middleClickPan) || activeTool === 'hand' || spaceDown) {
      panningRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        vpX: viewport.x,
        vpY: viewport.y,
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      return;
    }

    setSelectedObjId(null);
    setEditingTextId(null);
    setEditingMathId(null);
    setShowInlineSymPad(false);

    const rawWorldPt = screenToWorld(e.clientX, e.clientY);
    const worldPt = clampPointToPagedBounds(doc, rawWorldPt);

    if (activeTool === 'laser') {
      const stageRect = containerRef.current?.getBoundingClientRect();
      if (stageRect) {
        const now = performance.now();
        const sx = e.clientX - stageRect.left;
        const sy = e.clientY - stageRect.top;
        lastLaserSampleRef.current = { x: sx, y: sy, t: now };
        lastLaserMovingAtRef.current = now;
        laserOpacityRef.current = 1;
        laserTrailRef.current.push({ x: sx, y: sy, t: now });
        ensureLaserLoop();
      }
      return;
    }

    if (activeTool === 'comment') {
      if (canComment) onAddCommentAt(worldPt);
      return;
    }

    if (readOnly) return;
    const activeLayer = doc.layers.find((l) => l.id === activeLayerId);
    if (activeLayer?.locked) return;

    if (doc.mode === 'paged' && !isPointInsidePagedArea(doc, rawWorldPt)) {
      if (activeTool === 'text' || INK_TOOLS.has(activeTool)) {
        onBlockedOutsidePage?.();
        return;
      }
    }

    if (activeTool === 'text') {
      const clampedRect = clampRectToPagedBounds(doc, worldPt.x, worldPt.y, 260, 70);
      const newText: TextObject = {
        id: `txt-${Date.now().toString(36)}`,
        layerId: activeLayerId,
        type: 'text',
        x: clampedRect.x,
        y: clampedRect.y,
        width: clampedRect.width,
        height: clampedRect.height,
        text: 'Double-click to edit note...',
        color,
        fontSize: 18,
      };
      maybeExpandPages(clampedRect.y + clampedRect.height);
      onUpsertObject(newText);
      setSelectedObjId(newText.id);
      setEditingTextId(newText.id);
      return;
    }

    if (activeTool === 'eraser') {
      e.currentTarget.setPointerCapture(e.pointerId);
      prevEraseWorldPtRef.current = worldPt;
      eraseAt(worldPt, null);
      return;
    }

    if (activeTool === 'lasso') {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (
        selectionBBox &&
        selectedStrokeIds.length > 0 &&
        worldPt.x >= selectionBBox.minX - 12 &&
        worldPt.x <= selectionBBox.maxX + 12 &&
        worldPt.y >= selectionBBox.minY - 12 &&
        worldPt.y <= selectionBBox.maxY + 12
      ) {
        draggingStrokesRef.current = {
          ids: selectedStrokeIds,
          startWorld: worldPt,
          dx: 0,
          dy: 0,
        };
      } else {
        onSelectStrokeIds([]);
        lassoPathRef.current = [worldPt];
      }
      redrawImmediate();
      return;
    }

    if (INK_TOOLS.has(activeTool)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pressure = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.7;
      const strokeWorldSize = fixedPenSize ? size : Math.max(0.08, size / Math.max(0.1, viewport.zoom));
      const stroke: Stroke = {
        id: `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        layerId: activeLayerId,
        tool: activeTool as Stroke['tool'],
        color,
        size: strokeWorldSize,
        opacity,
        points: [{ x: worldPt.x, y: worldPt.y, p: pressure }],
      };
      activeStrokeRef.current = stroke;
      onLiveStroke(stroke);
      redrawImmediate();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const activeTool = syncStylusButtonState(e);
    updateCursorRing(e.clientX, e.clientY, activeTool, true);

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size >= 2 && pinchRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const newDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const newMidX = (pts[0].x + pts[1].x) * 0.5 - rect.left;
      const newMidY = (pts[0].y + pts[1].y) * 0.5 - rect.top;
      const { dist, midX, midY, vp } = pinchRef.current;
      const nextZoom = Math.max(0.1, Math.min(30, vp.zoom * (newDist / dist)));
      const ratio = nextZoom / vp.zoom;
      setViewport({
        zoom: nextZoom,
        x: newMidX - (midX - vp.x) * ratio,
        y: newMidY - (midY - vp.y) * ratio,
      });
      return;
    }

    const rawWorldPt = screenToWorld(e.clientX, e.clientY);
    const worldPt = clampPointToPagedBounds(doc, rawWorldPt);
    onCursorMove(worldPt);

    const activePan = panningRef.current;
    if (activePan) {
      const dx = e.clientX - activePan.startX;
      const dy = e.clientY - activePan.startY;
      setViewport((vp) => ({
        ...vp,
        x: activePan.vpX + dx,
        y: activePan.vpY + dy,
      }));
      return;
    }

    if (draggingObjRef.current) {
      applyObjectDrag(e.clientX, e.clientY);
      return;
    }

    // Real-time smooth laser pointer driven by click-hold + physical cursor speed (fades cleanly when stationary)
    if (activeTool === 'laser') {
      if ((e.buttons & (1 | 4)) === 0) {
        lastLaserSampleRef.current = null;
        return;
      }
      const stageRect = containerRef.current?.getBoundingClientRect();
      if (stageRect) {
        const now = performance.now();
        const sx = e.clientX - stageRect.left;
        const sy = e.clientY - stageRect.top;
        const prev = lastLaserSampleRef.current;
        const dtSec = prev ? Math.max(0.004, (now - prev.t) / 1000) : 0.016;
        const distPx = prev ? Math.hypot(sx - prev.x, sy - prev.y) : 10;
        const speedPxPerSec = distPx / dtSec;
        if (speedPxPerSec >= 18 && distPx >= 1.5) {
          lastLaserMovingAtRef.current = now;
          laserOpacityRef.current = 1;
          laserTrailRef.current.push({ x: sx, y: sy, t: now });
          ensureLaserLoop();
        }
        lastLaserSampleRef.current = { x: sx, y: sy, t: now };
      }
      return;
    }

    if (activeTool === 'eraser' && (e.buttons & (1 | 2 | 32)) !== 0 && !readOnly) {
      eraseAt(worldPt, prevEraseWorldPtRef.current);
      prevEraseWorldPtRef.current = worldPt;
      return;
    }

    if (draggingStrokesRef.current) {
      draggingStrokesRef.current.dx = worldPt.x - draggingStrokesRef.current.startWorld.x;
      draggingStrokesRef.current.dy = worldPt.y - draggingStrokesRef.current.startWorld.y;
      redrawImmediate();
      return;
    }

    if (lassoPathRef.current) {
      const pts = lassoPathRef.current;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(worldPt.x - last.x, worldPt.y - last.y) > 3 / viewport.zoom) {
        pts.push(worldPt);
        redrawImmediate();
      }
      return;
    }

    if (activeStrokeRef.current) {
      const s = activeStrokeRef.current;
      const pressure = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.7;
      if (s.tool === 'line' || s.tool === 'arrow' || s.tool === 'rect' || s.tool === 'ellipse' || s.tool === 'axes') {
        s.points = [s.points[0], { x: worldPt.x, y: worldPt.y, p: pressure }];
      } else {
        const last = s.points[s.points.length - 1];
        if (!last || Math.hypot(worldPt.x - last.x, worldPt.y - last.y) > 1.5 / viewport.zoom) {
          s.points.push({ x: worldPt.x, y: worldPt.y, p: pressure });
        }
      }
      onLiveStroke(s);
      redrawImmediate();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    prevEraseWorldPtRef.current = null;
    syncStylusButtonState(e);
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (panningRef.current) {
      panningRef.current = null;
      return;
    }
    if (draggingObjRef.current) {
      draggingObjRef.current = null;
      setActiveDragId(null);
      return;
    }
    if (draggingStrokesRef.current) {
      const d = draggingStrokesRef.current;
      draggingStrokesRef.current = null;
      if (Math.hypot(d.dx, d.dy) > 2) {
        onMoveStrokes(d.ids, d.dx, d.dy);
      }
      redrawImmediate();
      return;
    }
    if (lassoPathRef.current) {
      const poly = lassoPathRef.current;
      lassoPathRef.current = null;
      let matchedIds: string[] = [];
      if (poly.length >= 3) {
        let pMinX = Infinity;
        let pMinY = Infinity;
        let pMaxX = -Infinity;
        let pMaxY = -Infinity;
        for (const pt of poly) {
          if (pt.x < pMinX) pMinX = pt.x;
          if (pt.y < pMinY) pMinY = pt.y;
          if (pt.x > pMaxX) pMaxX = pt.x;
          if (pt.y > pMaxY) pMaxY = pt.y;
        }
        const polyBounds = { minX: pMinX, minY: pMinY, maxX: pMaxX, maxY: pMaxY };
        matchedIds = doc.strokes
          .filter((s) => {
            const layer = doc.layers.find((l) => l.id === s.layerId);
            if ((layer && (!layer.visible || layer.locked)) || !intersectsBounds(getStrokeBBox(s), polyBounds)) {
              return false;
            }
            const step = Math.max(1, Math.floor(s.points.length / 12));
            let insideCount = 0;
            let checked = 0;
            for (let i = 0; i < s.points.length; i += step) {
              checked++;
              if (pointInPolygon(s.points[i], poly)) insideCount++;
            }
            return checked > 0 && insideCount / checked >= 0.25;
          })
          .map((s) => s.id);
      } else if (poly.length >= 1) {
        const tap = poly[poly.length - 1];
        const hit = doc.strokes.find((s) => {
          const box = getStrokeBBox(s);
          return tap.x >= box.minX && tap.x <= box.maxX && tap.y >= box.minY && tap.y <= box.maxY;
        });
        if (hit) matchedIds = [hit.id];
      }
      onSelectStrokeIds(matchedIds);
      redrawImmediate();
      return;
    }
    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      onLiveStroke(null);
      const box = getStrokeBBox(finished);
      maybeExpandPages(box.maxY);
      onCommitStroke(finished);
    }
  };

  const applyObjectDrag = (clientX: number, clientY: number) => {
    const activeDrag = draggingObjRef.current;
    if (!activeDrag) return;
    const obj = doc.objects.find((o) => o.id === activeDrag.id);
    if (!obj) return;
    const dx = (clientX - activeDrag.startX) / viewport.zoom;
    const dy = (clientY - activeDrag.startY) / viewport.zoom;
    if (activeDrag.mode === 'move') {
      const clamped = clampRectToPagedBounds(
        doc,
        activeDrag.origX + dx,
        activeDrag.origY + dy,
        obj.width,
        obj.height
      );
      onUpsertObject({ ...obj, x: clamped.x, y: clamped.y });
    } else {
      const axis = activeDrag.axis || 'both';
      const minW = obj.type === 'desmos' ? 280 : 120;
      const minH = obj.type === 'desmos' ? 190 : 54;
      const targetW = axis === 'y' ? activeDrag.origW : Math.max(minW, activeDrag.origW + dx);
      const targetH = axis === 'x' ? activeDrag.origH : Math.max(minH, activeDrag.origH + dy);
      const clamped = clampRectToPagedBounds(doc, obj.x, obj.y, targetW, targetH);
      onUpsertObject({
        ...obj,
        width: clamped.width,
        height: clamped.height,
      });
    }
  };

  useEffect(() => {
    if (!activeDragId) return;
    const onWinMove = (ev: PointerEvent) => {
      applyObjectDrag(ev.clientX, ev.clientY);
    };
    const onWinUp = () => {
      draggingObjRef.current = null;
      setActiveDragId(null);
    };
    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
    };
  });

  const startObjDrag = (
    e: React.PointerEvent,
    obj: CanvasObject,
    mode: 'move' | 'resize',
    axis: 'both' | 'x' | 'y' = 'both'
  ) => {
    e.stopPropagation();
    if (readOnly) return;
    setSelectedObjId(obj.id);
    setActiveDragId(obj.id);
    draggingObjRef.current = {
      id: obj.id,
      mode,
      axis,
      startX: e.clientX,
      startY: e.clientY,
      origX: obj.x,
      origY: obj.y,
      origW: obj.width,
      origH: obj.height,
    };
  };

  const handleDoubleClickCanvas = (e: React.MouseEvent<HTMLDivElement>) => {
    if (readOnly || anyModalOpen || tool === 'hand' || spaceDown) return;
    const rawWorldPt = screenToWorld(e.clientX, e.clientY);

    // If user double-clicked over an existing math/text box (even in Pen mode), open it inline!
    const existingHit = [...doc.objects].reverse().find(
      (o) =>
        (o.type === 'math' || o.type === 'text') &&
        rawWorldPt.x >= o.x &&
        rawWorldPt.x <= o.x + o.width &&
        rawWorldPt.y >= o.y &&
        rawWorldPt.y <= o.y + o.height
    );
    if (existingHit) {
      setSelectedObjId(existingHit.id);
      if (existingHit.type === 'math') {
        setEditingMathId(existingHit.id);
        setShowInlineSymPad(false);
      } else if (existingHit.type === 'text') {
        setEditingTextId(existingHit.id);
      }
      return;
    }

    if (!doubleClickEquation) return;

    if (doc.mode === 'paged' && !isPointInsidePagedArea(doc, rawWorldPt)) {
      onBlockedOutsidePage?.();
      return;
    }
    const clamped = clampRectToPagedBounds(doc, rawWorldPt.x - 160, rawWorldPt.y - 36, 420, 96);
    const newMath: MathObject = {
      id: `math-${Date.now().toString(36)}`,
      layerId: activeLayerId,
      type: 'math',
      x: clamped.x,
      y: clamped.y,
      width: clamped.width,
      height: clamped.height,
      latex: '',
      color: '#f1f5f9',
      fontSize: 22,
      displayMode: true,
      background: 'rgba(15, 23, 42, 0.82)',
    };
    maybeExpandPages(clamped.y + clamped.height);
    onUpsertObject(newMath);
    setSelectedObjId(newMath.id);
    setEditingMathId(newMath.id);
    setShowInlineSymPad(false);
  };

  const layerMap = new Map(doc.layers.map((l) => [l.id, l]));
  const isDrawingMode = INK_TOOLS.has(effectiveTool) || effectiveTool === 'eraser' || effectiveTool === 'laser';
  const currentCenterWorldY = (dims.h * 0.5 - viewport.y) / viewport.zoom;
  const currentPage = doc.mode === 'paged' ? getPageNumberAtWorldY(doc, currentCenterWorldY) : null;

  const cursorClass =
    effectiveTool === 'hand' || spaceDown
      ? 'cursor-hand'
      : effectiveTool === 'eraser'
        ? 'cursor-erase'
        : INK_TOOLS.has(effectiveTool) || effectiveTool === 'laser'
          ? 'cursor-draw'
          : '';

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        if (cursorRingRef.current) cursorRingRef.current.style.display = 'none';
        setStylusOverrideTool(null);
      }}
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => {
        if (e.button === 1) e.preventDefault();
      }}
      onAuxClick={(e) => {
        if (e.button === 1) e.preventDefault();
      }}
      onDoubleClick={handleDoubleClickCanvas}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files?.length) {
          onDropFiles(e.dataTransfer.files, clampPointToPagedBounds(doc, screenToWorld(e.clientX, e.clientY)));
        }
      }}
      className={`ab-canvas-stage ${cursorClass}`}
    >
      <canvas ref={canvasRef} className="ab-canvas-stage__canvas" />
      <canvas ref={inkCanvasRef} className="ab-canvas-stage__ink" />
      <canvas ref={laserCanvasRef} className="ab-canvas-stage__laser" />
      <div ref={cursorRingRef} className="ab-cursor-ring" />
      {stylusOverrideTool && (
        <div className="ab-stylus-pill">
          Stylus Hold: <strong>{stylusOverrideTool.toUpperCase()}</strong>
        </div>
      )}

      <div
        className="ab-canvas-stage__world"
        style={{
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
        }}
      >
        {visibleObjects.map((obj) => {
          if (obj.type === 'desmos') return null; // Rendered in unscaled screen-space layer below
          const layer = layerMap.get(obj.layerId);
          if (layer && !layer.visible) return null;
          const selected = selectedObjId === obj.id;
          const interactive =
            obj.type === 'image'
              ? !isDrawingMode
              : obj.type === 'simulation' ||
                obj.type === 'graph' ||
                obj.type === 'video' ||
                editingMathId === obj.id ||
                editingTextId === obj.id ||
                !isDrawingMode ||
                selected;

          return (
            <div
              key={obj.id}
              style={{
                left: obj.x,
                top: obj.y,
                width: obj.width,
                height: obj.height,
                opacity: layer?.opacity ?? 1,
                pointerEvents: interactive ? 'auto' : 'none',
              }}
              onPointerDown={(e) => {
                if (!interactive) return;
                if (editingMathId === obj.id || editingTextId === obj.id) {
                  e.stopPropagation();
                  return;
                }
                if (obj.type !== 'simulation' && obj.type !== 'graph') {
                  startObjDrag(e, obj, 'move');
                }
              }}
              className={`ab-obj ${selected && obj.type !== 'simulation' && obj.type !== 'graph' ? 'is-selected' : ''}`}
            >
              {obj.type === 'image' && (
                <div className={`ab-obj__img-wrap ${obj.showFrame === false ? 'is-frameless' : ''}`}>
                  <img
                    src={obj.src}
                    alt={obj.alt || obj.originalFilename || 'Image'}
                    draggable={false}
                  />
                  {obj.originalFilename && <div className="ab-obj__filename">{obj.originalFilename}</div>}
                  <div className="ab-obj__media-actions" onPointerDown={(e) => e.stopPropagation()}>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => onUpsertObject({ ...obj, showFrame: obj.showFrame === false })}
                        title={obj.showFrame === false ? 'Add Shadow & Border' : 'Remove Shadow & Border'}
                        aria-label={obj.showFrame === false ? 'Add Shadow & Border' : 'Remove Shadow & Border'}
                        className={`ab-btn ab-btn--icon ${obj.showFrame === false ? 'ab-btn--secondary' : 'ab-btn--primary'}`}
                        style={{ width: 24, height: 24 }}
                      >
                        <Frame size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => copyImageToClipboard(obj.src, obj.originalFilename || obj.alt)}
                      title="Copy Image to Clipboard (Ctrl+C)"
                      className="ab-btn ab-btn--secondary ab-btn--icon"
                      style={{ width: 24, height: 24 }}
                    >
                      <Copy size={12} />
                    </button>
                    <a
                      href={obj.src}
                      download={obj.originalFilename || 'image.png'}
                      title="Download Original Image"
                      className="ab-btn ab-btn--secondary ab-btn--icon"
                      style={{ width: 24, height: 24 }}
                    >
                      <Download size={12} />
                    </a>
                  </div>
                </div>
              )}

              {obj.type === 'video' && (
                <div className="ab-obj__video-card">
                  <div className="ab-obj__video-card-bar">
                    <span className="ab-truncate">{obj.originalFilename}</span>
                    <div className="ab-row" style={{ gap: 4 }} onPointerDown={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(new URL(obj.src, window.location.origin).href).catch(() => {});
                          onToast?.(`Copied video link "${obj.originalFilename}"!`);
                        }}
                        title="Copy Video Link (Ctrl+C)"
                        className="ab-btn ab-btn--secondary ab-btn--icon"
                        style={{ width: 22, height: 22 }}
                      >
                        <Copy size={12} />
                      </button>
                      <a
                        href={obj.src}
                        download={obj.originalFilename}
                        title="Download Original Video"
                        className="ab-btn ab-btn--secondary ab-btn--icon"
                        style={{ width: 22, height: 22 }}
                      >
                        <Download size={12} />
                      </a>
                      <button
                        onClick={() => onDeleteObject(obj.id)}
                        className="ab-btn ab-btn--danger ab-btn--icon"
                        style={{ width: 22, height: 22 }}
                        title="Delete Video"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <video data-obj-id={obj.id} src={obj.src} controls onPointerDown={(e) => e.stopPropagation()} />
                </div>
              )}

              {obj.type === 'file' && (
                <div className="ab-obj__file-card">
                  <div className="ab-row" style={{ minWidth: 0 }}>
                    <FileText size={18} color="#38bdf8" />
                    <div style={{ minWidth: 0 }}>
                      <div className="ab-truncate" style={{ fontSize: 12.5, fontWeight: 600 }}>{obj.originalFilename}</div>
                      <div className="ab-muted ab-truncate" style={{ fontSize: 10.5 }}>{obj.mimeType || 'Stored original file'}</div>
                    </div>
                  </div>
                  <a
                    href={obj.src}
                    download={obj.originalFilename}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="ab-btn ab-btn--secondary ab-btn--icon"
                    title="Download original file"
                  >
                    <Download size={14} />
                  </a>
                </div>
              )}

              {obj.type === 'text' && (() => {
                const graphHint = editingTextId !== obj.id ? interpretHumanMath(obj.text) : null;
                return (
                  <div
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingTextId(obj.id);
                    }}
                    className="ab-obj__text-box"
                    style={{ position: 'relative' }}
                  >
                    {editingTextId === obj.id ? (
                      <textarea
                        autoFocus
                        value={obj.text}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) => onUpsertObject({ ...obj, text: e.target.value })}
                        onBlur={() => setEditingTextId(null)}
                        style={{ color: obj.color, fontSize: obj.fontSize }}
                      />
                    ) : (
                      <div style={{ color: obj.color, fontSize: obj.fontSize, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                        {obj.text}
                      </div>
                    )}
                    {graphHint && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => onGraphFromText(obj.text, obj)}
                        title={`Graph as ${graphHint.dimension.toUpperCase()}: ${graphHint.title}`}
                        className="ab-graph-suggest-btn"
                      >
                        <Sparkles size={11} /> Graph {graphHint.dimension.toUpperCase()}
                      </button>
                    )}
                  </div>
                );
              })()}

              {obj.type === 'math' && (() => {
                const isInlineEditing = editingMathId === obj.id;
                const graphHint = !isInlineEditing ? interpretHumanMath(obj.latex) : null;
                return (
                  <div
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (!readOnly) {
                        setEditingMathId(obj.id);
                        setShowInlineSymPad(false);
                      }
                    }}
                    style={{
                      backgroundColor: obj.background || 'rgba(15, 23, 42, 0.82)',
                      color: obj.color,
                      fontSize: obj.fontSize,
                    }}
                    className={`ab-obj__math-box ${isInlineEditing ? 'is-inline-editing' : ''}`}
                  >
                    {isInlineEditing ? (
                      <div className="ab-desmos-inline-wrap" onPointerDown={(e) => e.stopPropagation()}>
                        <DesmosEquationLines
                          ref={desmosEqRef}
                          latex={obj.latex}
                          color={obj.color}
                          fontSize={obj.fontSize}
                          onChange={(nextLatex) => {
                            const lineCount = Math.max(1, splitTopLevelLatexLines(nextLatex).length);
                            const autoH = Math.max(96, 40 + lineCount * Math.max(36, obj.fontSize * 1.75));
                            const clamped = clampRectToPagedBounds(doc, obj.x, obj.y, obj.width, autoH);
                            onUpsertObject({
                              ...obj,
                              latex: nextLatex,
                              height: Math.max(obj.height, clamped.height),
                            });
                          }}
                          onDone={() => {
                            setEditingMathId(null);
                            setShowInlineSymPad(false);
                          }}
                        />
                        <div className="ab-desmos-corner-actions">
                          <button
                            type="button"
                            onClick={() => setShowInlineSymPad((v) => !v)}
                            title="Insert Special Symbols"
                            aria-label="Insert Special Symbols"
                            className={`ab-math-symbol-circle-btn ${showInlineSymPad ? 'is-active' : ''}`}
                          >
                            <Keyboard size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMathId(null);
                              setShowInlineSymPad(false);
                            }}
                            title="Done"
                            aria-label="Done Editing Equation"
                            className="ab-btn ab-btn--primary ab-btn--icon"
                            style={{ width: 26, height: 26, borderRadius: '50%' }}
                          >
                            <Check size={13} />
                          </button>
                        </div>

                        {showInlineSymPad && (
                          <div className="ab-inline-math-pad">
                            {DESMOS_SPECIAL_SYMBOLS.map((sym) => (
                              <button
                                key={sym.label}
                                type="button"
                                onClick={() => {
                                  desmosEqRef.current?.insertLatex(sym.latex);
                                }}
                                className="ab-symbol-pad__btn"
                                title={sym.label}
                              >
                                <span dangerouslySetInnerHTML={{ __html: renderLatexToHtml(sym.latex, false).html }} />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        <AutoSizedMathPreview
                          obj={obj}
                          readOnly={readOnly}
                          onAutoResize={(nextW, nextH) => {
                            const clamped = clampRectToPagedBounds(doc, obj.x, obj.y, nextW, nextH);
                            maybeExpandPages(clamped.y + clamped.height);
                            onUpsertObject({
                              ...obj,
                              width: clamped.width,
                              height: clamped.height,
                            });
                          }}
                        />
                        <button
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => onEditMath(obj)}
                          title="Open Full Equation Templates"
                          className="ab-obj__math-box-edit"
                        >
                          <Edit3 size={13} />
                        </button>
                      </>
                    )}

                    {graphHint && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => onGraphFromText(obj.latex, obj)}
                        title={`Graph as ${graphHint.dimension.toUpperCase()}: ${graphHint.title}`}
                        className="ab-graph-suggest-btn"
                      >
                        <Sparkles size={11} /> Graph {graphHint.dimension.toUpperCase()}
                      </button>
                    )}
                  </div>
                );
              })()}

              {obj.type === 'graph' && (
                <GraphCard
                  obj={obj as GraphObject}
                  liveGraphTimes={liveGraphTimes}
                  onUpdate={(updated) => onUpsertObject(updated)}
                  onEdit={onEditGraph}
                  onDelete={() => onDeleteObject(obj.id)}
                  onStartDrag={(e) => startObjDrag(e, obj, 'move')}
                  selected={selected}
                  onSelect={() => setSelectedObjId(obj.id)}
                />
              )}

              {obj.type === 'simulation' && (
                <SimulationCard
                  obj={obj as SimulationObject}
                  notebookId={doc.id}
                  liveSimStates={liveSimStates}
                  onUpdate={(updated) => onUpsertObject(updated)}
                  onEditBuilder={onEditBuilder}
                  onDelete={() => onDeleteObject(obj.id)}
                  onStartDrag={(e) => startObjDrag(e, obj, 'move')}
                  selected={selected}
                  onSelect={() => setSelectedObjId(obj.id)}
                />
              )}

              {selected && (
                <>
                  <div
                    onPointerDown={(e) => startObjDrag(e, obj, 'resize')}
                    title="Resize"
                    className="ab-obj__resize-handle"
                  />
                  {obj.type !== 'simulation' && obj.type !== 'graph' && (
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        onDeleteObject(obj.id);
                        setSelectedObjId(null);
                      }}
                      title="Delete object"
                      className="ab-obj__delete-handle"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}

        {visibleComments.map((c) => {
          const isOpen = openCommentId === c.id;
          return (
            <div
              key={c.id}
              style={{ left: c.x, top: c.y }}
              className="ab-comment-pin"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => setOpenCommentId(isOpen ? null : c.id)}
                style={{ backgroundColor: c.resolved ? '#475569' : c.authorColor }}
                title={`${c.authorName}: ${c.text}`}
                className="ab-comment-pin__btn"
              >
                <MessageSquare size={14} />
              </button>
              {isOpen && (
                <div className="ab-comment-pin__popover">
                  <div className="ab-row ab-row--between">
                    <strong className="ab-truncate">{c.authorName}</strong>
                    {canComment && (
                      <div className="ab-row" style={{ gap: 4 }}>
                        <button
                          onClick={() => onUpsertComment({ ...c, resolved: !c.resolved })}
                          title={c.resolved ? 'Reopen' : 'Resolve'}
                          className="ab-btn ab-btn--ghost ab-btn--icon"
                          style={{ width: 22, height: 22 }}
                        >
                          <CheckCircle2 size={13} color={c.resolved ? '#34d399' : '#94a3b8'} />
                        </button>
                        <button
                          onClick={() => {
                            onDeleteComment(c.id);
                            setOpenCommentId(null);
                          }}
                          className="ab-btn ab-btn--danger ab-btn--icon"
                          style={{ width: 22, height: 22 }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                  <p style={{ margin: 0, textDecoration: c.resolved ? 'line-through' : 'none', opacity: c.resolved ? 0.6 : 1 }}>
                    {c.text}
                  </p>
                  {c.replies && c.replies.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, borderTop: '1px solid rgba(148,163,184,0.16)', paddingTop: 6 }}>
                      {c.replies.map((r) => (
                        <div key={r.id} className="ab-card-box" style={{ padding: '4px 8px', fontSize: 11 }}>
                          <strong style={{ color: '#7dd3fc' }}>{r.authorName}: </strong>
                          <span>{r.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {canComment && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!replyDraft.trim()) return;
                        onUpsertComment({
                          ...c,
                          replies: [
                            ...(c.replies || []),
                            {
                              id: `rep-${Date.now().toString(36)}`,
                              authorId: 'me',
                              authorName: 'Reply',
                              text: replyDraft.trim(),
                              createdAt: Date.now(),
                            },
                          ],
                        });
                        setReplyDraft('');
                      }}
                      className="ab-row"
                    >
                      <input
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder="Reply..."
                        className="ab-input"
                        style={{ flex: 1, padding: '4px 8px', fontSize: 11 }}
                      />
                      <button type="submit" className="ab-btn ab-btn--primary ab-btn--sm">
                        Send
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {peers.map(
          (peer) =>
            peer.cursor && (
              <div
                key={peer.clientId}
                style={{ left: peer.cursor.x, top: peer.cursor.y }}
                className="ab-cursor-tag"
              >
                <div className="ab-cursor-tag__dot" style={{ backgroundColor: peer.color }} />
                <div className="ab-cursor-tag__name" style={{ backgroundColor: peer.color }}>
                  {peer.displayName} ({peer.device})
                </div>
              </div>
            )
        )}
      </div>

      {/* Screen-space layer for cross-origin Desmos 2D/3D iframes (prevents Chromium OOPIF scale & modal z-index overflow) */}
      <div className="ab-canvas-stage__screen-layer">
        {visibleObjects
          .filter((o): o is DesmosObject => o.type === 'desmos')
          .map((dObj) => {
            const layer = layerMap.get(dObj.layerId);
            if (layer && !layer.visible) return null;
            const selected = selectedObjId === dObj.id;
            const isUnlocked = unlockedDesmos[dObj.id] !== false;
            const iframeInteractive = !anyModalOpen && isUnlocked && !activeDragId;
            const cardInteractive = isUnlocked || selected || !isDrawingMode;
            const interactiveSrc = dObj.embedUrl.replace(/[?&]embed\b/i, '') || dObj.url;
            return (
              <div
                key={dObj.id}
                style={{
                  position: 'absolute',
                  left: dObj.x * viewport.zoom + viewport.x,
                  top: dObj.y * viewport.zoom + viewport.y,
                  width: Math.max(200, dObj.width * viewport.zoom),
                  height: Math.max(140, dObj.height * viewport.zoom),
                  opacity: layer?.opacity ?? 1,
                  pointerEvents: cardInteractive ? 'auto' : 'none',
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedObjId(dObj.id);
                }}
                className={`ab-desmos-card ${selected ? 'is-selected' : ''}`}
              >
                <div onPointerDown={(e) => startObjDrag(e, dObj, 'move')} className="ab-desmos-card__header">
                  <div className="ab-row" style={{ minWidth: 0 }}>
                    <span
                      className={`ab-badge ${
                        dObj.dimension === '3d'
                          ? 'ab-badge--violet'
                          : dObj.dimension === 'scientific'
                            ? 'ab-badge--amber'
                            : 'ab-badge--emerald'
                      }`}
                      style={{ padding: '1px 6px', fontSize: 10 }}
                    >
                      Desmos {dObj.dimension === 'scientific' ? 'SCI' : dObj.dimension.toUpperCase()}
                    </span>
                    <span className="ab-truncate" style={{ fontSize: 12, fontWeight: 600 }}>
                      {dObj.title}
                    </span>
                  </div>
                  <div className="ab-row" style={{ gap: 4 }} onPointerDown={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const snap = await captureSingleDesmosCard(dObj.id);
                          if (snap) {
                            onUpsertObject({ ...dObj, snapshotDataUrl: snap });
                            onToast?.('Desmos view captured for PDF export');
                          }
                        } catch {
                          onToast?.('Capture cancelled — PDF export still renders a Desmos vector view');
                        }
                      }}
                      title={
                        dObj.snapshotDataUrl
                          ? 'Re-capture live Desmos view for PDF export'
                          : 'Capture live Desmos view for PDF export'
                      }
                      className={`ab-btn ab-btn--sm ${dObj.snapshotDataUrl ? 'ab-btn--emerald' : 'ab-btn--secondary'}`}
                      style={{ padding: '3px 7px', fontSize: 10.5 }}
                    >
                      <Camera size={11} />
                      {dObj.snapshotDataUrl ? 'Saved' : 'Snap'}
                    </button>
                    <button
                      onClick={() =>
                        setUnlockedDesmos((prev) => ({ ...prev, [dObj.id]: !isUnlocked }))
                      }
                      title={iframeInteractive ? 'Lock Desmos to draw ink over it' : 'Unlock Desmos interaction'}
                      className="ab-btn ab-btn--secondary ab-btn--sm"
                      style={{ padding: '3px 7px', fontSize: 10.5 }}
                    >
                      {iframeInteractive ? <Unlock size={11} /> : <Lock size={11} />}
                      {iframeInteractive ? 'Interactive' : 'Draw-Over'}
                    </button>
                    <a
                      href={dObj.url}
                      target="_blank"
                      rel="noreferrer"
                      className="ab-btn ab-btn--ghost ab-btn--icon"
                      style={{ width: 24, height: 24 }}
                      title="Open in Desmos"
                    >
                      <ExternalLink size={12} />
                    </a>
                    <button
                      onClick={() => onDeleteObject(dObj.id)}
                      className="ab-btn ab-btn--danger ab-btn--icon"
                      style={{ width: 24, height: 24 }}
                      title="Delete Desmos Card"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
                <div className="ab-desmos-card__body" data-desmos-body-id={dObj.id}>
                  {anyModalOpen && (
                    <div className="ab-desmos-card__paused">Desmos paused while dialog is open</div>
                  )}
                  <iframe
                    src={interactiveSrc}
                    title={dObj.title}
                    style={{
                      pointerEvents: iframeInteractive ? 'auto' : 'none',
                      display: anyModalOpen ? 'none' : 'block',
                    }}
                  />
                </div>
                {!readOnly && (
                  <>
                    <div
                      onPointerDown={(e) => startObjDrag(e, dObj, 'resize', 'x')}
                      title="Drag to resize width"
                      className="ab-desmos-card__resize-e"
                    />
                    <div
                      onPointerDown={(e) => startObjDrag(e, dObj, 'resize', 'y')}
                      title="Drag to resize height"
                      className="ab-desmos-card__resize-s"
                    />
                    <div
                      onPointerDown={(e) => startObjDrag(e, dObj, 'resize', 'both')}
                      title="Drag corner to resize Desmos window"
                      className="ab-desmos-card__resize-se"
                    />
                  </>
                )}
              </div>
            );
          })}

        {selectedStrokeIds.length > 0 && selectionBBox && !anyModalOpen && (() => {
          const leftPx = Math.max(
            12,
            Math.min(
              dims.w - 310,
              ((selectionBBox.minX + selectionBBox.maxX) * 0.5) * viewport.zoom + viewport.x - 145
            )
          );
          const topPx = Math.max(12, selectionBBox.minY * viewport.zoom + viewport.y - 46);
          return (
            <div
              className="ab-ink-actionbar"
              style={{ left: leftPx, top: topPx }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <span className="ab-badge ab-badge--sky">{selectedStrokeIds.length} ink</span>
              <button
                type="button"
                onClick={() => onConvertStrokesToMath(selectedStrokeIds)}
                className="ab-btn ab-btn--primary ab-btn--sm"
                title="Convert selected handwritten ink into crisp LaTeX"
              >
                <Wand2 size={13} /> Convert to LaTeX
              </button>
              <button
                type="button"
                onClick={() => {
                  onEraseStrokes(selectedStrokeIds);
                  onSelectStrokeIds([]);
                }}
                className="ab-btn ab-btn--danger ab-btn--sm"
                title="Delete selected ink strokes"
              >
                <Trash2 size={13} />
              </button>
              <button
                type="button"
                onClick={() => onSelectStrokeIds([])}
                className="ab-btn ab-btn--ghost ab-btn--icon"
                style={{ width: 24, height: 24 }}
                title="Clear selection"
              >
                <X size={13} />
              </button>
            </div>
          );
        })()}
      </div>

      <div className="ab-perf-hud">
        {currentPage ? `Page ${currentPage} · ` : ''}
        {visibleObjects.length}/{doc.objects.length} objs · {doc.strokes.length} strokes
      </div>
    </div>
  );
}
