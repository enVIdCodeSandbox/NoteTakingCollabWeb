import type { GraphObject } from '../types/canvas';
import { compileMathFn } from './mathInterpreter';

export type GraphRenderInput = Pick<
  GraphObject,
  'dimension' | 'expressions' | 'xRange' | 'yRange' | 'zRange' | 'notes' | 'yaw' | 'pitch'
>;

export function drawGraphToCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  graph: GraphRenderInput,
  timeSec = 0,
  lightMode = false
) {
  ctx.fillStyle = lightMode ? '#ffffff' : '#090d16';
  ctx.fillRect(0, 0, w, h);

  if (graph.dimension === '3d') {
    draw3DSurface(ctx, w, h, graph, timeSec, lightMode);
  } else {
    draw2DGraph(ctx, w, h, graph, timeSec, lightMode);
  }
}

function draw2DGraph(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  graph: GraphRenderInput,
  timeSec: number,
  lightMode: boolean
) {
  const [xMin, xMax] = graph.xRange;
  const [yMin, yMax] = graph.yRange;
  const xSpan = Math.max(1e-4, xMax - xMin);
  const ySpan = Math.max(1e-4, yMax - yMin);

  const toSx = (x: number) => ((x - xMin) / xSpan) * w;
  const toSy = (y: number) => h - ((y - yMin) / ySpan) * h;

  // Grid
  const xStep = niceStep(xSpan / 8);
  const yStep = niceStep(ySpan / 6);

  ctx.strokeStyle = lightMode ? '#e2e8f0' : 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = Math.ceil(xMin / xStep) * xStep; gx <= xMax; gx += xStep) {
    const sx = toSx(gx);
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, h);
  }
  for (let gy = Math.ceil(yMin / yStep) * yStep; gy <= yMax; gy += yStep) {
    const sy = toSy(gy);
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
  }
  ctx.stroke();

  // Axes
  const ox = toSx(0);
  const oy = toSy(0);
  ctx.strokeStyle = lightMode ? '#475569' : 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (oy >= 0 && oy <= h) {
    ctx.moveTo(0, oy);
    ctx.lineTo(w, oy);
  }
  if (ox >= 0 && ox <= w) {
    ctx.moveTo(ox, 0);
    ctx.lineTo(ox, h);
  }
  ctx.stroke();

  // Numeric ticks
  ctx.fillStyle = lightMode ? '#475569' : '#64748b';
  ctx.font = '10px monospace';
  const labelY = Math.max(12, Math.min(h - 6, oy + 12));
  for (let gx = Math.ceil(xMin / xStep) * xStep; gx <= xMax; gx += xStep) {
    if (Math.abs(gx) < xStep * 0.1) continue;
    ctx.fillText(formatTick(gx), toSx(gx) + 2, labelY);
  }
  const labelX = Math.max(4, Math.min(w - 30, ox + 5));
  for (let gy = Math.ceil(yMin / yStep) * yStep; gy <= yMax; gy += yStep) {
    if (Math.abs(gy) < yStep * 0.1) continue;
    ctx.fillText(formatTick(gy), labelX, toSy(gy) - 3);
  }

  // Plot each expression
  for (const item of graph.expressions) {
    ctx.strokeStyle = item.color || '#38bdf8';
    ctx.lineWidth = 2.4;

    if (item.kind === 'polar') {
      const fn = compileMathFn(item.expr, ['theta', 't']);
      if (!fn) continue;
      ctx.beginPath();
      let started = false;
      const samples = 420;
      for (let i = 0; i <= samples; i++) {
        const th = (i / samples) * Math.PI * 2;
        const r = fn(th, timeSec);
        if (!Number.isFinite(r)) {
          started = false;
          continue;
        }
        const px = toSx(r * Math.cos(th));
        const py = toSy(r * Math.sin(th));
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
    } else if (item.kind === 'parametric2d') {
      const [ex, ey] = item.expr.split(';');
      const fx = compileMathFn(ex || '', ['u', 't']);
      const fy = compileMathFn(ey || '', ['u', 't']);
      if (!fx || !fy) continue;
      ctx.beginPath();
      let started = false;
      const samples = 400;
      for (let i = 0; i <= samples; i++) {
        const u = (i / samples) * Math.PI * 2;
        const x = fx(u, timeSec);
        const y = fy(u, timeSec);
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          started = false;
          continue;
        }
        const px = toSx(x);
        const py = toSy(y);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
    } else {
      const fn = compileMathFn(item.expr, ['x', 't']);
      if (!fn) continue;
      ctx.beginPath();
      let started = false;
      let prevY = NaN;
      const samples = Math.max(240, Math.min(500, Math.floor(w * 1.1)));
      for (let i = 0; i <= samples; i++) {
        const x = xMin + (i / samples) * xSpan;
        const y = fn(x, timeSec);
        if (!Number.isFinite(y) || (Number.isFinite(prevY) && Math.abs(y - prevY) > ySpan * 1.5)) {
          started = false;
          prevY = y;
          continue;
        }
        const px = toSx(x);
        const py = toSy(y);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
        prevY = y;
      }
      ctx.stroke();
    }
  }

  if (!lightMode) drawLegendAndNotes(ctx, w, graph);
}

function draw3DSurface(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  graph: GraphRenderInput,
  timeSec: number,
  lightMode: boolean
) {
  const item = graph.expressions[0];
  const fn = item ? compileMathFn(item.expr, ['x', 'y', 't']) : null;

  const [xMin, xMax] = graph.xRange;
  const [yMin, yMax] = graph.yRange;
  const yaw = graph.yaw ?? 0.72;
  const pitch = graph.pitch ?? 0.52;

  const N = 30;
  const grid: { x: number; y: number; z: number }[][] = [];
  let zMin = Infinity;
  let zMax = -Infinity;

  if (fn) {
    for (let iy = 0; iy <= N; iy++) {
      const row: { x: number; y: number; z: number }[] = [];
      const wy = yMin + (iy / N) * (yMax - yMin);
      const ny = (iy / N) * 2 - 1;
      for (let ix = 0; ix <= N; ix++) {
        const wx = xMin + (ix / N) * (xMax - xMin);
        const nx = (ix / N) * 2 - 1;
        const wz = fn(wx, wy, timeSec);
        const cz = Number.isFinite(wz) ? wz : 0;
        if (Number.isFinite(wz)) {
          if (cz < zMin) zMin = cz;
          if (cz > zMax) zMax = cz;
        }
        row.push({ x: nx, y: ny, z: cz });
      }
      grid.push(row);
    }
  }

  const zLo = graph.zRange?.[0] ?? (Number.isFinite(zMin) ? zMin : -1);
  const zHi = graph.zRange?.[1] ?? (Number.isFinite(zMax) ? zMax : 1);
  const zSpan = Math.max(0.25, zHi - zLo);
  const zMid = (zLo + zHi) * 0.5;

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const scale = Math.min(w, h) * 0.34;
  const cx = w * 0.5;
  const cy = h * 0.54;

  const project = (nx: number, ny: number, rawZ: number) => {
    const nz = ((rawZ - zMid) / zSpan) * 1.4;
    const rx = nx * cosY - ny * sinY;
    const ry = nx * sinY + ny * cosY;
    const rz = ry * sinP + nz * cosP;
    const depth = ry * cosP - nz * sinP;
    return {
      sx: cx + rx * scale,
      sy: cy - rz * scale,
      depth,
      nz,
    };
  };

  // Draw 3D reference axes
  const origin = project(0, 0, zMid);
  const axX = project(1.15, 0, zMid);
  const axY = project(0, 1.15, zMid);
  const axZ = project(0, 0, zMid + zSpan * 0.75);

  const drawAxis = (end: { sx: number; sy: number }, lbl: string, col: string) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(origin.sx, origin.sy);
    ctx.lineTo(end.sx, end.sy);
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.font = 'bold 11px monospace';
    ctx.fillText(lbl, end.sx + 4, end.sy);
  };
  drawAxis(axX, 'X', '#fb7185');
  drawAxis(axY, 'Y', '#34d399');
  drawAxis(axZ, 'Z', '#38bdf8');

  // Build & depth-sort surface quads
  if (grid.length > 0) {
    const quads: {
      pts: { sx: number; sy: number }[];
      depth: number;
      tVal: number;
    }[] = [];

    for (let iy = 0; iy < N; iy++) {
      for (let ix = 0; ix < N; ix++) {
        const a = grid[iy][ix];
        const b = grid[iy][ix + 1];
        const c = grid[iy + 1][ix + 1];
        const d = grid[iy + 1][ix];
        const pa = project(a.x, a.y, a.z);
        const pb = project(b.x, b.y, b.z);
        const pc = project(c.x, c.y, c.z);
        const pd = project(d.x, d.y, d.z);
        const avgZ = (a.z + b.z + c.z + d.z) * 0.25;
        const tVal = Math.max(0, Math.min(1, (avgZ - zLo) / zSpan));
        quads.push({
          pts: [pa, pb, pc, pd],
          depth: (pa.depth + pb.depth + pc.depth + pd.depth) * 0.25,
          tVal,
        });
      }
    }

    quads.sort((q1, q2) => q1.depth - q2.depth);

    for (const q of quads) {
      ctx.beginPath();
      ctx.moveTo(q.pts[0].sx, q.pts[0].sy);
      ctx.lineTo(q.pts[1].sx, q.pts[1].sy);
      ctx.lineTo(q.pts[2].sx, q.pts[2].sy);
      ctx.lineTo(q.pts[3].sx, q.pts[3].sy);
      ctx.closePath();

      // Vivid scientific colormap: deep indigo -> cyan -> emerald -> amber
      const r = Math.round(30 + q.tVal * 220);
      const g = Math.round(85 + Math.sin(q.tVal * Math.PI) * 145);
      const b = Math.round(235 - q.tVal * 165);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.78)`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.48)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  } else if (lightMode) {
    // Draw light-mode 3D xy ground grid when no surface expression is present
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.9;
    for (let i = -2; i <= 2; i++) {
      const k = i * 0.5;
      const p1 = project(k, -1, zMid);
      const p2 = project(k, 1, zMid);
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.stroke();
      const q1 = project(-1, k, zMid);
      const q2 = project(1, k, zMid);
      ctx.beginPath();
      ctx.moveTo(q1.sx, q1.sy);
      ctx.lineTo(q2.sx, q2.sy);
      ctx.stroke();
    }
  }

  if (!lightMode) drawLegendAndNotes(ctx, w, graph);
}

function drawLegendAndNotes(ctx: CanvasRenderingContext2D, w: number, graph: GraphRenderInput) {
  let y = 18;
  ctx.font = '11px monospace';
  for (const item of graph.expressions.slice(0, 4)) {
    const lbl = item.label || item.expr;
    ctx.fillStyle = item.color || '#38bdf8';
    ctx.fillText(`● ${lbl.slice(0, 36)}`, 10, y);
    y += 15;
  }
  if (graph.notes) {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(graph.notes, 10, y + 2);
  }
  void w;
}

function niceStep(raw: number): number {
  const pow = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, raw))));
  const frac = raw / pow;
  if (frac < 1.5) return pow;
  if (frac < 3.5) return 2 * pow;
  if (frac < 7.5) return 5 * pow;
  return 10 * pow;
}

function formatTick(v: number): string {
  if (Math.abs(v) >= 100 || (Math.abs(v) > 0 && Math.abs(v) < 0.01)) {
    return v.toPrecision(2);
  }
  return Number(v.toFixed(2)).toString();
}
