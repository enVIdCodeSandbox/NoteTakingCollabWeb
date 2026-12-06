import type { MathObject } from '../types/canvas';
import { splitTopLevelLatexLines } from './latex';
import { parseLatexToNodes, type LatexSlotNode } from './latexSlots';

const UNICODE_REPLACEMENTS: [RegExp, string][] = [
  [/\\alpha\b/g, 'α'],
  [/\\beta\b/g, 'β'],
  [/\\gamma\b/g, 'γ'],
  [/\\delta\b/g, 'δ'],
  [/\\varepsilon\b|\\epsilon\b/g, 'ε'],
  [/\\zeta\b/g, 'ζ'],
  [/\\eta\b/g, 'η'],
  [/\\vartheta\b|\\theta\b/g, 'θ'],
  [/\\iota\b/g, 'ι'],
  [/\\kappa\b/g, 'κ'],
  [/\\lambda\b/g, 'λ'],
  [/\\mu\b/g, 'μ'],
  [/\\nu\b/g, 'ν'],
  [/\\xi\b/g, 'ξ'],
  [/\\pi\b/g, 'π'],
  [/\\rho\b/g, 'ρ'],
  [/\\sigma\b/g, 'σ'],
  [/\\tau\b/g, 'τ'],
  [/\\upsilon\b/g, 'υ'],
  [/\\varphi\b|\\phi\b/g, 'φ'],
  [/\\chi\b/g, 'χ'],
  [/\\psi\b/g, 'ψ'],
  [/\\omega\b/g, 'ω'],
  [/\\Gamma\b/g, 'Γ'],
  [/\\Delta\b/g, 'Δ'],
  [/\\Theta\b/g, 'Θ'],
  [/\\Lambda\b/g, 'Λ'],
  [/\\Xi\b/g, 'Ξ'],
  [/\\Pi\b/g, 'Π'],
  [/\\Sigma\b/g, 'Σ'],
  [/\\Phi\b/g, 'Φ'],
  [/\\Psi\b/g, 'Ψ'],
  [/\\Omega\b/g, 'Ω'],
  [/\\hbar\b/g, 'ℏ'],
  [/\\nabla\b/g, '∇'],
  [/\\partial\b/g, '∂'],
  [/\\infty\b/g, '∞'],
  [/\\times\b/g, '×'],
  [/\\cdot\b/g, '·'],
  [/\\pm\b/g, '±'],
  [/\\mp\b/g, '∓'],
  [/\\le\b/g, '≤'],
  [/\\ge\b/g, '≥'],
  [/\\neq\b/g, '≠'],
  [/\\approx\b/g, '≈'],
  [/\\propto\b/g, '∝'],
  [/\\equiv\b/g, '≡'],
  [/\\to\b/g, '→'],
  [/\\implies\b/g, '⇒'],
  [/\\iff\b/g, '⇔'],
  [/\\rightleftharpoons\b/g, '⇌'],
  [/\\langle\b/g, '⟨'],
  [/\\rangle\b/g, '⟩'],
  [/\\ell\b/g, 'ℓ'],
  [/\\circ\b/g, '°'],
  [/\\iiint\b/g, '∭'],
  [/\\iint\b/g, '∬'],
  [/\\oint\b/g, '∮'],
  [/\\int\b/g, '∫'],
  [/\\sum\b/g, '∑'],
  [/\\prod\b/g, '∏'],
  [/\\sqrt\b/g, '√'],
  [/\\left([\(\[\{|])/g, '$1'],
  [/\\right([\)\]\}|])/g, '$1'],
  [/\\[,;:!\s]/g, ' '],
  [/\\quad\b/g, '  '],
  [/\\qquad\b/g, '    '],
  [/\\(?:mathrm|mathbf|boldsymbol|text|mathcal|hat)\{([^{}]+)\}/g, '$1'],
  [/\\(sin|cos|tan|csc|sec|cot|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|exp|lim|det|rank|ker|dim)\b/g, '$1'],
];

export function latexToReadableUnicode(raw: string): string {
  let out = raw;
  for (let pass = 0; pass < 2; pass++) {
    for (const [re, rep] of UNICODE_REPLACEMENTS) {
      out = out.replace(re, rep);
    }
  }
  return out
    .replace(/\^\{([^{}]+)\}/g, '^$1')
    .replace(/_\{([^{}]+)\}/g, '_$1')
    .replace(/[{}]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

interface MeasuredBox {
  w: number;
  h: number;
  baseline: number; // distance from top to baseline
  draw: (ctx: CanvasRenderingContext2D, x: number, yTop: number) => void;
}

function measureTextBox(ctx: CanvasRenderingContext2D, text: string, fontSize: number, bold = false): MeasuredBox {
  const clean = latexToReadableUnicode(text);
  const font = `${bold ? 'bold ' : ''}${fontSize}px Cambria, "Times New Roman", Georgia, serif`;
  ctx.font = font;
  const w = Math.max(4, ctx.measureText(clean).width);
  const h = fontSize * 1.25;
  return {
    w,
    h,
    baseline: fontSize * 0.92,
    draw: (c, x, yTop) => {
      c.font = font;
      c.fillText(clean, x, yTop + fontSize * 0.92);
    },
  };
}

function measureInlineRun(ctx: CanvasRenderingContext2D, src: string, fontSize: number): MeasuredBox {
  const nodes = parseLatexToNodes(src);
  return measureNodes(ctx, nodes, fontSize);
}

function measureNodes(ctx: CanvasRenderingContext2D, nodes: LatexSlotNode[], fontSize: number): MeasuredBox {
  if (nodes.length === 0) {
    return { w: 4, h: fontSize * 1.2, baseline: fontSize * 0.9, draw: () => {} };
  }

  const parts: { box: MeasuredBox; dyBaseline: number; xOffset: number }[] = [];
  let cursorX = 0;

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    let box: MeasuredBox;
    let dyBaseline = 0;

    if (n.kind === 'text') {
      box = measureTextBox(ctx, n.value, fontSize);
    } else if (n.kind === 'sup') {
      const inner = measureInlineRun(ctx, n.body, Math.max(10, fontSize * 0.68));
      box = inner;
      dyBaseline = -fontSize * 0.36;
    } else if (n.kind === 'sub') {
      const inner = measureInlineRun(ctx, n.body, Math.max(10, fontSize * 0.68));
      box = inner;
      dyBaseline = fontSize * 0.24;
    } else if (n.kind === 'frac') {
      const subSize = Math.max(10, fontSize * 0.82);
      const numBox = measureInlineRun(ctx, n.num, subSize);
      const denBox = measureInlineRun(ctx, n.den, subSize);
      const w = Math.max(numBox.w, denBox.w) + 10;
      const gap = 5;
      const h = numBox.h + gap + denBox.h;
      const baseline = numBox.h + gap * 0.5 + fontSize * 0.32;
      box = {
        w,
        h,
        baseline,
        draw: (c, x, yTop) => {
          numBox.draw(c, x + (w - numBox.w) * 0.5, yTop);
          const barY = yTop + numBox.h + gap * 0.5;
          c.fillRect(x + 2, barY, w - 4, 1.5);
          denBox.draw(c, x + (w - denBox.w) * 0.5, yTop + numBox.h + gap);
        },
      };
    } else if (n.kind === 'sqrt') {
      const inner = measureInlineRun(ctx, n.body, fontSize);
      const symW = fontSize * 0.72;
      const w = symW + inner.w + 6;
      const h = inner.h + 6;
      box = {
        w,
        h,
        baseline: inner.baseline + 4,
        draw: (c, x, yTop) => {
          c.beginPath();
          c.lineWidth = Math.max(1.2, fontSize * 0.07);
          c.strokeStyle = c.fillStyle as string;
          c.moveTo(x + 2, yTop + h * 0.58);
          c.lineTo(x + symW * 0.42, yTop + h - 3);
          c.lineTo(x + symW * 0.88, yTop + 3);
          c.lineTo(x + w - 2, yTop + 3);
          c.stroke();
          inner.draw(c, x + symW, yTop + 5);
        },
      };
    } else if (n.kind === 'bigop') {
      const glyphMap: Record<string, string> = {
        '\\int': '∫',
        '\\iint': '∬',
        '\\iiint': '∭',
        '\\oint': '∮',
        '\\sum': '∑',
        '\\prod': '∏',
      };
      const glyph = glyphMap[n.op] || '∫';
      const opSize = fontSize * 1.45;
      const limSize = Math.max(9, fontSize * 0.62);
      const opBox = measureTextBox(ctx, glyph, opSize);
      const upBox = n.upper ? measureInlineRun(ctx, n.upper, limSize) : null;
      const loBox = n.lower ? measureInlineRun(ctx, n.lower, limSize) : null;
      const w = Math.max(opBox.w, upBox?.w || 0, loBox?.w || 0) + 6;
      const h = (upBox ? upBox.h * 0.85 : 0) + opBox.h + (loBox ? loBox.h * 0.85 : 0);
      const topH = upBox ? upBox.h * 0.85 : 0;
      box = {
        w,
        h,
        baseline: topH + opBox.baseline,
        draw: (c, x, yTop) => {
          if (upBox) upBox.draw(c, x + (w - upBox.w) * 0.5, yTop);
          opBox.draw(c, x + (w - opBox.w) * 0.5, yTop + topH);
          if (loBox) loBox.draw(c, x + (w - loBox.w) * 0.5, yTop + topH + opBox.h * 0.88);
        },
      };
    } else if (n.kind === 'lim') {
      const limSize = Math.max(9, fontSize * 0.62);
      const wordBox = measureTextBox(ctx, 'lim', fontSize);
      const subBox = n.sub ? measureInlineRun(ctx, n.sub, limSize) : null;
      const w = Math.max(wordBox.w, subBox?.w || 0) + 6;
      const h = wordBox.h + (subBox ? subBox.h * 0.9 : 0);
      box = {
        w,
        h,
        baseline: wordBox.baseline,
        draw: (c, x, yTop) => {
          wordBox.draw(c, x + (w - wordBox.w) * 0.5, yTop);
          if (subBox) subBox.draw(c, x + (w - subBox.w) * 0.5, yTop + wordBox.h * 0.85);
        },
      };
    } else if (n.kind === 'matrix') {
      const cellSize = Math.max(11, fontSize * 0.88);
      const cellGrid = n.rows.map((row) => row.map((c) => measureInlineRun(ctx, c || ' ', cellSize)));
      const cols = Math.max(1, n.rows[0]?.length || 1);
      const colWidths = Array.from({ length: cols }, (_, ci) =>
        Math.max(...cellGrid.map((r) => r[ci]?.w || 12))
      );
      const rowHeights = cellGrid.map((r) => Math.max(...r.map((c) => c.h)));
      const gapX = 14;
      const gapY = 6;
      const gridW = colWidths.reduce((a, b) => a + b, 0) + gapX * Math.max(0, cols - 1);
      const gridH = rowHeights.reduce((a, b) => a + b, 0) + gapY * Math.max(0, cellGrid.length - 1);
      const bracketW = 10;
      const totalW = gridW + bracketW * 2 + 8;
      box = {
        w: totalW,
        h: gridH + 8,
        baseline: (gridH + 8) * 0.5 + fontSize * 0.3,
        draw: (c, x, yTop) => {
          c.strokeStyle = c.fillStyle as string;
          c.lineWidth = 1.6;
          // Draw left & right brackets
          if (n.env !== 'matrix') {
            c.beginPath();
            if (n.env === 'vmatrix') {
              c.moveTo(x + 5, yTop + 2);
              c.lineTo(x + 5, yTop + gridH + 6);
            } else {
              c.moveTo(x + 8, yTop + 2);
              c.lineTo(x + 3, yTop + 2);
              c.lineTo(x + 3, yTop + gridH + 6);
              c.lineTo(x + 8, yTop + gridH + 6);
            }
            c.stroke();

            if (n.env !== 'cases') {
              const rx = x + totalW - 3;
              c.beginPath();
              if (n.env === 'vmatrix') {
                c.moveTo(rx - 2, yTop + 2);
                c.lineTo(rx - 2, yTop + gridH + 6);
              } else {
                c.moveTo(rx - 5, yTop + 2);
                c.lineTo(rx, yTop + 2);
                c.lineTo(rx, yTop + gridH + 6);
                c.lineTo(rx - 5, yTop + gridH + 6);
              }
              c.stroke();
            }
          }

          let ry = yTop + 4;
          for (let ri = 0; ri < cellGrid.length; ri++) {
            let cx = x + bracketW + 4;
            for (let ci = 0; ci < cols; ci++) {
              const cellBox = cellGrid[ri][ci];
              if (cellBox) {
                cellBox.draw(c, cx + (colWidths[ci] - cellBox.w) * 0.5, ry + (rowHeights[ri] - cellBox.h) * 0.5);
              }
              cx += colWidths[ci] + gapX;
            }
            ry += rowHeights[ri] + gapY;
          }
        },
      };
    } else if (n.kind === 'paren') {
      const inner = measureInlineRun(ctx, n.inner, fontSize);
      const l = measureTextBox(ctx, '(', fontSize);
      const r = measureTextBox(ctx, ')', fontSize);
      const w = l.w + inner.w + r.w + 4;
      box = {
        w,
        h: inner.h,
        baseline: inner.baseline,
        draw: (c, x, yTop) => {
          l.draw(c, x, yTop + inner.baseline - l.baseline);
          inner.draw(c, x + l.w + 2, yTop);
          r.draw(c, x + l.w + inner.w + 4, yTop + inner.baseline - r.baseline);
        },
      };
    } else if (n.kind === 'accent') {
      const inner = measureInlineRun(ctx, n.body, fontSize);
      const mark = n.cmd === '\\vec' ? '→' : n.cmd === '\\hat' ? '^' : '¯';
      const mBox = measureTextBox(ctx, mark, Math.max(9, fontSize * 0.65));
      const w = Math.max(inner.w, mBox.w);
      box = {
        w,
        h: inner.h + 5,
        baseline: inner.baseline + 5,
        draw: (c, x, yTop) => {
          mBox.draw(c, x + (w - mBox.w) * 0.5, yTop - 3);
          inner.draw(c, x + (w - inner.w) * 0.5, yTop + 5);
        },
      };
    } else {
      box = measureTextBox(ctx, '', fontSize);
    }

    const gap = i > 0 && n.kind !== 'sup' && n.kind !== 'sub' ? 3 : 0;
    cursorX += gap;
    parts.push({ box, dyBaseline, xOffset: cursorX });
    cursorX += box.w;
  }

  const maxAbove = Math.max(...parts.map((p) => p.box.baseline - p.dyBaseline), fontSize * 0.9);
  const maxBelow = Math.max(...parts.map((p) => p.box.h - p.box.baseline + p.dyBaseline), fontSize * 0.35);

  return {
    w: cursorX,
    h: maxAbove + maxBelow,
    baseline: maxAbove,
    draw: (c, x, yTop) => {
      for (const p of parts) {
        const py = yTop + maxAbove - p.box.baseline + p.dyBaseline;
        p.box.draw(c, x + p.xOffset, py);
      }
    },
  };
}

function measureMultilineMath(ctx: CanvasRenderingContext2D, latex: string, fontSize: number) {
  const rawLines = splitTopLevelLatexLines(latex || '');
  const lines = rawLines.length > 0 ? rawLines : [''];
  const boxes = lines.map((line) => measureNodes(ctx, parseLatexToNodes(line.trim()), fontSize));
  const lineGap = fontSize * 0.42;
  const w = Math.max(...boxes.map((b) => b.w), 12);
  const h = boxes.reduce((acc, b) => acc + b.h, 0) + lineGap * Math.max(0, boxes.length - 1);
  return {
    w,
    h,
    draw: (c: CanvasRenderingContext2D, centerX: number, yTop: number) => {
      let curY = yTop;
      for (const b of boxes) {
        b.draw(c, centerX - b.w * 0.5, curY);
        curY += b.h + lineGap;
      }
    },
  };
}

/**
 * Draws a formatted mathematical formula (fractions, exponents, subscripts, matrices,
 * integrals, radicals, Greek & physics symbols) directly to Canvas 2D without external fonts.
 */
export function drawFormattedMathToCtx(ctx: CanvasRenderingContext2D, obj: MathObject) {
  ctx.save();
  ctx.fillStyle = obj.background || 'rgba(15, 23, 42, 0.78)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 1.2;

  const r = 10;
  ctx.beginPath();
  ctx.roundRect(obj.x, obj.y, obj.width, obj.height, r);
  ctx.fill();
  ctx.stroke();

  const innerPadX = 16;
  const innerPadY = 10;
  const maxW = Math.max(40, obj.width - innerPadX * 2);
  const maxH = Math.max(24, obj.height - innerPadY * 2);

  let fontSize = Math.min(28, Math.max(13, obj.fontSize || 20));
  let measured = measureMultilineMath(ctx, obj.latex, fontSize);
  while ((measured.w > maxW || measured.h > maxH) && fontSize > 10) {
    fontSize = Math.max(10, fontSize - 1.5);
    measured = measureMultilineMath(ctx, obj.latex, fontSize);
  }

  ctx.beginPath();
  ctx.rect(obj.x + 6, obj.y + 4, obj.width - 12, obj.height - 8);
  ctx.clip();

  ctx.fillStyle = obj.color || '#f1f5f9';
  const centerX = obj.x + obj.width * 0.5;
  const startY = obj.y + Math.max(innerPadY, (obj.height - measured.h) * 0.5);
  measured.draw(ctx, centerX, startY);

  ctx.restore();
}
