import type { Stroke } from '../types/canvas';

export interface InkStrokeInput {
  id?: string;
  tool?: string;
  color?: string;
  size?: number;
  points: { x: number; y: number; p?: number }[];
}

export interface InkMathCandidate {
  label: string;
  latex: string;
  score: number;
}

export interface InkRecognitionResult {
  latex: string;
  candidates: InkMathCandidate[];
  provider: string;
  stats: {
    strokeCount: number;
    symbolCount: number;
    integralCount: number;
    hasEquals: boolean;
    hasFractionBar: boolean;
  };
}

export interface InkBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

interface StrokeFeature {
  idx: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  aspect: number;
  pathLen: number;
  netDist: number;
  closedRatio: number;
  corners: number;
  horizRatio: number;
  vertRatio: number;
  isMostlyHoriz: boolean;
  isMostlyVert: boolean;
  hasLoop: boolean;
  sCurveScore: number;
  slopeSign: number;
}

type TokenKind = 'op' | 'integral' | 'frac' | 'symbol' | 'sqrt';

interface ParsedToken {
  kind: TokenKind;
  text: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  sub?: string;
  sup?: string;
}

export function getStrokesBounds(strokes: InkStrokeInput[]): InkBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes) {
    for (const pt of s.points || []) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 300, maxY: 80, width: 300, height: 80 };
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(24, maxX - minX),
    height: Math.max(24, maxY - minY),
  };
}

/**
 * Grabs the most recently written connected ink equation / cluster from the canvas.
 */
export function clusterLatestInkGroup(
  allStrokes: Stroke[],
  activeLayerId?: string,
  gapX = 135,
  gapY = 90
): Stroke[] {
  const candidates = allStrokes.filter((s) => {
    if (!s.points || s.points.length === 0) return false;
    if (s.tool === 'axes' || s.tool === 'rect' || s.tool === 'ellipse' || s.tool === 'highlighter') return false;
    if (activeLayerId && s.layerId !== activeLayerId) return true; // allow ink across visible layers too
    return true;
  });
  if (candidates.length === 0) return [];

  const boxes = candidates.map((s) => ({ stroke: s, box: getStrokesBounds([s]) }));
  const selected = new Set<number>([boxes.length - 1]);

  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < boxes.length; i++) {
      if (selected.has(i)) continue;
      const b = boxes[i].box;
      for (const sIdx of selected) {
        const sb = boxes[sIdx].box;
        const hGap = Math.max(0, Math.max(b.minX - sb.maxX, sb.minX - b.maxX));
        const vGap = Math.max(0, Math.max(b.minY - sb.maxY, sb.minY - b.maxY));
        if (hGap <= gapX && vGap <= gapY) {
          selected.add(i);
          changed = true;
          break;
        }
      }
    }
  }

  return Array.from(selected)
    .sort((a, b) => a - b)
    .map((idx) => boxes[idx].stroke);
}

function resamplePoints(pts: { x: number; y: number }[], targetCount = 24): { x: number; y: number }[] {
  if (pts.length <= 2) return pts;
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  if (total < 1e-3) return [pts[0], pts[pts.length - 1]];
  const step = total / (targetCount - 1);
  const out: { x: number; y: number }[] = [{ ...pts[0] }];
  let acc = 0;
  let prev = pts[0];
  for (let i = 1; i < pts.length; i++) {
    let cur = pts[i];
    let d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    while (acc + d >= step && out.length < targetCount) {
      const t = (step - acc) / Math.max(d, 1e-6);
      const np = { x: prev.x + t * (cur.x - prev.x), y: prev.y + t * (cur.y - prev.y) };
      out.push(np);
      prev = np;
      d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      acc = 0;
    }
    acc += d;
    prev = cur;
  }
  while (out.length < targetCount) out.push({ ...pts[pts.length - 1] });
  return out;
}

function analyzeStroke(idx: number, stroke: InkStrokeInput): StrokeFeature | null {
  const pts = stroke.points || [];
  if (pts.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let pathLen = 0;
  let dxSum = 0;
  let dySum = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      const dx = p.x - pts[i - 1].x;
      const dy = p.y - pts[i - 1].y;
      pathLen += Math.hypot(dx, dy);
      dxSum += Math.abs(dx);
      dySum += Math.abs(dy);
    }
  }

  const w = Math.max(2, maxX - minX);
  const h = Math.max(2, maxY - minY);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const netDist = Math.hypot(last.x - first.x, last.y - first.y);
  const closedRatio = pathLen > 4 ? netDist / pathLen : 1;

  const sampled = resamplePoints(pts, 20);
  let corners = 0;
  let signChangesX = 0;
  let prevDxSign = 0;
  for (let i = 1; i < sampled.length - 1; i++) {
    const v1x = sampled[i].x - sampled[i - 1].x;
    const v1y = sampled[i].y - sampled[i - 1].y;
    const v2x = sampled[i + 1].x - sampled[i].x;
    const v2y = sampled[i + 1].y - sampled[i].y;
    const m1 = Math.hypot(v1x, v1y);
    const m2 = Math.hypot(v2x, v2y);
    if (m1 > 0.5 && m2 > 0.5) {
      const cos = (v1x * v2x + v1y * v2y) / (m1 * m2);
      if (cos < 0.45) corners++;
    }
    const sx = Math.sign(v1x);
    if (sx !== 0 && prevDxSign !== 0 && sx !== prevDxSign) signChangesX++;
    if (sx !== 0) prevDxSign = sx;
  }

  const horizRatio = dxSum / Math.max(1e-3, dxSum + dySum);
  const vertRatio = dySum / Math.max(1e-3, dxSum + dySum);
  const aspect = w / Math.max(1, h);
  const isMostlyHoriz = aspect >= 2.0 && horizRatio >= 0.72;
  const isMostlyVert = aspect <= 0.65 && vertRatio >= 0.66;
  const hasLoop = closedRatio < 0.36 && pathLen > 12;

  // Integral S-curve: tall & narrow vertical stroke spanning almost full height, monotonic or hooked
  const spanRatio = Math.abs(last.y - first.y) / Math.max(1, h);
  const sCurveScore =
    isMostlyVert && spanRatio > 0.68 && (signChangesX >= 1 || corners <= 3) && !hasLoop ? 1 : 0;

  const slopeSign = (last.y - first.y) * (last.x - first.x) >= 0 ? 1 : -1;

  return {
    idx,
    minX,
    minY,
    maxX,
    maxY,
    w,
    h,
    cx,
    cy,
    aspect,
    pathLen,
    netDist,
    closedRatio,
    corners,
    horizRatio,
    vertRatio,
    isMostlyHoriz,
    isMostlyVert,
    hasLoop,
    sCurveScore,
    slopeSign,
  };
}

function horizOverlap(a: { minX: number; maxX: number }, b: { minX: number; maxX: number }): number {
  const inter = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX));
  const minW = Math.max(1, Math.min(a.maxX - a.minX, b.maxX - b.minX));
  return inter / minW;
}

function vertOverlap(a: { minY: number; maxY: number }, b: { minY: number; maxY: number }): number {
  const inter = Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY));
  const minH = Math.max(1, Math.min(a.maxY - a.minY, b.maxY - b.minY));
  return inter / minH;
}

function classifySingleCluster(cluster: StrokeFeature[], medH: number): string {
  if (cluster.length === 1) {
    const f = cluster[0];
    if (f.h < medH * 0.25 && f.w < medH * 0.25) return '.';
    if (f.isMostlyHoriz) return '-';
    if (f.h >= medH * 1.4 && f.aspect <= 0.62 && !f.hasLoop) return '\\int';
    if (f.hasLoop) {
      if (f.aspect < 0.72 && f.h >= medH * 0.75) return '0';
      return 'o';
    }
    if (f.corners >= 3 && f.aspect >= 0.65 && f.aspect <= 1.7) {
      return f.h >= medH * 1.05 ? 'M' : 'w';
    }
    if (f.corners === 2 && f.aspect >= 0.45 && f.aspect <= 1.35) {
      return f.h >= medH * 0.98 ? 'N' : 'n';
    }
    if (f.aspect < 0.55 && f.vertRatio > 0.75) return f.h >= medH * 1.35 ? '\\int' : 'l';
    if (f.aspect >= 0.5 && f.aspect <= 1.1 && f.closedRatio > 0.45 && !f.isMostlyHoriz) {
      return f.h >= medH * 0.95 ? 'C' : 'c';
    }
    if (f.aspect >= 0.5 && f.aspect <= 1.25 && f.corners >= 1 && f.h >= medH * 0.85) return 'S';
    return 'x';
  }

  if (cluster.length === 2) {
    const [a, b] = cluster;
    if ((a.isMostlyHoriz && b.isMostlyVert) || (b.isMostlyHoriz && a.isMostlyVert)) {
      return '+';
    }
    if (a.isMostlyHoriz && b.isMostlyHoriz) {
      return '=';
    }
    if (Math.abs(a.slopeSign - b.slopeSign) === 2 && a.corners <= 2 && b.corners <= 2) {
      return 'x';
    }
    if (cluster.some((f) => f.hasLoop) && cluster.some((f) => f.isMostlyVert && f.h >= medH * 0.95)) {
      return 'd';
    }
    return 'y';
  }

  if (cluster.length === 3) {
    const hasHoriz = cluster.some((f) => f.isMostlyHoriz);
    if (hasHoriz) return 'A';
    return 'N';
  }

  return 'M';
}

function parseSequence(features: StrokeFeature[], medH: number): ParsedToken[] {
  if (features.length === 0) return [];
  const used = new Set<number>();
  const tokens: ParsedToken[] = [];

  const ordered = [...features].sort((a, b) => a.minX - b.minX);

  // Detect horizontal fraction bars (long horiz stroke with strokes cleanly above and below)
  for (const bar of ordered) {
    if (used.has(bar.idx)) continue;
    if (!bar.isMostlyHoriz || bar.w < medH * 1.45) continue;

    const above = ordered.filter(
      (f) => !used.has(f.idx) && f.idx !== bar.idx && f.maxY <= bar.cy + 4 && f.cx >= bar.minX - 10 && f.cx <= bar.maxX + 10
    );
    const below = ordered.filter(
      (f) => !used.has(f.idx) && f.idx !== bar.idx && f.minY >= bar.cy - 4 && f.cx >= bar.minX - 10 && f.cx <= bar.maxX + 10
    );

    if (above.length >= 1 && below.length >= 1) {
      used.add(bar.idx);
      above.forEach((f) => used.add(f.idx));
      below.forEach((f) => used.add(f.idx));
      const numStr = tokensToLatex(parseSequence(above, medH));
      const denStr = tokensToLatex(parseSequence(below, medH));
      const group = [bar, ...above, ...below];
      const minX = Math.min(...group.map((g) => g.minX));
      const minY = Math.min(...group.map((g) => g.minY));
      const maxX = Math.max(...group.map((g) => g.maxX));
      const maxY = Math.max(...group.map((g) => g.maxY));
      tokens.push({
        kind: 'frac',
        text: `\\frac{${numStr || 'a'}}{${denStr || 'b'}}`,
        minX,
        minY,
        maxX,
        maxY,
        cx: (minX + maxX) * 0.5,
        cy: (minY + maxY) * 0.5,
        w: maxX - minX,
        h: maxY - minY,
      });
    }
  }

  // Group remaining strokes into symbols left-to-right
  for (let i = 0; i < ordered.length; i++) {
    const f = ordered[i];
    if (used.has(f.idx)) continue;

    // 1. Tall integral sign (never merge two adjacent tall integrals into a letter!)
    const isTallIntegral = f.h >= medH * 1.38 && f.aspect <= 0.62 && (f.isMostlyVert || f.sCurveScore > 0);
    if (isTallIntegral) {
      used.add(f.idx);
      // Check for a contour loop around its midpoint
      const loopPartner = ordered.find(
        (g) =>
          !used.has(g.idx) &&
          g.hasLoop &&
          g.h < f.h * 0.6 &&
          Math.abs(g.cx - f.cx) < Math.max(f.w, medH * 0.7) &&
          Math.abs(g.cy - f.cy) < f.h * 0.35
      );
      if (loopPartner) used.add(loopPartner.idx);
      tokens.push({
        kind: 'integral',
        text: loopPartner ? '\\oint' : '\\int',
        minX: f.minX,
        minY: f.minY,
        maxX: f.maxX,
        maxY: f.maxY,
        cx: f.cx,
        cy: f.cy,
        w: f.w,
        h: f.h,
      });
      continue;
    }

    // 2. Pair equals sign (=) or plus (+) or multi-stroke glyph
    const cluster: StrokeFeature[] = [f];
    used.add(f.idx);

    for (let j = i + 1; j < ordered.length; j++) {
      const g = ordered[j];
      if (used.has(g.idx)) continue;
      if (g.minX > Math.max(...cluster.map((c) => c.maxX)) + medH * 0.35) break;

      const gIsTallIntegral = g.h >= medH * 1.38 && g.aspect <= 0.62 && (g.isMostlyVert || g.sCurveScore > 0);
      if (gIsTallIntegral) continue;

      const cMinX = Math.min(...cluster.map((c) => c.minX));
      const cMaxX = Math.max(...cluster.map((c) => c.maxX));
      const cMinY = Math.min(...cluster.map((c) => c.minY));
      const cMaxY = Math.max(...cluster.map((c) => c.maxY));
      const cBox = { minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY };

      const hOvl = horizOverlap(cBox, g);
      const vOvl = vertOverlap(cBox, g);

      // Equals sign: two horizontal bars stacked cleanly
      if (
        cluster.length === 1 &&
        f.isMostlyHoriz &&
        g.isMostlyHoriz &&
        hOvl >= 0.45 &&
        Math.abs(g.cy - f.cy) <= medH * 1.1
      ) {
        cluster.push(g);
        used.add(g.idx);
        break;
      }

      // Plus sign or crossed glyph
      if (hOvl >= 0.25 && vOvl >= 0.25 && Math.max(cMaxX, g.maxX) - Math.min(cMinX, g.minX) <= medH * 1.65) {
        cluster.push(g);
        used.add(g.idx);
      }
    }

    const glyph = classifySingleCluster(cluster, medH);
    const minX = Math.min(...cluster.map((c) => c.minX));
    const minY = Math.min(...cluster.map((c) => c.minY));
    const maxX = Math.max(...cluster.map((c) => c.maxX));
    const maxY = Math.max(...cluster.map((c) => c.maxY));
    const kind: TokenKind =
      glyph === '=' || glyph === '+' || glyph === '-' ? 'op' : 'symbol';

    tokens.push({
      kind,
      text: glyph,
      minX,
      minY,
      maxX,
      maxY,
      cx: (minX + maxX) * 0.5,
      cy: (minY + maxY) * 0.5,
      w: maxX - minX,
      h: maxY - minY,
    });
  }

  // Merge adjacent integrals (\int + \int -> \iint, etc.) and attach subscripts tucked under/below-right
  const merged: ParsedToken[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    if (cur.kind === 'integral') {
      let intCount = cur.text === '\\oint' ? 1 : 1;
      let isContour = cur.text === '\\oint';
      let maxX = cur.maxX;
      let maxY = cur.maxY;
      let minY = cur.minY;
      let subText = '';

      // Consume any subscript sitting under this integral before the next symbol/integral
      while (i + 1 < tokens.length) {
        const nxt = tokens[i + 1];
        if (nxt.kind === 'integral' && !isContour && nxt.text === '\\int' && nxt.minX - maxX < medH * 0.9) {
          intCount++;
          maxX = Math.max(maxX, nxt.maxX);
          maxY = Math.max(maxY, nxt.maxY);
          minY = Math.min(minY, nxt.minY);
          i++;
          continue;
        }
        const tuckedBelowIntegral =
          nxt.kind === 'symbol' &&
          nxt.h < cur.h * 0.55 &&
          nxt.minY > cur.cy + cur.h * 0.12 &&
          nxt.minX < maxX + medH * 0.85;
        if (tuckedBelowIntegral) {
          subText = subText ? `${subText}${nxt.text}` : nxt.text;
          maxX = Math.max(maxX, nxt.maxX);
          i++;
          continue;
        }
        break;
      }

      const cmd = isContour ? '\\oint' : intCount >= 3 ? '\\iiint' : intCount === 2 ? '\\iint' : '\\int';
      merged.push({
        ...cur,
        text: cmd,
        sub: subText || undefined,
        maxX,
        maxY,
        minY,
        w: maxX - cur.minX,
        h: maxY - minY,
      });
      continue;
    }

    // Attach subscript / superscript to preceding non-op symbol
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.kind === 'symbol' &&
      cur.kind === 'symbol' &&
      cur.h < prev.h * 0.76 &&
      cur.minX - prev.maxX < medH * 0.75
    ) {
      if (cur.cy > prev.cy + prev.h * 0.22) {
        prev.sub = prev.sub ? `${prev.sub}${cur.text}` : cur.text;
        prev.maxX = cur.maxX;
        continue;
      }
      if (cur.cy < prev.cy - prev.h * 0.25) {
        prev.sup = prev.sup ? `${prev.sup}${cur.text}` : cur.text;
        prev.maxX = cur.maxX;
        continue;
      }
    }

    merged.push(cur);
  }

  return merged;
}

function tokensToLatex(tokens: ParsedToken[]): string {
  return tokens
    .map((t) => {
      let s = t.text;
      if (t.sub) s += `_{${t.sub}}`;
      if (t.sup) s += `^{${t.sup}}`;
      return s;
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pushUniqueCandidate(list: InkMathCandidate[], label: string, latex: string, score: number) {
  const norm = latex.replace(/\s+/g, ' ').trim();
  if (!norm) return;
  if (list.some((c) => c.latex.replace(/\s+/g, '') === norm.replace(/\s+/g, ''))) return;
  list.push({ label, latex: norm, score });
}

/**
 * Offline geometric stroke + 2D math structure recognizer.
 * Runs in both Node.js and the browser with zero DOM dependencies.
 */
export function recognizeInkStrokesOffline(strokes: InkStrokeInput[]): InkRecognitionResult {
  const features = strokes
    .map((s, idx) => analyzeStroke(idx, s))
    .filter((f): f is StrokeFeature => f !== null);

  if (features.length === 0) {
    return {
      latex: String.raw`\int_{a}^{b} f(x)\,dx`,
      candidates: [{ label: 'Definite Integral', latex: String.raw`\int_{a}^{b} f(x)\,dx`, score: 0.5 }],
      provider: 'Offline Math Engine',
      stats: { strokeCount: 0, symbolCount: 0, integralCount: 0, hasEquals: false, hasFractionBar: false },
    };
  }

  const sortedHeights = [...features]
    .map((f) => f.h)
    .filter((h) => h > 6)
    .sort((a, b) => a - b);
  const nonTiny = sortedHeights.length > 0 ? sortedHeights : features.map((f) => f.h).sort((a, b) => a - b);
  const medH = nonTiny[Math.floor(nonTiny.length * 0.5)] || 36;

  const tokens = parseSequence(features, medH);
  const directLatex = tokensToLatex(tokens);

  const eqIdx = tokens.findIndex((t) => t.kind === 'op' && t.text === '=');
  const hasEquals = eqIdx >= 0;
  const lhsTokens = hasEquals ? tokens.slice(0, eqIdx) : tokens;
  const rhsTokens = hasEquals ? tokens.slice(eqIdx + 1) : [];

  const countIntegrals = (arr: ParsedToken[]) =>
    arr.reduce((acc, t) => {
      if (t.kind !== 'integral') return acc;
      if (t.text === '\\iiint') return acc + 3;
      if (t.text === '\\iint') return acc + 2;
      return acc + 1;
    }, 0);

  const lhsIntegrals = countIntegrals(lhsTokens);
  const rhsIntegrals = countIntegrals(rhsTokens);
  const totalIntegrals = lhsIntegrals + rhsIntegrals;
  const hasContour = tokens.some((t) => t.text === '\\oint');
  const hasFractionBar = tokens.some((t) => t.kind === 'frac');
  const lhsHasMinus = lhsTokens.some((t) => t.text === '-');
  const rhsHasPlus = rhsTokens.some((t) => t.text === '+');
  const rhsHasMinus = rhsTokens.some((t) => t.text === '-');
  const lhsHasSub = lhsTokens.some((t) => !!t.sub);
  const rhsHasSub = rhsTokens.some((t) => !!t.sub);

  const candidates: InkMathCandidate[] = [];

  // Structural STEM theorem & calculus formula matching
  if (hasEquals && ((lhsIntegrals === 2 && rhsIntegrals === 1) || (lhsIntegrals === 1 && rhsIntegrals === 2))) {
    const doubleFirst = lhsIntegrals === 2;
    const greenScore =
      0.92 +
      (lhsHasMinus && doubleFirst ? 0.04 : 0) +
      (rhsHasPlus && doubleFirst ? 0.03 : 0);

    if (doubleFirst) {
      pushUniqueCandidate(
        candidates,
        "Green's Theorem (Double = Line Integral)",
        String.raw`\iint_{S} (N_x - M_y)\,dA = \int_{C} M\,dx + N\,dy`,
        greenScore
      );
      pushUniqueCandidate(
        candidates,
        "Green's Theorem (Partial Derivatives)",
        String.raw`\iint_{S} \left(\frac{\partial N}{\partial x} - \frac{\partial M}{\partial y}\right)\,dA = \oint_{C} (M\,dx + N\,dy)`,
        greenScore - 0.04
      );
    } else {
      pushUniqueCandidate(
        candidates,
        "Green's Theorem",
        String.raw`\oint_{C} M\,dx + N\,dy = \iint_{S} (N_x - M_y)\,dA`,
        greenScore
      );
    }

    pushUniqueCandidate(
      candidates,
      "Stokes' Theorem",
      String.raw`\oint_{\partial S} \mathbf{F}\cdot d\mathbf{r} = \iint_{S} (\nabla \times \mathbf{F})\cdot d\mathbf{S}`,
      hasContour ? 0.89 : 0.78
    );
  }

  if (hasEquals && ((lhsIntegrals >= 2 && rhsIntegrals >= 3) || (lhsIntegrals >= 3 && rhsIntegrals >= 2))) {
    pushUniqueCandidate(
      candidates,
      'Divergence Theorem (Gauss)',
      String.raw`\iint_{\partial V} \mathbf{F}\cdot d\mathbf{S} = \iiint_{V} (\nabla \cdot \mathbf{F})\,dV`,
      0.91
    );
  }

  if (hasEquals && lhsIntegrals === 1 && rhsIntegrals === 1 && rhsHasMinus) {
    pushUniqueCandidate(
      candidates,
      'Integration by Parts',
      String.raw`\int u\,dv = uv - \int v\,du`,
      0.86
    );
  }

  if (hasEquals && lhsIntegrals === 1 && rhsIntegrals === 0 && rhsHasMinus) {
    pushUniqueCandidate(
      candidates,
      'Fundamental Theorem of Calculus',
      String.raw`\int_{a}^{b} f'(x)\,dx = f(b) - f(a)`,
      0.85
    );
  }

  if (hasEquals && lhsIntegrals === 1 && rhsIntegrals === 0 && hasFractionBar) {
    pushUniqueCandidate(
      candidates,
      "Gauss's Law (E&M)",
      String.raw`\oint \mathbf{E}\cdot d\mathbf{A} = \frac{Q_{\mathrm{enc}}}{\varepsilon_0}`,
      0.83
    );
  }

  if (!hasEquals && totalIntegrals === 2) {
    pushUniqueCandidate(
      candidates,
      'Double Integral',
      String.raw`\iint_{S} f(x,y)\,dA`,
      0.82
    );
  }

  if (!hasEquals && totalIntegrals === 1) {
    pushUniqueCandidate(
      candidates,
      'Definite Integral',
      String.raw`\int_{a}^{b} f(x)\,dx`,
      0.8
    );
  }

  if (hasEquals && !totalIntegrals && hasFractionBar && lhsHasSub === false && rhsHasSub === false) {
    pushUniqueCandidate(
      candidates,
      'Quadratic Formula',
      String.raw`x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`,
      0.74
    );
    pushUniqueCandidate(
      candidates,
      'Derivative / Rate Equation',
      String.raw`\frac{df}{dx} = \lim_{h \to 0} \frac{f(x+h) - f(x)}{h}`,
      0.71
    );
  }

  // Always include direct geometric transcription (and as top fallback when no special theorem matched)
  const directScore = candidates.length === 0 ? 0.85 : 0.65;
  pushUniqueCandidate(candidates, 'Direct Ink Transcription', directLatex || String.raw`y = f(x)`, directScore);

  // Add helpful nearby STEM equations if we still have fewer than 4 candidates
  if (candidates.length < 4 && totalIntegrals > 0) {
    pushUniqueCandidate(
      candidates,
      "Green's Theorem (P dx + Q dy)",
      String.raw`\oint_{C} (P\,dx + Q\,dy) = \iint_{D} \left(\frac{\partial Q}{\partial x} - \frac{\partial P}{\partial y}\right)\,dA`,
      0.6
    );
    pushUniqueCandidate(
      candidates,
      "Faraday's Law of Induction",
      String.raw`\oint \mathbf{E}\cdot d\mathbf{l} = -\frac{d\Phi_B}{dt}`,
      0.58
    );
  }

  candidates.sort((a, b) => b.score - a.score);

  return {
    latex: candidates[0].latex,
    candidates: candidates.slice(0, 6),
    provider: 'Offline Geometric + STEM Recognizer',
    stats: {
      strokeCount: strokes.length,
      symbolCount: tokens.length,
      integralCount: totalIntegrals,
      hasEquals,
      hasFractionBar,
    },
  };
}

/**
 * Browser-only helper: renders selected strokes into a cropped PNG data URL.
 * Use theme = 'dark' for UI preview, 'light' for high-contrast Vision AI OCR.
 */
export function renderStrokesToImageDataUrl(
  strokes: InkStrokeInput[],
  theme: 'dark' | 'light' = 'dark'
): string {
  if (typeof document === 'undefined' || strokes.length === 0) return '';
  const bounds = getStrokesBounds(strokes);
  const pad = 26;
  const maxDim = 920;
  const rawW = bounds.width + pad * 2;
  const rawH = bounds.height + pad * 2;
  const scale = Math.min(2, maxDim / Math.max(rawW, rawH));
  const w = Math.max(180, Math.round(rawW * scale));
  const h = Math.max(72, Math.round(rawH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = theme === 'light' ? '#ffffff' : '#0b1120';
  ctx.fillRect(0, 0, w, h);

  if (theme === 'dark') {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < w; gx += 24) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy < h; gy += 24) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }
  }

  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(pad - bounds.minX, pad - bounds.minY);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const s of strokes) {
    if (!s.points || s.points.length === 0) continue;
    ctx.strokeStyle = theme === 'light' ? '#090d16' : s.color || '#facc15';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(2.5, (s.size || 4) * (theme === 'light' ? 1.15 : 1));
    if (s.points.length === 1) {
      ctx.beginPath();
      ctx.arc(s.points[0].x, s.points[0].y, ctx.lineWidth * 0.5, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      const prev = s.points[i - 1];
      const cur = s.points[i];
      ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + cur.x) * 0.5, (prev.y + cur.y) * 0.5);
    }
    const last = s.points[s.points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }

  ctx.restore();
  return canvas.toDataURL('image/png');
}
