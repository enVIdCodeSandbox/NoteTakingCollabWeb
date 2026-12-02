import type { CanvasObject, Stroke, StrokePoint, TextObject } from '../types/canvas';

export type SketchSourceKind =
  | 'svg'
  | 'concepts'
  | 'freeform'
  | 'excalidraw'
  | 'xournalpp'
  | 'axiom-json'
  | 'pdf'
  | 'image'
  | 'unknown';

export interface ParsedSketchResult {
  sourceKind: SketchSourceKind;
  sourceLabel: string;
  strokes: Stroke[];
  objects: CanvasObject[];
  previewImages: { name: string; dataUrl: string; width: number; height: number }[];
  notes: string[];
}

const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function detectSketchSource(filename: string, mimeType = ''): SketchSourceKind {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.svg') || mimeType === 'image/svg+xml') return 'svg';
  if (lower.endsWith('.concept') || lower.endsWith('.concepts')) return 'concepts';
  if (lower.endsWith('.freeform')) return 'freeform';
  if (lower.endsWith('.excalidraw') || lower.endsWith('.excalidraw.json')) return 'excalidraw';
  if (lower.endsWith('.xopp') || lower.endsWith('.xoj')) return 'xournalpp';
  if (lower.endsWith('.json')) return 'axiom-json';
  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') return 'pdf';
  if (mimeType.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(lower)) {
    return 'image';
  }
  return 'unknown';
}

export function simplifyPolyline(pts: StrokePoint[], tolerance = 1.4): StrokePoint[] {
  if (pts.length <= 2) return pts;
  const sqTol = tolerance * tolerance;

  const sqSegDist = (p: StrokePoint, a: StrokePoint, b: StrokePoint) => {
    let x = a.x;
    let y = a.y;
    let dx = b.x - x;
    let dy = b.y - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p.x - x) * dx + (p.y - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) {
        x = b.x;
        y = b.y;
      } else if (t > 0) {
        x += dx * t;
        y += dy * t;
      }
    }
    dx = p.x - x;
    dy = p.y - y;
    return dx * dx + dy * dy;
  };

  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;

  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let maxDist = 0;
    let index = 0;
    for (let i = first + 1; i < last; i++) {
      const d = sqSegDist(pts[i], pts[first], pts[last]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (maxDist > sqTol) {
      keep[index] = 1;
      if (index - first > 1) stack.push([first, index]);
      if (last - index > 1) stack.push([index, last]);
    }
  }

  const out: StrokePoint[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

function normalizeColor(raw: string | undefined | null, fallback = '#f8fafc'): string {
  if (!raw) return fallback;
  const s = raw.trim();
  if (!s || s === 'none' || s === 'transparent') return fallback;
  return s;
}

/**
 * Evaluates SVG `<path d="...">` command strings into one or more polylines.
 */
export function parseSvgPathData(d: string): StrokePoint[][] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return [];

  const subpaths: StrokePoint[][] = [];
  let cur: StrokePoint[] = [];
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastC2x = 0;
  let lastC2y = 0;
  let lastQx = 0;
  let lastQy = 0;

  const isCmd = (tok: string) => /^[a-zA-Z]$/.test(tok);
  const nextNum = () => {
    const v = parseFloat(tokens[i] || '0');
    i++;
    return Number.isFinite(v) ? v : 0;
  };
  const hasMoreNums = () => i < tokens.length && !isCmd(tokens[i]);

  const flushSub = () => {
    if (cur.length >= 2) subpaths.push(simplifyPolyline(cur, 0.8));
    else if (cur.length === 1) subpaths.push(cur);
    cur = [];
  };

  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
      if (cmd === 'Z' || cmd === 'z') {
        if (cur.length > 0) {
          cur.push({ x: sx, y: sy, p: 0.7 });
          cx = sx;
          cy = sy;
          flushSub();
        }
        continue;
      }
    }
    if (!cmd) break;

    if (cmd === 'M' || cmd === 'm') {
      let firstMove = true;
      while (hasMoreNums()) {
        const x = nextNum() + (cmd === 'm' ? cx : 0);
        const y = nextNum() + (cmd === 'm' ? cy : 0);
        if (firstMove) {
          flushSub();
          cx = x;
          cy = y;
          sx = x;
          sy = y;
          cur.push({ x, y, p: 0.7 });
          firstMove = false;
        } else {
          cx = x;
          cy = y;
          cur.push({ x, y, p: 0.7 });
        }
      }
      cmd = cmd === 'm' ? 'l' : 'L';
      continue;
    }

    if (cmd === 'L' || cmd === 'l') {
      while (hasMoreNums()) {
        cx = nextNum() + (cmd === 'l' ? cx : 0);
        cy = nextNum() + (cmd === 'l' ? cy : 0);
        cur.push({ x: cx, y: cy, p: 0.7 });
      }
      continue;
    }

    if (cmd === 'H' || cmd === 'h') {
      while (hasMoreNums()) {
        cx = nextNum() + (cmd === 'h' ? cx : 0);
        cur.push({ x: cx, y: cy, p: 0.7 });
      }
      continue;
    }

    if (cmd === 'V' || cmd === 'v') {
      while (hasMoreNums()) {
        cy = nextNum() + (cmd === 'v' ? cy : 0);
        cur.push({ x: cx, y: cy, p: 0.7 });
      }
      continue;
    }

    if (cmd === 'C' || cmd === 'c' || cmd === 'S' || cmd === 's') {
      const rel = cmd === 'c' || cmd === 's';
      const smooth = cmd === 'S' || cmd === 's';
      while (hasMoreNums()) {
        const x1 = smooth ? 2 * cx - lastC2x : nextNum() + (rel ? cx : 0);
        const y1 = smooth ? 2 * cy - lastC2y : nextNum() + (rel ? cy : 0);
        const x2 = nextNum() + (rel ? cx : 0);
        const y2 = nextNum() + (rel ? cy : 0);
        const x = nextNum() + (rel ? cx : 0);
        const y = nextNum() + (rel ? cy : 0);
        const steps = 10;
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const u = 1 - t;
          const px = u * u * u * cx + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x;
          const py = u * u * u * cy + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y;
          cur.push({ x: px, y: py, p: 0.7 });
        }
        lastC2x = x2;
        lastC2y = y2;
        cx = x;
        cy = y;
      }
      continue;
    }

    if (cmd === 'Q' || cmd === 'q' || cmd === 'T' || cmd === 't') {
      const rel = cmd === 'q' || cmd === 't';
      const smooth = cmd === 'T' || cmd === 't';
      while (hasMoreNums()) {
        const qx = smooth ? 2 * cx - lastQx : nextNum() + (rel ? cx : 0);
        const qy = smooth ? 2 * cy - lastQy : nextNum() + (rel ? cy : 0);
        const x = nextNum() + (rel ? cx : 0);
        const y = nextNum() + (rel ? cy : 0);
        const steps = 8;
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const u = 1 - t;
          cur.push({
            x: u * u * cx + 2 * u * t * qx + t * t * x,
            y: u * u * cy + 2 * u * t * qy + t * t * y,
            p: 0.7,
          });
        }
        lastQx = qx;
        lastQy = qy;
        cx = x;
        cy = y;
      }
      continue;
    }

    if (cmd === 'A' || cmd === 'a') {
      const rel = cmd === 'a';
      while (hasMoreNums()) {
        const rx = nextNum();
        const ry = nextNum();
        nextNum(); // rotation
        nextNum(); // large-arc
        nextNum(); // sweep
        const x = nextNum() + (rel ? cx : 0);
        const y = nextNum() + (rel ? cy : 0);
        // Approximate arc cleanly with midpoint bulge
        const steps = 8;
        const mx = (cx + x) * 0.5;
        const my = (cy + y) * 0.5;
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const arch = Math.sin(t * Math.PI) * Math.min(Math.abs(rx), Math.abs(ry)) * 0.25;
          cur.push({
            x: cx + (x - cx) * t,
            y: cy + (y - cy) * t - (my > cy ? -arch : arch),
            p: 0.7,
          });
        }
        void mx;
        cx = x;
        cy = y;
      }
      continue;
    }

    // Consume unexpected token to guarantee termination
    i++;
  }
  flushSub();
  return subpaths;
}

function parseTransformAttr(transform: string | null): { tx: number; ty: number; sx: number; sy: number } {
  let tx = 0;
  let ty = 0;
  let sx = 1;
  let sy = 1;
  if (!transform) return { tx, ty, sx, sy };
  const tr = transform.match(/translate\(\s*([^,\s)]+)(?:[\s,]+([^)]+))?\s*\)/i);
  if (tr) {
    tx += parseFloat(tr[1]) || 0;
    ty += parseFloat(tr[2] || '0') || 0;
  }
  const sc = transform.match(/scale\(\s*([^,\s)]+)(?:[\s,]+([^)]+))?\s*\)/i);
  if (sc) {
    const s1 = parseFloat(sc[1]) || 1;
    sx *= s1;
    sy *= sc[2] !== undefined ? parseFloat(sc[2]) || s1 : s1;
  }
  return { tx, ty, sx, sy };
}

function getAttrOrStyle(el: Element, key: string): string | undefined {
  const direct = el.getAttribute(key);
  if (direct !== null) return direct;
  const style = el.getAttribute('style');
  if (style) {
    const m = style.match(new RegExp(`(?:^|;)\\s*${key}\\s*:\\s*([^;]+)`, 'i'));
    if (m) return m[1].trim();
  }
  return undefined;
}

/**
 * Parses an SVG document (from Concepts, Illustrator, Inkscape, Freeform, etc.)
 * into editable AxiomBoard vector strokes & text objects.
 */
export function parseSvgSketch(
  svgText: string,
  origin: { x: number; y: number },
  layerId: string,
  label = 'SVG Vector Sketch'
): ParsedSketchResult {
  const strokes: Stroke[] = [];
  const objects: CanvasObject[] = [];

  if (typeof DOMParser === 'undefined') {
    return {
      sourceKind: 'svg',
      sourceLabel: label,
      strokes: parseSvgRegexFallback(svgText, origin, layerId),
      objects: [],
      previewImages: [],
      notes: ['Parsed SVG path elements'],
    };
  }

  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  let offsetX = 0;
  let offsetY = 0;
  let normScale = 1;

  if (svgEl) {
    const vb = svgEl.getAttribute('viewBox');
    if (vb) {
      const nums = vb.trim().split(/[\s,]+/).map(Number);
      if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
        offsetX = -nums[0];
        offsetY = -nums[1];
        const maxDim = Math.max(nums[2], nums[3]);
        if (maxDim > 900) normScale = 720 / maxDim;
        else if (maxDim < 120) normScale = 360 / maxDim;
      }
    }
  }

  const mapPt = (x: number, y: number, tf: { tx: number; ty: number; sx: number; sy: number }): StrokePoint => ({
    x: origin.x + (x * tf.sx + tf.tx + offsetX) * normScale,
    y: origin.y + (y * tf.sy + tf.ty + offsetY) * normScale,
    p: 0.7,
  });

  const walk = (el: Element, parentTf: { tx: number; ty: number; sx: number; sy: number }, inheritedColor?: string, inheritedWidth?: number) => {
    const ownTf = parseTransformAttr(el.getAttribute('transform'));
    const tf = {
      tx: parentTf.tx + ownTf.tx * parentTf.sx,
      ty: parentTf.ty + ownTf.ty * parentTf.sy,
      sx: parentTf.sx * ownTf.sx,
      sy: parentTf.sy * ownTf.sy,
    };

    const rawStroke = getAttrOrStyle(el, 'stroke');
    const rawFill = getAttrOrStyle(el, 'fill');
    const strokeColor =
      rawStroke && rawStroke !== 'none'
        ? normalizeColor(rawStroke)
        : rawFill && rawFill !== 'none'
          ? normalizeColor(rawFill)
          : inheritedColor || '#f8fafc';
    const rawWidth = parseFloat(getAttrOrStyle(el, 'stroke-width') || '');
    const width = Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : inheritedWidth || 2.5;
    const rawOpacity = parseFloat(getAttrOrStyle(el, 'stroke-opacity') || getAttrOrStyle(el, 'opacity') || '1');
    const opacity = Number.isFinite(rawOpacity) ? Math.max(0.1, Math.min(1, rawOpacity)) : 1;

    const tag = el.tagName.toLowerCase();
    if (tag === 'path') {
      const d = el.getAttribute('d') || '';
      const polys = parseSvgPathData(d);
      for (const poly of polys) {
        strokes.push({
          id: uid('svg-st'),
          layerId,
          tool: 'fountain',
          color: strokeColor,
          size: Math.max(1.2, Math.min(28, width * normScale)),
          opacity,
          points: poly.map((p) => mapPt(p.x, p.y, tf)),
        });
      }
    } else if (tag === 'polyline' || tag === 'polygon') {
      const rawPts = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
      const pts: StrokePoint[] = [];
      for (let k = 0; k + 1 < rawPts.length; k += 2) {
        if (Number.isFinite(rawPts[k]) && Number.isFinite(rawPts[k + 1])) {
          pts.push(mapPt(rawPts[k], rawPts[k + 1], tf));
        }
      }
      if (tag === 'polygon' && pts.length >= 2) pts.push({ ...pts[0] });
      if (pts.length >= 2) {
        strokes.push({
          id: uid('svg-poly'),
          layerId,
          tool: 'pen',
          color: strokeColor,
          size: Math.max(1.2, Math.min(28, width * normScale)),
          opacity,
          points: pts,
        });
      }
    } else if (tag === 'line') {
      const x1 = parseFloat(el.getAttribute('x1') || '0');
      const y1 = parseFloat(el.getAttribute('y1') || '0');
      const x2 = parseFloat(el.getAttribute('x2') || '0');
      const y2 = parseFloat(el.getAttribute('y2') || '0');
      strokes.push({
        id: uid('svg-ln'),
        layerId,
        tool: 'line',
        color: strokeColor,
        size: Math.max(1.2, Math.min(28, width * normScale)),
        opacity,
        points: [mapPt(x1, y1, tf), mapPt(x2, y2, tf)],
      });
    } else if (tag === 'rect') {
      const x = parseFloat(el.getAttribute('x') || '0');
      const y = parseFloat(el.getAttribute('y') || '0');
      const w = parseFloat(el.getAttribute('width') || '0');
      const h = parseFloat(el.getAttribute('height') || '0');
      if (w > 1 && h > 1) {
        strokes.push({
          id: uid('svg-rect'),
          layerId,
          tool: 'rect',
          color: strokeColor,
          size: Math.max(1.2, Math.min(28, width * normScale)),
          opacity,
          points: [mapPt(x, y, tf), mapPt(x + w, y + h, tf)],
        });
      }
    } else if (tag === 'circle' || tag === 'ellipse') {
      const cxVal = parseFloat(el.getAttribute('cx') || '0');
      const cyVal = parseFloat(el.getAttribute('cy') || '0');
      const rx = tag === 'circle' ? parseFloat(el.getAttribute('r') || '0') : parseFloat(el.getAttribute('rx') || '0');
      const ry = tag === 'circle' ? rx : parseFloat(el.getAttribute('ry') || '0');
      if (rx > 0.5 && ry > 0.5) {
        strokes.push({
          id: uid('svg-ell'),
          layerId,
          tool: 'ellipse',
          color: strokeColor,
          size: Math.max(1.2, Math.min(28, width * normScale)),
          opacity,
          points: [mapPt(cxVal - rx, cyVal - ry, tf), mapPt(cxVal + rx, cyVal + ry, tf)],
        });
      }
    } else if (tag === 'text') {
      const content = (el.textContent || '').trim();
      if (content) {
        const x = parseFloat(el.getAttribute('x') || '0');
        const y = parseFloat(el.getAttribute('y') || '0');
        const pt = mapPt(x, y, tf);
        const fs = parseFloat(getAttrOrStyle(el, 'font-size') || '18') * normScale;
        const txtObj: TextObject = {
          id: uid('svg-txt'),
          layerId,
          type: 'text',
          x: pt.x,
          y: pt.y - 16,
          width: Math.max(160, content.length * 10),
          height: 48,
          text: content,
          color: normalizeColor(rawFill || strokeColor, '#f8fafc'),
          fontSize: Math.max(12, Math.min(48, Math.round(fs || 18))),
        };
        objects.push(txtObj);
      }
    }

    for (const child of Array.from(el.children)) {
      walk(child, tf, strokeColor, width);
    }
  };

  if (svgEl) {
    walk(svgEl, { tx: 0, ty: 0, sx: 1, sy: 1 });
  }

  return {
    sourceKind: 'svg',
    sourceLabel: label,
    strokes,
    objects,
    previewImages: [],
    notes: [`Extracted ${strokes.length} editable vector stroke(s) and ${objects.length} text element(s).`],
  };
}

function parseSvgRegexFallback(svgText: string, origin: { x: number; y: number }, layerId: string): Stroke[] {
  const strokes: Stroke[] = [];
  const pathRe = /<path\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = pathRe.exec(svgText)) !== null) {
    const attrs = m[1];
    const dMatch = attrs.match(/\bd=["']([^"']+)["']/i);
    if (!dMatch) continue;
    const strokeMatch = attrs.match(/\bstroke=["']([^"']+)["']/i);
    const widthMatch = attrs.match(/\bstroke-width=["']([^"']+)["']/i);
    const color = normalizeColor(strokeMatch?.[1], '#f8fafc');
    const size = Math.max(1.5, parseFloat(widthMatch?.[1] || '2.5') || 2.5);
    for (const poly of parseSvgPathData(dMatch[1])) {
      strokes.push({
        id: uid('svg-st'),
        layerId,
        tool: 'fountain',
        color,
        size,
        opacity: 1,
        points: poly.map((p) => ({ x: origin.x + p.x, y: origin.y + p.y, p: 0.7 })),
      });
    }
  }
  return strokes;
}

/**
 * Parses an Excalidraw `.excalidraw` / JSON sketch into editable AxiomBoard strokes & text boxes.
 */
export function parseExcalidrawSketch(
  jsonText: string,
  origin: { x: number; y: number },
  layerId: string
): ParsedSketchResult {
  const data = JSON.parse(jsonText);
  const elements: any[] = Array.isArray(data?.elements) ? data.elements : [];
  const active = elements.filter((e) => !e?.isDeleted);

  let minX = Infinity;
  let minY = Infinity;
  for (const el of active) {
    if (Number.isFinite(el.x)) minX = Math.min(minX, el.x);
    if (Number.isFinite(el.y)) minY = Math.min(minY, el.y);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
  }

  const strokes: Stroke[] = [];
  const objects: CanvasObject[] = [];

  for (const el of active) {
    const bx = origin.x + (Number(el.x) - minX);
    const by = origin.y + (Number(el.y) - minY);
    const color = normalizeColor(el.strokeColor === '#000000' || el.strokeColor === '#1e1e1e' ? '#f8fafc' : el.strokeColor, '#f8fafc');
    const size = Math.max(1.5, Number(el.strokeWidth) || 2.5);
    const opacity = Math.max(0.1, Math.min(1, (Number(el.opacity ?? 100) || 100) / 100));

    if (el.type === 'freedraw' && Array.isArray(el.points) && el.points.length > 0) {
      const pressures: number[] = Array.isArray(el.pressures) ? el.pressures : [];
      strokes.push({
        id: uid('exc-fd'),
        layerId,
        tool: 'fountain',
        color,
        size,
        opacity,
        points: el.points.map((pt: number[], i: number) => ({
          x: bx + (Number(pt[0]) || 0),
          y: by + (Number(pt[1]) || 0),
          p: pressures[i] ? Math.max(0.25, Math.min(1.2, pressures[i])) : 0.7,
        })),
      });
    } else if ((el.type === 'line' || el.type === 'arrow') && Array.isArray(el.points) && el.points.length >= 2) {
      strokes.push({
        id: uid('exc-ln'),
        layerId,
        tool: el.type === 'arrow' || el.endArrowhead ? 'arrow' : 'pen',
        color,
        size,
        opacity,
        points: el.points.map((pt: number[]) => ({
          x: bx + (Number(pt[0]) || 0),
          y: by + (Number(pt[1]) || 0),
          p: 0.7,
        })),
      });
    } else if (el.type === 'rectangle') {
      strokes.push({
        id: uid('exc-rect'),
        layerId,
        tool: 'rect',
        color,
        size,
        opacity,
        points: [
          { x: bx, y: by, p: 0.7 },
          { x: bx + (Number(el.width) || 60), y: by + (Number(el.height) || 60), p: 0.7 },
        ],
      });
    } else if (el.type === 'ellipse') {
      strokes.push({
        id: uid('exc-ell'),
        layerId,
        tool: 'ellipse',
        color,
        size,
        opacity,
        points: [
          { x: bx, y: by, p: 0.7 },
          { x: bx + (Number(el.width) || 60), y: by + (Number(el.height) || 60), p: 0.7 },
        ],
      });
    } else if (el.type === 'diamond') {
      const w = Number(el.width) || 60;
      const h = Number(el.height) || 60;
      strokes.push({
        id: uid('exc-dia'),
        layerId,
        tool: 'pen',
        color,
        size,
        opacity,
        points: [
          { x: bx + w / 2, y: by, p: 0.7 },
          { x: bx + w, y: by + h / 2, p: 0.7 },
          { x: bx + w / 2, y: by + h, p: 0.7 },
          { x: bx, y: by + h / 2, p: 0.7 },
          { x: bx + w / 2, y: by, p: 0.7 },
        ],
      });
    } else if (el.type === 'text' && typeof el.text === 'string' && el.text.trim()) {
      objects.push({
        id: uid('exc-txt'),
        layerId,
        type: 'text',
        x: bx,
        y: by,
        width: Math.max(180, Number(el.width) || 220),
        height: Math.max(48, Number(el.height) || 60),
        text: el.text,
        color,
        fontSize: Math.max(12, Math.round(Number(el.fontSize) || 18)),
      });
    }
  }

  return {
    sourceKind: 'excalidraw',
    sourceLabel: 'Excalidraw Sketch',
    strokes,
    objects,
    previewImages: [],
    notes: [`Imported ${strokes.length} vector element(s) and ${objects.length} text box(es) from Excalidraw.`],
  };
}

async function gunzipToString(buf: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buf);
  // Check gzip magic 0x1f 0x8b
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return await new Response(stream).text();
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Parses a Xournal++ `.xopp` / `.xoj` gzipped XML notebook into AxiomBoard strokes & text boxes.
 */
export async function parseXournalppSketch(
  buf: ArrayBuffer,
  origin: { x: number; y: number },
  layerId: string
): Promise<ParsedSketchResult> {
  const xmlText = await gunzipToString(buf);
  const strokes: Stroke[] = [];
  const objects: CanvasObject[] = [];

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    const pages = Array.from(doc.querySelectorAll('page'));
    let yOffset = 0;

    for (const pg of pages) {
      const pgH = parseFloat(pg.getAttribute('height') || '792') || 792;
      const strokeEls = Array.from(pg.querySelectorAll('stroke'));
      for (const stEl of strokeEls) {
        const toolRaw = (stEl.getAttribute('tool') || 'pen').toLowerCase();
        const tool: Stroke['tool'] = toolRaw === 'highlighter' ? 'highlighter' : 'fountain';
        let color = normalizeColor(stEl.getAttribute('color') || '#000000', '#f8fafc');
        if (color.toLowerCase() === 'black' || color === '#000000' || color === '#000000ff') {
          color = '#f8fafc';
        }
        const width = parseFloat(stEl.getAttribute('width') || '1.4') || 1.4;
        const nums = (stEl.textContent || '').trim().split(/\s+/).map(Number);
        const pts: StrokePoint[] = [];
        for (let i = 0; i + 1 < nums.length; i += 2) {
          if (Number.isFinite(nums[i]) && Number.isFinite(nums[i + 1])) {
            pts.push({ x: origin.x + nums[i], y: origin.y + yOffset + nums[i + 1], p: 0.7 });
          }
        }
        if (pts.length > 0) {
          strokes.push({
            id: uid('xopp-st'),
            layerId,
            tool,
            color,
            size: Math.max(1.5, Math.min(24, width * 1.4)),
            opacity: tool === 'highlighter' ? 0.45 : 1,
            points: simplifyPolyline(pts, 0.7),
          });
        }
      }

      const textEls = Array.from(pg.querySelectorAll('text'));
      for (const tEl of textEls) {
        const txt = (tEl.textContent || '').trim();
        if (!txt) continue;
        const tx = parseFloat(tEl.getAttribute('x') || '40') || 40;
        const ty = parseFloat(tEl.getAttribute('y') || '40') || 40;
        const fs = parseFloat(tEl.getAttribute('size') || '16') || 16;
        let color = normalizeColor(tEl.getAttribute('color'), '#f8fafc');
        if (color.toLowerCase() === 'black' || color === '#000000') color = '#f8fafc';
        objects.push({
          id: uid('xopp-txt'),
          layerId,
          type: 'text',
          x: origin.x + tx,
          y: origin.y + yOffset + ty,
          width: 280,
          height: 60,
          text: txt,
          color,
          fontSize: Math.max(12, Math.round(fs)),
        });
      }

      yOffset += pgH + 36;
    }
  }

  return {
    sourceKind: 'xournalpp',
    sourceLabel: 'Xournal++ Document',
    strokes,
    objects,
    previewImages: [],
    notes: [`Extracted ${strokes.length} Xournal++ stroke(s) and ${objects.length} text element(s).`],
  };
}

export interface ZipEntryData {
  name: string;
  data: Uint8Array;
}

/**
 * Lightweight zero-dependency ZIP central-directory reader supporting Store (0) & Deflate (8).
 */
export async function readZipEntries(buf: ArrayBuffer): Promise<ZipEntryData[]> {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  // Find End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return [];

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder();
  const entries: ZipEntryData[] = [];

  for (let e = 0; e < totalEntries && cdOffset + 46 <= bytes.length; e++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compMethod = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      continue;
    }
    const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const compSlice = bytes.subarray(dataStart, dataStart + compSize);

    let rawData: Uint8Array | null = null;
    if (compMethod === 0) {
      rawData = compSlice;
    } else if (compMethod === 8 && typeof DecompressionStream !== 'undefined') {
      try {
        const ds = new DecompressionStream('deflate-raw');
        const copy = new Uint8Array(compSlice.length);
        copy.set(compSlice);
        const decompBuf = await new Response(new Blob([copy]).stream().pipeThrough(ds)).arrayBuffer();
        rawData = new Uint8Array(decompBuf);
      } catch {
        rawData = null;
      }
    }

    if (rawData && !name.endsWith('/')) {
      entries.push({ name, data: rawData });
    }
  }
  return entries;
}

function uint8ToDataUrl(data: Uint8Array, mime: string): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < data.length; i += chunk) {
    bin += String.fromCharCode(...data.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

async function measureDataUrlSize(dataUrl: string): Promise<{ width: number; height: number }> {
  if (typeof Image === 'undefined') return { width: 520, height: 380 };
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 520, height: img.naturalHeight || 380 });
    img.onerror = () => resolve({ width: 520, height: 380 });
    img.src = dataUrl;
  });
}

/**
 * Parses a Concepts (`.concept` / `.concepts`) or generic board archive package.
 * Extracts embedded SVG/JSON strokes when present AND embedded high-res preview images
 * (which can be placed directly, background-stripped, or vectorized to editable strokes).
 */
export async function parseConceptsOrBundleArchive(
  buf: ArrayBuffer,
  filename: string,
  origin: { x: number; y: number },
  layerId: string
): Promise<ParsedSketchResult> {
  const isFreeform = filename.toLowerCase().endsWith('.freeform');
  const entries = await readZipEntries(buf);
  const strokes: Stroke[] = [];
  const objects: CanvasObject[] = [];
  const previewImages: { name: string; dataUrl: string; width: number; height: number }[] = [];
  const notes: string[] = [];
  const decoder = new TextDecoder();

  for (const entry of entries) {
    const lower = entry.name.toLowerCase();
    if (lower.endsWith('.svg')) {
      const svgRes = parseSvgSketch(decoder.decode(entry.data), origin, layerId, entry.name);
      strokes.push(...svgRes.strokes);
      objects.push(...svgRes.objects);
      notes.push(`Extracted SVG vector layer "${entry.name}" (${svgRes.strokes.length} strokes).`);
    } else if (lower.endsWith('.json')) {
      try {
        const text = decoder.decode(entry.data);
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed?.elements)) {
          const exc = parseExcalidrawSketch(text, origin, layerId);
          strokes.push(...exc.strokes);
          objects.push(...exc.objects);
        } else if (Array.isArray(parsed?.strokes)) {
          strokes.push(...parsed.strokes);
        }
      } catch {
        // Ignore non-vector JSON metadata
      }
    } else if (/\.(png|jpe?g|webp)$/i.test(lower)) {
      const mime = lower.endsWith('.png') ? 'image/png' : lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
      const dataUrl = uint8ToDataUrl(entry.data, mime);
      const dims = await measureDataUrlSize(dataUrl);
      previewImages.push({ name: entry.name, dataUrl, width: dims.width, height: dims.height });
    }
  }

  // Sort embedded previews so largest resolution Preview/Thumb comes first
  previewImages.sort((a, b) => b.width * b.height - a.width * a.height);

  if (previewImages.length > 0 && strokes.length === 0) {
    notes.push(
      `Found ${previewImages.length} embedded preview image(s) inside ${filename}. You can place it directly, strip paper background, or vectorize it into editable ink strokes.`
    );
  }
  if (entries.length === 0) {
    notes.push(
      isFreeform
        ? 'Apple Freeform package could not be unpacked directly (macOS bundle folder / binary CoreData). Tip: In Freeform click File → Export as PDF (or Share → Export PNG), then drop that PDF or PNG here!'
        : `Archive did not expose ZIP entries. Export as SVG, PDF, or PNG from Concepts for lossless vector or high-res import.`
    );
  }

  return {
    sourceKind: isFreeform ? 'freeform' : 'concepts',
    sourceLabel: isFreeform ? 'Apple Freeform' : 'Concepts Drawing',
    strokes,
    objects,
    previewImages,
    notes,
  };
}

/**
 * Strips light paper (or dark background) from an exported sketch image/PDF page
 * and optionally re-tints dark ink to match dark AxiomBoard canvases.
 */
export async function stripSketchBackground(
  dataUrl: string,
  opts: { mode: 'remove-light' | 'remove-dark'; sensitivity?: number; tintColor?: string | null }
): Promise<string> {
  if (typeof document === 'undefined') return dataUrl;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load sketch image'));
    el.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.drawImage(img, 0, 0);
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  const sens = opts.sensitivity ?? 38;

  let tintRgb: [number, number, number] | null = null;
  if (opts.tintColor && /^#[0-9a-f]{6}$/i.test(opts.tintColor)) {
    tintRgb = [
      parseInt(opts.tintColor.slice(1, 3), 16),
      parseInt(opts.tintColor.slice(3, 5), 16),
      parseInt(opts.tintColor.slice(5, 7), 16),
    ];
  }

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const a = d[i + 3];
    if (a === 0) continue;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const chroma = maxC - minC;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    if (opts.mode === 'remove-light') {
      const bgThreshold = 255 - sens;
      if (lum > bgThreshold && chroma < 28) {
        const fade = Math.max(0, Math.min(1, (255 - lum) / Math.max(8, sens * 0.5)));
        d[i + 3] = Math.round(a * fade * 0.15);
      } else if (tintRgb && lum < 120 && chroma < 32) {
        // Re-tint dark ink on white Freeform/Concepts paper so it's readable on dark grids
        d[i] = tintRgb[0];
        d[i + 1] = tintRgb[1];
        d[i + 2] = tintRgb[2];
      }
    } else {
      const darkThreshold = sens + 12;
      if (lum < darkThreshold && chroma < 28) {
        d[i + 3] = 0;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

export interface VectorizeOptions {
  layerId: string;
  origin: { x: number; y: number };
  targetWidth?: number;
  threshold?: number; // 0..100 contrast sensitivity
  keepOriginalColors?: boolean;
  overrideColor?: string;
  strokeSize?: number;
}

/**
 * Pure pixel-buffer ink skeletonizer + polyline tracer (works in browser canvas OR unit tests).
 * Converts raster sketches (PNG/JPG/Freeform/Concepts PDF) into native editable Stroke[].
 */
export function traceBinaryMaskToStrokes(
  mask: Uint8Array,
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  opts: VectorizeOptions & { scaleX?: number; scaleY?: number }
): Stroke[] {
  // Fast 2-pass Zhang-Suen thinning on binary mask
  const curr = new Uint8Array(mask);
  const toClear: number[] = [];

  for (let iter = 0; iter < 18; iter++) {
    let changed = false;
    for (let step = 0; step < 2; step++) {
      toClear.length = 0;
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const idx = row + x;
          if (!curr[idx]) continue;

          const p2 = curr[idx - w];
          const p3 = curr[idx - w + 1];
          const p4 = curr[idx + 1];
          const p5 = curr[idx + w + 1];
          const p6 = curr[idx + w];
          const p7 = curr[idx + w - 1];
          const p8 = curr[idx - 1];
          const p9 = curr[idx - w - 1];

          const neighbors = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (neighbors < 2 || neighbors > 6) continue;

          let transitions = 0;
          if (p2 === 0 && p3 === 1) transitions++;
          if (p3 === 0 && p4 === 1) transitions++;
          if (p4 === 0 && p5 === 1) transitions++;
          if (p5 === 0 && p6 === 1) transitions++;
          if (p6 === 0 && p7 === 1) transitions++;
          if (p7 === 0 && p8 === 1) transitions++;
          if (p8 === 0 && p9 === 1) transitions++;
          if (p9 === 0 && p2 === 1) transitions++;
          if (transitions !== 1) continue;

          if (step === 0) {
            if (p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0) toClear.push(idx);
          } else {
            if (p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0) toClear.push(idx);
          }
        }
      }
      if (toClear.length > 0) {
        changed = true;
        for (const c of toClear) curr[c] = 0;
      }
    }
    if (!changed) break;
  }

  // Trace connected skeleton chains into polylines
  const visited = new Uint8Array(w * h);
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];

  const degreeAt = (x: number, y: number) => {
    let deg = 0;
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && curr[ny * w + nx]) deg++;
    }
    return deg;
  };

  const sx = opts.scaleX ?? 1;
  const sy = opts.scaleY ?? 1;
  const strokes: Stroke[] = [];

  const traceFrom = (startX: number, startY: number) => {
    const rawPts: StrokePoint[] = [];
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;

    let x = startX;
    let y = startY;
    let prevDx = 0;
    let prevDy = 0;

    while (true) {
      const idx = y * w + x;
      visited[idx] = 1;
      rawPts.push({ x: opts.origin.x + x * sx, y: opts.origin.y + y * sy, p: 0.7 });
      const off = idx * 4;
      rSum += rgba[off];
      gSum += rgba[off + 1];
      bSum += rgba[off + 2];
      count++;

      // Pick best unvisited neighbor continuing current direction
      let bestX = -1;
      let bestY = -1;
      let bestScore = -99;
      for (const [dx, dy] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nIdx = ny * w + nx;
        if (!curr[nIdx] || visited[nIdx]) continue;
        const dot = prevDx * dx + prevDy * dy;
        const orthoBonus = dx === 0 || dy === 0 ? 0.2 : 0;
        const score = dot + orthoBonus;
        if (score > bestScore) {
          bestScore = score;
          bestX = nx;
          bestY = ny;
        }
      }
      if (bestX < 0) break;
      prevDx = bestX - x;
      prevDy = bestY - y;
      x = bestX;
      y = bestY;
      if (rawPts.length > 1500) break;
    }

    if (rawPts.length < 3) return;
    const simplified = simplifyPolyline(rawPts, 1.35);
    let color = opts.overrideColor || '#38bdf8';
    if (opts.keepOriginalColors && count > 0) {
      let r = Math.round(rSum / count);
      let g = Math.round(gSum / count);
      let b = Math.round(bSum / count);
      // Invert pure black ink from white paper so it's crisp on dark grid unless bright colored
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (lum < 75 && chroma < 30) {
        r = 241;
        g = 245;
        b = 249;
      }
      color = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    }

    strokes.push({
      id: uid('tr-st'),
      layerId: opts.layerId,
      tool: 'fountain',
      color,
      size: opts.strokeSize ?? 2.8,
      opacity: 1,
      points: simplified,
    });
  };

  // Pass 1: trace from endpoints (degree == 1) for clean stroke order
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (curr[idx] && !visited[idx] && degreeAt(x, y) === 1) {
        traceFrom(x, y);
      }
    }
  }
  // Pass 2: trace closed loops / junctions
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (curr[idx] && !visited[idx]) {
        traceFrom(x, y);
      }
    }
  }

  return strokes.slice(0, 600);
}

/**
 * Vectorizes a raster sketch image (Freeform/Concepts PNG/JPG or PDF page render)
 * into native editable AxiomBoard vector `Stroke[]`.
 */
export async function traceRasterInkToStrokes(
  dataUrl: string,
  opts: VectorizeOptions
): Promise<Stroke[]> {
  if (typeof document === 'undefined') return [];
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load raster sketch'));
    el.src = dataUrl;
  });

  const natW = img.naturalWidth || img.width || 600;
  const natH = img.naturalHeight || img.height || 400;
  const workMax = 460;
  const workScale = Math.min(1, workMax / Math.max(natW, natH));
  const w = Math.max(24, Math.round(natW * workScale));
  const h = Math.max(24, Math.round(natH * workScale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Detect whether image has a light paper or dark background by sampling corners/edges
  let bgLumSum = 0;
  let bgSamples = 0;
  let transparentCount = 0;
  for (let y = 0; y < h; y += Math.max(1, Math.floor(h / 20))) {
    for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 20))) {
      const off = (y * w + x) * 4;
      if (d[off + 3] < 40) {
        transparentCount++;
      } else {
        bgLumSum += 0.2126 * d[off] + 0.7152 * d[off + 1] + 0.0722 * d[off + 2];
        bgSamples++;
      }
    }
  }
  const mostlyTransparent = transparentCount > bgSamples * 2;
  const lightPaper = bgSamples === 0 ? true : bgLumSum / bgSamples > 128;

  const sens = opts.threshold ?? 45;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const off = i * 4;
    const a = d[off + 3];
    if (a < 32) continue;
    if (mostlyTransparent) {
      mask[i] = 1;
      continue;
    }
    const r = d[off];
    const g = d[off + 1];
    const b = d[off + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (lightPaper) {
      if (lum < 235 - sens || chroma > 40) mask[i] = 1;
    } else {
      if (lum > 35 + sens || chroma > 45) mask[i] = 1;
    }
  }

  const targetW = opts.targetWidth ?? Math.min(720, Math.max(360, natW));
  const outScale = targetW / w;
  return traceBinaryMaskToStrokes(mask, d, w, h, {
    ...opts,
    scaleX: outScale,
    scaleY: outScale,
  });
}
