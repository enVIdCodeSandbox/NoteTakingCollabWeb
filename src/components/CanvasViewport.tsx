'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, FileText, Download, Edit3, MessageSquare, CheckCircle2, Sparkles, ExternalLink, Lock, Unlock, Wand2, X } from 'lucide-react';
import type {
  CanvasComment,
  CanvasObject,
  CollaboratorPresence,
  DesmosObject,
  GraphObject,
  MathObject,
  NotebookDocument,
  SimulationObject,
  Stroke,
  TextObject,
  ToolType,
  Viewport,
} from '../types/canvas';
import {
  drawPaperBackground,
  drawStroke,
  getPageNumberAtWorldY,
  getStrokeBBox,
  getViewportWorldBounds,
  intersectsBounds,
} from '../lib/renderer';
import { renderLatexToHtml } from '../lib/latex';
import { interpretHumanMath } from '../lib/mathInterpreter';
import { SimulationCard } from './SimulationCard';
import { GraphCard } from './GraphCard';

interface CanvasViewportProps {
  doc: NotebookDocument;
  viewport: Viewport;
  setViewport: React.Dispatch<React.SetStateAction<Viewport>>;
  tool: ToolType;
  color: string;
  size: number;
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

export function CanvasViewport({
  doc,
  viewport,
  setViewport,
  tool,
  color,
  size,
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
  onCursorMove,
  onDropFiles,
}: CanvasViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dims, setDims] = useState({ w: 1200, h: 800 });
  const [selectedObjId, setSelectedObjId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [openCommentId, setOpenCommentId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [spaceDown, setSpaceDown] = useState(false);
  const [unlockedDesmos, setUnlockedDesmos] = useState<Record<string, boolean>>({});

  const activeStrokeRef = useRef<Stroke | null>(null);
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

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        setSpaceDown(true);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !editingTextId) {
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
      if (e.key === 'Escape' && selectedStrokeIds.length > 0) {
        onSelectStrokeIds([]);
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
  }, [selectedObjId, selectedStrokeIds, editingTextId, readOnly, onDeleteObject, onEraseStrokes, onSelectStrokeIds]);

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

  const renderWorldCanvas = (ctx: CanvasRenderingContext2D) => {
    drawPaperBackground(ctx, dims.w, dims.h, doc, viewport);
    ctx.translate(viewport.x, viewport.y);
    ctx.scale(viewport.zoom, viewport.zoom);

    const layerMap = new Map(doc.layers.map((l) => [l.id, l]));
    const drag = draggingStrokesRef.current;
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

  // Render canvas with stroke frustum culling & zoom-based LOD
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
    renderWorldCanvas(ctx);
    ctx.restore();
  }, [dims, doc, viewport, viewBounds, remoteLiveStrokes, selectedStrokeSet, selectionBBox]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = containerRef.current!.getBoundingClientRect();
    return {
      x: (clientX - rect.left - viewport.x) / viewport.zoom,
      y: (clientY - rect.top - viewport.y) / viewport.zoom,
    };
  };

  const redrawImmediate = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderWorldCanvas(ctx);
    ctx.restore();
  };

  const eraseAt = (pt: { x: number; y: number }) => {
    const radius = Math.max(12, size * 1.6) / viewport.zoom;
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
      for (const p of s.points) {
        const dx = p.x - pt.x;
        const dy = p.y - pt.y;
        if (dx * dx + dy * dy <= r2) {
          hitIds.push(s.id);
          break;
        }
      }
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

    // Multi-touch pinch-to-zoom & two-finger pan for mobile/tablet
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const rect = containerRef.current!.getBoundingClientRect();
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

    if (e.button === 1 || tool === 'hand' || spaceDown) {
      panningRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        vpX: viewport.x,
        vpY: viewport.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    setSelectedObjId(null);
    setEditingTextId(null);

    const worldPt = screenToWorld(e.clientX, e.clientY);

    if (tool === 'comment') {
      if (canComment) onAddCommentAt(worldPt);
      return;
    }

    if (readOnly) return;
    const activeLayer = doc.layers.find((l) => l.id === activeLayerId);
    if (activeLayer?.locked) return;

    if (tool === 'text') {
      const newText: TextObject = {
        id: `txt-${Date.now().toString(36)}`,
        layerId: activeLayerId,
        type: 'text',
        x: worldPt.x,
        y: worldPt.y,
        width: 260,
        height: 70,
        text: 'Double-click to edit note...',
        color,
        fontSize: 18,
      };
      maybeExpandPages(worldPt.y + 70);
      onUpsertObject(newText);
      setSelectedObjId(newText.id);
      setEditingTextId(newText.id);
      return;
    }

    if (tool === 'eraser') {
      e.currentTarget.setPointerCapture(e.pointerId);
      eraseAt(worldPt);
      return;
    }

    if (tool === 'lasso') {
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

    if (INK_TOOLS.has(tool)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pressure = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.7;
      const stroke: Stroke = {
        id: `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        layerId: activeLayerId,
        tool: tool as Stroke['tool'],
        color,
        size,
        opacity,
        points: [{ x: worldPt.x, y: worldPt.y, p: pressure }],
      };
      activeStrokeRef.current = stroke;
      onLiveStroke(stroke);
      redrawImmediate();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size >= 2 && pinchRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const newDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const rect = containerRef.current!.getBoundingClientRect();
      const newMidX = (pts[0].x + pts[1].x) * 0.5 - rect.left;
      const newMidY = (pts[0].y + pts[1].y) * 0.5 - rect.top;
      const { dist, midX, midY, vp } = pinchRef.current;
      const nextZoom = Math.max(0.15, Math.min(5, vp.zoom * (newDist / dist)));
      const ratio = nextZoom / vp.zoom;
      setViewport({
        zoom: nextZoom,
        x: newMidX - (midX - vp.x) * ratio,
        y: newMidY - (midY - vp.y) * ratio,
      });
      return;
    }

    const worldPt = screenToWorld(e.clientX, e.clientY);
    onCursorMove(worldPt);

    if (panningRef.current) {
      const dx = e.clientX - panningRef.current.startX;
      const dy = e.clientY - panningRef.current.startY;
      setViewport((vp) => ({
        ...vp,
        x: panningRef.current!.vpX + dx,
        y: panningRef.current!.vpY + dy,
      }));
      return;
    }

    if (draggingObjRef.current) {
      const d = draggingObjRef.current;
      const obj = doc.objects.find((o) => o.id === d.id);
      if (!obj) return;
      const dx = (e.clientX - d.startX) / viewport.zoom;
      const dy = (e.clientY - d.startY) / viewport.zoom;
      if (d.mode === 'move') {
        onUpsertObject({ ...obj, x: d.origX + dx, y: d.origY + dy });
      } else {
        onUpsertObject({
          ...obj,
          width: Math.max(120, d.origW + dx),
          height: Math.max(54, d.origH + dy),
        });
      }
      return;
    }

    if (tool === 'eraser' && e.buttons === 1 && !readOnly) {
      eraseAt(worldPt);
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

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = containerRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (e.ctrlKey || e.metaKey) {
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      setViewport((vp) => {
        const nextZoom = Math.max(0.15, Math.min(5, vp.zoom * factor));
        const ratio = nextZoom / vp.zoom;
        return {
          zoom: nextZoom,
          x: mx - (mx - vp.x) * ratio,
          y: my - (my - vp.y) * ratio,
        };
      });
    } else if (doc.mode === 'paged' && !e.shiftKey) {
      // Natural vertical scrolling through infinite pages
      setViewport((vp) => ({ ...vp, x: vp.x - e.deltaX, y: vp.y - e.deltaY }));
    } else {
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      setViewport((vp) => {
        const nextZoom = Math.max(0.15, Math.min(5, vp.zoom * factor));
        const ratio = nextZoom / vp.zoom;
        return {
          zoom: nextZoom,
          x: mx - (mx - vp.x) * ratio,
          y: my - (my - vp.y) * ratio,
        };
      });
    }
  };

  const startObjDrag = (e: React.PointerEvent, obj: CanvasObject, mode: 'move' | 'resize') => {
    e.stopPropagation();
    if (readOnly) return;
    setSelectedObjId(obj.id);
    draggingObjRef.current = {
      id: obj.id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: obj.x,
      origY: obj.y,
      origW: obj.width,
      origH: obj.height,
    };
  };

  const layerMap = new Map(doc.layers.map((l) => [l.id, l]));
  const isDrawingMode = INK_TOOLS.has(tool) || tool === 'eraser';
  const currentCenterWorldY = (dims.h * 0.5 - viewport.y) / viewport.zoom;
  const currentPage = doc.mode === 'paged' ? getPageNumberAtWorldY(doc, currentCenterWorldY) : null;

  const cursorClass =
    tool === 'hand' || spaceDown
      ? 'cursor-hand'
      : tool === 'eraser'
        ? 'cursor-erase'
        : INK_TOOLS.has(tool)
          ? 'cursor-draw'
          : '';

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files?.length) {
          onDropFiles(e.dataTransfer.files, screenToWorld(e.clientX, e.clientY));
        }
      }}
      className={`ab-canvas-stage ${cursorClass}`}
    >
      <canvas ref={canvasRef} className="ab-canvas-stage__canvas" />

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
            obj.type === 'simulation' ||
            obj.type === 'graph' ||
            obj.type === 'video' ||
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
                if (obj.type !== 'simulation' && obj.type !== 'graph') {
                  startObjDrag(e, obj, 'move');
                }
              }}
              className={`ab-obj ${selected && obj.type !== 'simulation' && obj.type !== 'graph' ? 'is-selected' : ''}`}
            >
              {obj.type === 'image' && (
                <div className="ab-obj__img-wrap">
                  <img
                    src={obj.src}
                    alt={obj.alt || obj.originalFilename || 'Image'}
                    draggable={false}
                  />
                  {obj.originalFilename && <div className="ab-obj__filename">{obj.originalFilename}</div>}
                </div>
              )}

              {obj.type === 'video' && (
                <div className="ab-obj__video-card">
                  <div className="ab-obj__video-card-bar">
                    <span className="ab-truncate">{obj.originalFilename}</span>
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => onDeleteObject(obj.id)}
                      className="ab-btn ab-btn--danger ab-btn--icon"
                      style={{ width: 22, height: 22 }}
                    >
                      <Trash2 size={13} />
                    </button>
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
                const graphHint = interpretHumanMath(obj.latex);
                return (
                  <div
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onEditMath(obj);
                    }}
                    style={{
                      backgroundColor: obj.background || 'rgba(15, 23, 42, 0.78)',
                      color: obj.color,
                      fontSize: obj.fontSize,
                    }}
                    className="ab-obj__math-box"
                  >
                    <div dangerouslySetInnerHTML={{ __html: renderLatexToHtml(obj.latex, obj.displayMode).html }} />
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => onEditMath(obj)}
                      title="Edit LaTeX"
                      className="ab-obj__math-box-edit"
                    >
                      <Edit3 size={13} />
                    </button>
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
            const iframeInteractive = !anyModalOpen && (!isDrawingMode || !!unlockedDesmos[dObj.id]);
            const cardInteractive = !isDrawingMode || !!unlockedDesmos[dObj.id] || selected;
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
                      className={`ab-badge ${dObj.dimension === '3d' ? 'ab-badge--violet' : 'ab-badge--emerald'}`}
                      style={{ padding: '1px 6px', fontSize: 10 }}
                    >
                      Desmos {dObj.dimension.toUpperCase()}
                    </span>
                    <span className="ab-truncate" style={{ fontSize: 12, fontWeight: 600 }}>
                      {dObj.title}
                    </span>
                  </div>
                  <div className="ab-row" style={{ gap: 4 }} onPointerDown={(e) => e.stopPropagation()}>
                    <button
                      onClick={() =>
                        setUnlockedDesmos((prev) => ({ ...prev, [dObj.id]: !prev[dObj.id] }))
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
                <div className="ab-desmos-card__body">
                  {anyModalOpen && (
                    <div className="ab-desmos-card__paused">Desmos paused while dialog is open</div>
                  )}
                  <iframe
                    src={dObj.embedUrl}
                    title={dObj.title}
                    style={{
                      pointerEvents: iframeInteractive ? 'auto' : 'none',
                      display: anyModalOpen ? 'none' : 'block',
                    }}
                  />
                </div>
                {selected && (
                  <div
                    onPointerDown={(e) => startObjDrag(e, dObj, 'resize')}
                    title="Resize"
                    className="ab-obj__resize-handle"
                  />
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
