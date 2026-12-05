import type { Stroke, StrokePoint } from '../types/canvas';
import { getStrokeBBox } from './renderer';

/**
 * Splits any stroke intersecting the circular eraser area into trimmed sub-strokes
 * so only the portion inside the eraser selection circle is removed.
 */
export function eraseStrokesPartial(
  strokes: Stroke[],
  activeLayerId: string,
  eraserCenters: { x: number; y: number }[],
  eraserRadius: number
): { deletedIds: string[]; addedStrokes: Stroke[] } {
  const deletedIds: string[] = [];
  const addedStrokes: Stroke[] = [];
  if (eraserCenters.length === 0 || eraserRadius <= 0) {
    return { deletedIds, addedStrokes };
  }

  let eMinX = Infinity;
  let eMinY = Infinity;
  let eMaxX = -Infinity;
  let eMaxY = -Infinity;
  for (const c of eraserCenters) {
    if (c.x < eMinX) eMinX = c.x;
    if (c.y < eMinY) eMinY = c.y;
    if (c.x > eMaxX) eMaxX = c.x;
    if (c.y > eMaxY) eMaxY = c.y;
  }

  const isInsideEraser = (x: number, y: number, r: number): boolean => {
    const r2 = r * r;
    for (const c of eraserCenters) {
      const dx = x - c.x;
      const dy = y - c.y;
      if (dx * dx + dy * dy <= r2) return true;
    }
    return false;
  };

  for (const s of strokes) {
    if (s.layerId !== activeLayerId || s.points.length === 0) continue;

    const pad = eraserRadius + s.size * 0.6;
    const box = getStrokeBBox(s);
    if (
      eMaxX + pad < box.minX ||
      eMinX - pad > box.maxX ||
      eMaxY + pad < box.minY ||
      eMinY - pad > box.maxY
    ) {
      continue;
    }

    const hitRadius = eraserRadius + (s.tool === 'highlighter' ? s.size * 0.45 : s.size * 0.25);

    // Densify long segments so lines/shapes/fast strokes cut accurately at the circle edge
    const densePts: StrokePoint[] = [];
    for (let i = 0; i < s.points.length; i++) {
      const p0 = s.points[i];
      if (i === 0) {
        densePts.push(p0);
        continue;
      }
      const prev = s.points[i - 1];
      const segLen = Math.hypot(p0.x - prev.x, p0.y - prev.y);
      const steps = segLen > 4 ? Math.min(80, Math.ceil(segLen / 3.5)) : 1;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        densePts.push({
          x: prev.x + (p0.x - prev.x) * t,
          y: prev.y + (p0.y - prev.y) * t,
          p: prev.p + (p0.p - prev.p) * t,
        });
      }
    }

    const runs: StrokePoint[][] = [];
    let currentRun: StrokePoint[] = [];
    let anyRemoved = false;

    for (const pt of densePts) {
      if (isInsideEraser(pt.x, pt.y, hitRadius)) {
        anyRemoved = true;
        if (currentRun.length >= 2) {
          runs.push(currentRun);
        }
        currentRun = [];
      } else {
        currentRun.push(pt);
      }
    }
    if (currentRun.length >= 2) {
      runs.push(currentRun);
    }

    if (!anyRemoved) continue;

    deletedIds.push(s.id);
    const uid = Math.random().toString(36).slice(2, 6);
    // Preserve shape rendering cleanly only if untouched; cut shapes render as crisp polylines
    const cutTool =
      s.tool === 'line' || s.tool === 'arrow' || s.tool === 'rect' || s.tool === 'ellipse' || s.tool === 'axes'
        ? 'pen'
        : s.tool;
    runs.forEach((pts, idx) => {
      addedStrokes.push({
        ...s,
        id: `${s.id}-c${idx}-${uid}`,
        tool: cutTool,
        points: pts,
      });
    });
  }

  return { deletedIds, addedStrokes };
}
