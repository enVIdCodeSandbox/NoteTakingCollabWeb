import type { NotebookDocument, PaperTemplate, Stroke, Viewport } from '../types/canvas';

export const PAGE_OFFSET_X = 60;
export const PAGE_OFFSET_Y = 60;
export const PAGE_GAP = 40;

export interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const strokeBBoxCache = new WeakMap<Stroke, WorldBounds>();

export function getStrokeBBox(stroke: Stroke): WorldBounds {
  const cached = strokeBBoxCache.get(stroke);
  if (cached) return cached;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of stroke.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  const pad = Math.max(12, stroke.size * 2);
  const box: WorldBounds = Number.isFinite(minX)
    ? { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad }
    : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  strokeBBoxCache.set(stroke, box);
  return box;
}

export function getViewportWorldBounds(
  screenW: number,
  screenH: number,
  vp: Viewport,
  marginPx = 120
): WorldBounds {
  const minX = (-marginPx - vp.x) / vp.zoom;
  const minY = (-marginPx - vp.y) / vp.zoom;
  const maxX = (screenW + marginPx - vp.x) / vp.zoom;
  const maxY = (screenH + marginPx - vp.y) / vp.zoom;
  return { minX, minY, maxX, maxY };
}

export function intersectsBounds(a: WorldBounds, b: WorldBounds): boolean {
  return a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY;
}

export function getPageStride(doc: NotebookDocument): number {
  return doc.pageHeight + (doc.seamlessExport ? 0 : PAGE_GAP);
}

export function getPageNumberAtWorldY(doc: NotebookDocument, worldY: number): number {
  const stride = Math.max(100, getPageStride(doc));
  return Math.max(1, Math.floor((worldY - PAGE_OFFSET_Y) / stride) + 1);
}

export function isPointInsidePagedArea(doc: NotebookDocument, pt: { x: number; y: number }): boolean {
  if (doc.mode !== 'paged') return true;
  if (pt.x < PAGE_OFFSET_X || pt.x > PAGE_OFFSET_X + doc.pageWidth) return false;
  if (pt.y < PAGE_OFFSET_Y) return false;
  if (doc.seamlessExport) return true;
  const stride = Math.max(100, getPageStride(doc));
  const relY = (pt.y - PAGE_OFFSET_Y) % stride;
  return relY <= doc.pageHeight;
}

export function clampPointToPagedBounds(doc: NotebookDocument, pt: { x: number; y: number }): { x: number; y: number } {
  if (doc.mode !== 'paged') return pt;
  const pad = 2;
  const x = Math.max(PAGE_OFFSET_X + pad, Math.min(PAGE_OFFSET_X + doc.pageWidth - pad, pt.x));
  let y = Math.max(PAGE_OFFSET_Y + pad, pt.y);
  if (!doc.seamlessExport) {
    const stride = Math.max(100, getPageStride(doc));
    const pageIdx = Math.max(0, Math.floor((y - PAGE_OFFSET_Y) / stride));
    const pageTop = PAGE_OFFSET_Y + pageIdx * stride;
    const pageBot = pageTop + doc.pageHeight - pad;
    if (y > pageBot) y = pageBot;
  }
  return { x, y };
}

export function clampRectToPagedBounds(
  doc: NotebookDocument,
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number; width: number; height: number } {
  if (doc.mode !== 'paged') return { x, y, width, height };
  const clampedW = Math.min(width, Math.max(80, doc.pageWidth - 16));
  const clampedX = Math.max(PAGE_OFFSET_X + 8, Math.min(PAGE_OFFSET_X + doc.pageWidth - clampedW - 8, x));
  const clampedY = Math.max(PAGE_OFFSET_Y + 8, y);
  return { x: clampedX, y: clampedY, width: clampedW, height };
}

export function getTemplateColors(template: PaperTemplate) {
  switch (template) {
    case 'light-grid':
    case 'light-lined':
    case 'light-dots':
    case 'light-cornell':
    case 'light-blank':
      return { bg: '#f8fafc', line: 'rgba(100,116,139,0.22)', accent: 'rgba(239,68,68,0.38)', isLight: true };
    case 'chalkboard':
      return { bg: '#152822', line: 'rgba(226,232,240,0.09)', accent: 'rgba(251,191,36,0.25)', isLight: false };
    case 'isometric':
      return { bg: '#0b1120', line: 'rgba(56,189,248,0.14)', accent: 'rgba(56,189,248,0.25)', isLight: false };
    case 'dark-dots':
    case 'dark-blank':
    case 'dark-grid':
    default:
      return { bg: '#0b1120', line: 'rgba(148,163,184,0.13)', accent: 'rgba(56,189,248,0.28)', isLight: false };
  }
}

export function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  doc: NotebookDocument,
  vp: Viewport,
  showPageGuides = true
) {
  const { bg, line, accent } = getTemplateColors(doc.template);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  if (doc.template === 'dark-blank' || doc.template === 'light-blank') {
    if (doc.mode === 'paged' && showPageGuides) drawVisiblePages(ctx, width, height, doc, vp);
    return;
  }

  const gridSize = 32 * vp.zoom;
  if (gridSize < 6) {
    if (doc.mode === 'paged' && showPageGuides) drawVisiblePages(ctx, width, height, doc, vp);
    return;
  }

  const startX = ((vp.x % gridSize) + gridSize) % gridSize;
  const startY = ((vp.y % gridSize) + gridSize) % gridSize;

  ctx.save();
  if (doc.template === 'dark-grid' || doc.template === 'light-grid' || doc.template === 'chalkboard') {
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x < width; x += gridSize) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = startY; y < height; y += gridSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  } else if (doc.template === 'light-lined' || doc.template === 'light-cornell') {
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = startY; y < height; y += gridSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
    if (doc.template === 'light-cornell') {
      const cueX = vp.x + 240 * vp.zoom;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cueX, 0);
      ctx.lineTo(cueX, height);
      ctx.stroke();
    }
  } else if (doc.template === 'dark-dots' || doc.template === 'light-dots') {
    ctx.fillStyle = line;
    const r = Math.max(1, 1.4 * vp.zoom);
    for (let x = startX; x < width; x += gridSize) {
      for (let y = startY; y < height; y += gridSize) {
        ctx.fillRect(x - r * 0.5, y - r * 0.5, r, r);
      }
    }
  } else if (doc.template === 'isometric') {
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    const step = gridSize * 1.2;
    const tan30 = Math.tan(Math.PI / 6);
    ctx.beginPath();
    for (let x = startX - height * 2; x < width + height * 2; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x + height / tan30, height);
      ctx.moveTo(x, 0);
      ctx.lineTo(x - height / tan30, height);
    }
    for (let x = startX; x < width; x += step * 0.5) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    ctx.stroke();
  }
  ctx.restore();

  if (doc.mode === 'paged' && showPageGuides) {
    drawVisiblePages(ctx, width, height, doc, vp);
  }
}

/**
 * O(1) virtualized page renderer — supports infinite pages without ever lagging.
 */
function drawVisiblePages(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  doc: NotebookDocument,
  vp: Viewport
) {
  if (doc.seamlessExport) return;

  const stride = Math.max(100, getPageStride(doc));
  const worldTop = -vp.y / vp.zoom;
  const worldBottom = (height - vp.y) / vp.zoom;

  const firstIdx = Math.max(0, Math.floor((worldTop - PAGE_OFFSET_Y) / stride));
  const maxPageIdx =
    doc.infinitePages !== false
      ? Math.max(doc.pageCount - 1, Math.ceil((worldBottom - PAGE_OFFSET_Y) / stride) + 1)
      : Math.max(0, doc.pageCount - 1);
  const lastIdx = Math.min(maxPageIdx, Math.ceil((worldBottom - PAGE_OFFSET_Y) / stride) + 1);

  ctx.save();
  const wIn = (doc.pageWidthIn ?? 8.5).toFixed(2).replace(/\.00$/, '');
  const hIn = (doc.pageHeightIn ?? 11).toFixed(2).replace(/\.00$/, '');
  const px = vp.x + PAGE_OFFSET_X * vp.zoom;
  const pw = doc.pageWidth * vp.zoom;
  const ph = doc.pageHeight * vp.zoom;

  // Shade outside-page printable boundaries so users clearly see the PDF writable area
  ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
  if (px > 0) ctx.fillRect(0, 0, px, height);
  if (px + pw < width) ctx.fillRect(px + pw, 0, width - (px + pw), height);
  const firstPageTopPx = vp.y + PAGE_OFFSET_Y * vp.zoom;
  if (firstPageTopPx > 0) ctx.fillRect(px, 0, pw, firstPageTopPx);

  for (let i = firstIdx; i <= lastIdx; i++) {
    const py = vp.y + (PAGE_OFFSET_Y + i * stride) * vp.zoom;
    if (py + ph < -40 || py > height + 40) continue;

    // Shade page gap between pages
    if (stride > doc.pageHeight) {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
      ctx.fillRect(px, py + ph, pw, (stride - doc.pageHeight) * vp.zoom);
    }

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 5]);
    ctx.strokeRect(px, py, pw, ph);
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.font = '600 11px monospace';
    ctx.fillText(`Page ${i + 1} · ${wIn}×${hIn} in (PDF Area)`, px + 8, py - 8);
  }
  ctx.restore();
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, layerOpacity = 1, zoom = 1) {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  ctx.globalAlpha = stroke.opacity * layerOpacity;
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineCap = stroke.tool === 'highlighter' || stroke.tool === 'marker' ? 'butt' : 'round';
  ctx.lineJoin = 'round';

  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = Math.min(0.36, stroke.opacity * layerOpacity);
  }

  if (
    stroke.tool === 'line' ||
    stroke.tool === 'arrow' ||
    stroke.tool === 'rect' ||
    stroke.tool === 'ellipse' ||
    stroke.tool === 'axes'
  ) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    ctx.lineWidth = stroke.size;
    if (stroke.tool === 'line') {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else if (stroke.tool === 'arrow') {
      drawArrowHead(ctx, a.x, a.y, b.x, b.y, stroke.size);
    } else if (stroke.tool === 'rect') {
      ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    } else if (stroke.tool === 'ellipse') {
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const rx = Math.abs(b.x - a.x) / 2;
      const ry = Math.abs(b.y - a.y) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (stroke.tool === 'axes') {
      const x1 = Math.min(a.x, b.x);
      const x2 = Math.max(a.x, b.x);
      const y1 = Math.min(a.y, b.y);
      const y2 = Math.max(a.y, b.y);
      const ox = (x1 + x2) / 2;
      const oy = (y1 + y2) / 2;
      drawArrowHead(ctx, x1, oy, x2, oy, stroke.size);
      drawArrowHead(ctx, ox, y2, ox, y1, stroke.size);
      const step = Math.max(16, Math.min(40, (x2 - x1) / 8));
      ctx.lineWidth = Math.max(1, stroke.size * 0.65);
      for (let x = ox + step; x < x2 - 12; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, oy - 4);
        ctx.lineTo(x, oy + 4);
        ctx.stroke();
      }
      for (let x = ox - step; x > x1 + 12; x -= step) {
        ctx.beginPath();
        ctx.moveTo(x, oy - 4);
        ctx.lineTo(x, oy + 4);
        ctx.stroke();
      }
      for (let y = oy + step; y < y2 - 12; y += step) {
        ctx.beginPath();
        ctx.moveTo(ox - 4, y);
        ctx.lineTo(ox + 4, y);
        ctx.stroke();
      }
      for (let y = oy - step; y > y1 + 12; y -= step) {
        ctx.beginPath();
        ctx.moveTo(ox - 4, y);
        ctx.lineTo(ox + 4, y);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, Math.max(1, stroke.size * 0.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const minDistSq = zoom < 0.7 ? (1.6 / zoom) ** 2 : 0;
  const usePressure = (stroke.tool === 'fountain' || stroke.tool === 'pencil') && zoom > 0.35;

  if (!usePressure) {
    ctx.lineWidth = stroke.size;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    let lastX = pts[0].x;
    let lastY = pts[0].y;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      if (minDistSq > 0) {
        const dx = p.x - lastX;
        const dy = p.y - lastY;
        if (dx * dx + dy * dy < minDistSq) continue;
      }
      const next = pts[i + 1];
      ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) * 0.5, (p.y + next.y) * 0.5);
      lastX = p.x;
      lastY = p.y;
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  } else {
    let prev = pts[0];
    for (let i = 1; i < pts.length; i++) {
      const curr = pts[i];
      if (minDistSq > 0 && i < pts.length - 1) {
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        if (dx * dx + dy * dy < minDistSq) continue;
      }
      const pressure = Math.max(0.25, Math.min(1.35, (prev.p + curr.p) * 0.65));
      ctx.lineWidth = Math.max(0.8, stroke.size * pressure);
      if (stroke.tool === 'pencil') {
        ctx.globalAlpha = stroke.opacity * layerOpacity * (0.55 + pressure * 0.35);
      }
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
      prev = curr;
    }
  }

  ctx.restore();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  size: number
) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = Math.max(10, size * 4);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
  ctx.stroke();
}

export function getDocumentBounds(doc: NotebookDocument): WorldBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of doc.strokes) {
    const b = getStrokeBBox(s);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  for (const o of doc.objects) {
    if (o.x < minX) minX = o.x;
    if (o.y < minY) minY = o.y;
    if (o.x + o.width > maxX) maxX = o.x + o.width;
    if (o.y + o.height > maxY) maxY = o.y + o.height;
  }

  if (doc.mode === 'paged') {
    const stride = getPageStride(doc);
    const contentPages = Number.isFinite(maxY) ? getPageNumberAtWorldY(doc, maxY) : 1;
    const totalPages = Math.max(doc.pageCount, contentPages);
    return {
      minX: PAGE_OFFSET_X,
      minY: PAGE_OFFSET_Y,
      maxX: PAGE_OFFSET_X + doc.pageWidth,
      maxY: PAGE_OFFSET_Y + totalPages * stride,
    };
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 1280, maxY: 720 };
  }
  const pad = 64;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}
