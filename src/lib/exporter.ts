import { jsPDF } from 'jspdf';
import type { CanvasObject, DesmosObject, GraphObject, NotebookDocument, SimulationObject } from '../types/canvas';
import {
  drawPaperBackground,
  drawStroke,
  getDocumentBounds,
  getPageNumberAtWorldY,
  getPageStride,
  getTemplateColors,
  PAGE_OFFSET_X,
  PAGE_OFFSET_Y,
} from './renderer';
import { drawGraphToCanvas } from './graphRenderer';
import { drawFormattedMathToCtx, latexToReadableUnicode } from './latexCanvas';
import { getDefaultParams, getSimulationById } from '../simulations/registry';
import {
  createBuiltSimState,
  DEFAULT_BUILDER_CONFIG,
  drawBuiltSim,
  stepBuiltSim,
  USER_BUILT_SIM_ID,
} from '../simulations/builder';

export type StaticExportFormat = 'png' | 'jpeg' | 'webp' | 'svg' | 'pdf' | 'markdown' | 'html' | 'json';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r || 11, g || 17, b || 32];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [Number.isFinite(r) ? r : 11, Number.isFinite(g) ? g : 17, Number.isFinite(b) ? b : 32];
  }
  return [11, 17, 32];
}

function fillPdfPageBg(pdf: jsPDF, doc: NotebookDocument, includeBg: boolean, pageWIn: number, pageHIn: number) {
  if (!includeBg) return;
  const { bg } = getTemplateColors(doc.template);
  const [r, g, b] = hexToRgbTuple(bg);
  pdf.setFillColor(r, g, b);
  pdf.rect(0, 0, pageWIn, pageHIn, 'F');
}

/**
 * Renders the entire notebook (background, strokes, images, text, LaTeX equations,
 * and either paused or live-stepped simulation canvases) into a target 2D canvas.
 */
async function compositeDocumentToCanvas(
  doc: NotebookDocument,
  canvas: HTMLCanvasElement,
  scale: number,
  includeBg: boolean,
  simStates: Map<string, any>,
  imageCache: Map<string, HTMLImageElement | null>,
  graphTimeSec = 0,
  ephemeralDesmosSnapshots?: Record<string, string>,
  showPageGuides = true
) {
  const bounds = getDocumentBounds(doc);
  const worldW = Math.max(400, bounds.maxX - bounds.minX);
  const worldH = Math.max(300, bounds.maxY - bounds.minY);

  if (canvas.width !== Math.round(worldW * scale) || canvas.height !== Math.round(worldH * scale)) {
    canvas.width = Math.round(worldW * scale);
    canvas.height = Math.round(worldH * scale);
  }

  const ctx = canvas.getContext('2d')!;
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (includeBg) {
    drawPaperBackground(
      ctx,
      canvas.width,
      canvas.height,
      doc,
      {
        x: -bounds.minX * scale,
        y: -bounds.minY * scale,
        zoom: scale,
      },
      showPageGuides
    );
  }

  ctx.scale(scale, scale);
  ctx.translate(-bounds.minX, -bounds.minY);

  const visibleLayers = doc.layers.filter((l) => l.visible);

  for (const layer of visibleLayers) {
    // 1. Objects on this layer
    const objs = doc.objects.filter((o) => o.layerId === layer.id);
    for (const obj of objs) {
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      if (obj.type === 'image') {
        let img = imageCache.get(obj.src);
        if (img === undefined) {
          img = await loadImage(obj.src);
          imageCache.set(obj.src, img);
        }
        if (img) {
          // Preserve natural image aspect ratio cleanly (never stretch!)
          const natW = img.naturalWidth || obj.width;
          const natH = img.naturalHeight || obj.height;
          const fit = Math.min(obj.width / Math.max(1, natW), obj.height / Math.max(1, natH));
          const drawW = natW * fit;
          const drawH = natH * fit;
          const drawX = obj.x + (obj.width - drawW) * 0.5;
          const drawY = obj.y + (obj.height - drawH) * 0.5;
          if (obj.showFrame !== false) {
            ctx.save();
            ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
            ctx.shadowBlur = 14;
            ctx.shadowOffsetY = 4;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
            ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
            ctx.restore();
            ctx.drawImage(img, drawX, drawY, drawW, drawH);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
            ctx.lineWidth = 1;
            ctx.strokeRect(obj.x, obj.y, obj.width, obj.height);
          } else {
            ctx.drawImage(img, drawX, drawY, drawW, drawH);
          }
        }
      } else if (obj.type === 'video') {
        // Capture current paused frame if a video element exists in DOM, else render card
        const vidEl = document.querySelector(`video[data-obj-id="${obj.id}"]`) as HTMLVideoElement | null;
        if (vidEl && vidEl.readyState >= 2) {
          ctx.drawImage(vidEl, obj.x, obj.y, obj.width, obj.height);
        } else {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
          ctx.strokeStyle = '#38bdf8';
          ctx.strokeRect(obj.x, obj.y, obj.width, obj.height);
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '14px sans-serif';
          ctx.fillText(`Video: ${obj.originalFilename}`, obj.x + 14, obj.y + 30);
        }
      } else if (obj.type === 'file') {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
        ctx.strokeStyle = '#64748b';
        ctx.strokeRect(obj.x, obj.y, obj.width, obj.height);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(`📎 ${obj.originalFilename}`, obj.x + 12, obj.y + 34);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '11px monospace';
        ctx.fillText(obj.mimeType || 'Attachment', obj.x + 12, obj.y + 56);
      } else if (obj.type === 'text') {
        if (obj.background) {
          ctx.fillStyle = obj.background;
          ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
        }
        ctx.fillStyle = obj.color;
        ctx.font = `${obj.fontSize}px sans-serif`;
        const lines = obj.text.split('\n');
        lines.forEach((line, idx) => {
          ctx.fillText(line, obj.x + 10, obj.y + obj.fontSize + 8 + idx * (obj.fontSize * 1.35));
        });
      } else if (obj.type === 'math') {
        drawFormattedMathToCtx(ctx, obj);
      } else if (obj.type === 'simulation') {
        renderSimulationObjectToCtx(ctx, obj, simStates);
      } else if (obj.type === 'graph') {
        renderGraphObjectToCtx(ctx, obj, graphTimeSec);
      } else if (obj.type === 'desmos') {
        await renderDesmosObjectToCtx(
          ctx,
          obj,
          imageCache,
          graphTimeSec,
          ephemeralDesmosSnapshots?.[obj.id]
        );
      }
      ctx.restore();
    }

    // 2. Strokes on this layer
    const strokes = doc.strokes.filter((s) => s.layerId === layer.id);
    for (const s of strokes) {
      drawStroke(ctx, s, layer.opacity);
    }
  }

  ctx.restore();
}

function renderGraphObjectToCtx(ctx: CanvasRenderingContext2D, obj: GraphObject, timeSec: number) {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(obj.x, obj.y, obj.width, obj.height);

  const headerH = 28;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(obj.x, obj.y, obj.width, headerH);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`${obj.title} (${obj.dimension.toUpperCase()})`, obj.x + 10, obj.y + 18);

  const gw = Math.max(60, obj.width);
  const gh = Math.max(60, obj.height - headerH);
  ctx.save();
  ctx.beginPath();
  ctx.rect(obj.x, obj.y + headerH, gw, gh);
  ctx.clip();
  ctx.translate(obj.x, obj.y + headerH);
  drawGraphToCanvas(ctx, gw, gh, obj, timeSec);
  ctx.restore();
}

const DESMOS_PALETTE = ['#c74440', '#2d70b3', '#388c46', '#6042a6', '#fa7e19', '#0f766e'];

function desmosLatexToGraphExpr(
  rawLatex: string,
  dimension: '2d' | '3d' | 'scientific',
  idx: number
): GraphObject['expressions'][number] | null {
  if (dimension === 'scientific') return null;
  let s = rawLatex.trim();
  if (!s) return null;
  // Convert basic Desmos LaTeX into mathInterpreter-compatible JS expression
  s = s
    .replace(/\\left\(/g, '(')
    .replace(/\\right\)/g, ')')
    .replace(/\\left\[/g, '(')
    .replace(/\\right\]/g, ')')
    .replace(/\\left\|/g, 'abs(')
    .replace(/\\right\|/g, ')')
    .replace(/\\cdot/g, '*')
    .replace(/\\times/g, '*')
    .replace(/\\pi/g, 'pi')
    .replace(/\\theta/g, 'theta')
    .replace(/\\sqrt\{([^}]+)\}/g, 'sqrt($1)')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '(($1)/($2))')
    .replace(/\\(sin|cos|tan|sec|csc|cot|asin|acos|atan|sinh|cosh|tanh|ln|log|exp|abs|floor|ceil)\b/g, '$1')
    .replace(/\{([^}]+)\}/g, '($1)')
    .replace(/\s+/g, '');

  let kind: GraphObject['expressions'][number]['kind'] = dimension === '3d' ? 'surface3d' : 'explicit2d';
  if (/^r=/i.test(s)) {
    kind = 'polar';
    s = s.slice(2);
  } else if (/^[yz]=/i.test(s)) {
    s = s.slice(2);
  } else if (/^[a-zA-Z]\(x\)=/.test(s)) {
    s = s.replace(/^[a-zA-Z]\(x\)=/, '');
  } else if (s.includes('=')) {
    return null;
  }

  return {
    expr: s,
    latex: rawLatex,
    color: DESMOS_PALETTE[idx % DESMOS_PALETTE.length],
    label: latexToReadableUnicode(rawLatex),
    kind,
  };
}

async function renderDesmosObjectToCtx(
  ctx: CanvasRenderingContext2D,
  obj: DesmosObject,
  imageCache: Map<string, HTMLImageElement | null>,
  timeSec: number,
  ephemeralSnapshot?: string
) {
  const headerH = 28;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(obj.x, obj.y, obj.width, obj.height);

  // Crisp header bar matching live card UI
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(obj.x, obj.y, obj.width, headerH);
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.arc(obj.x + 14, obj.y + 14, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a7f3d0';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`Desmos ${obj.dimension.toUpperCase()}: ${obj.title}`, obj.x + 24, obj.y + 18, obj.width - 36);

  const bodyY = obj.y + headerH;
  const bodyW = Math.max(60, obj.width);
  const bodyH = Math.max(60, obj.height - headerH);

  // Priority 1: Use manual snap (one-time) or auto-captured live snapshot or Desmos thumbnail
  const snapshotSrc = obj.snapshotDataUrl || ephemeralSnapshot || obj.thumbUrl;
  if (snapshotSrc) {
    let img = imageCache.get(snapshotSrc);
    if (img === undefined) {
      img = await loadImage(snapshotSrc);
      imageCache.set(snapshotSrc, img);
    }
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const fit = Math.min(bodyW / img.naturalWidth, bodyH / img.naturalHeight);
      const drawW = img.naturalWidth * fit;
      const drawH = img.naturalHeight * fit;
      const drawX = obj.x + (bodyW - drawW) * 0.5;
      const drawY = bodyY + (bodyH - drawH) * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.rect(obj.x, bodyY, bodyW, bodyH);
      ctx.clip();
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
      ctx.restore();
      return;
    }
  }

  // Priority 2: Fallback card for Scientific Calculator when no snapshot was captured
  if (obj.dimension === 'scientific') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(obj.x + 1, bodyY, bodyW - 2, bodyH - 1);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('Desmos Scientific Calculator', obj.x + 18, bodyY + 30, bodyW - 36);
    ctx.fillStyle = '#64748b';
    ctx.font = '12px sans-serif';
    ctx.fillText('No graph view — expression evaluator card.', obj.x + 18, bodyY + 50, bodyW - 36);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px sans-serif';
    ctx.fillText('Tip: Export captures live calculator view automatically.', obj.x + 18, bodyY + 70, bodyW - 36);
    return;
  }

  // Priority 2: Vector Desmos-style visual view (expression sidebar + light Cartesian/3D graph)
  const showSidebar = bodyW >= 280;
  const sidebarW = showSidebar ? Math.min(185, Math.round(bodyW * 0.29)) : 0;

  if (showSidebar) {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(obj.x + 1, bodyY, sidebarW - 1, bodyH - 1);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(obj.x + sidebarW, bodyY);
    ctx.lineTo(obj.x + sidebarW, bodyY + bodyH);
    ctx.stroke();

    // Small Desmos sub-toolbar strip
    ctx.fillStyle = '#2f724f';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('desmos', obj.x + 10, bodyY + 18);
    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(obj.x + 1, bodyY + 26);
    ctx.lineTo(obj.x + sidebarW, bodyY + 26);
    ctx.stroke();

    const list = obj.extractedExpressions || [];
    const maxRows = Math.max(1, Math.floor((bodyH - 34) / 34));
    if (list.length > 0) {
      list.slice(0, maxRows).forEach((raw, idx) => {
        const ry = bodyY + 26 + idx * 34;
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(obj.x + 1, ry, 24, 33);
        ctx.fillStyle = '#64748b';
        ctx.font = '10px monospace';
        ctx.fillText(String(idx + 1), obj.x + 8, ry + 15);
        ctx.fillStyle = DESMOS_PALETTE[idx % DESMOS_PALETTE.length];
        ctx.beginPath();
        ctx.arc(obj.x + 13, ry + 25, 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#0f172a';
        ctx.font = '12px Cambria, Georgia, serif';
        ctx.fillText(latexToReadableUnicode(raw), obj.x + 30, ry + 21, sidebarW - 36);

        ctx.strokeStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(obj.x + 1, ry + 34);
        ctx.lineTo(obj.x + sidebarW, ry + 34);
        ctx.stroke();
      });
    } else {
      const ry = bodyY + 26;
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(obj.x + 1, ry, 24, 44);
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.fillText('1', obj.x + 9, ry + 16);
      ctx.fillStyle = '#64748b';
      ctx.font = 'italic 11px sans-serif';
      ctx.fillText(obj.dimension === '3d' ? 'z = f(x, y)' : 'y = f(x)', obj.x + 30, ry + 20, sidebarW - 36);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '9.5px sans-serif';
      ctx.fillText('Click Snap in header to capture live', obj.x + 30, ry + 36, sidebarW - 36);
    }
  }

  const graphX = obj.x + sidebarW;
  const gw = Math.max(40, bodyW - sidebarW);
  const parsedExprs = (obj.extractedExpressions || [])
    .map((raw, idx) => desmosLatexToGraphExpr(raw, obj.dimension, idx))
    .filter((e): e is GraphObject['expressions'][number] => Boolean(e));

  ctx.save();
  ctx.beginPath();
  ctx.rect(graphX, bodyY, gw, bodyH);
  ctx.clip();
  ctx.translate(graphX, bodyY);
  drawGraphToCanvas(
    ctx,
    gw,
    bodyH,
    {
      dimension: obj.dimension,
      expressions: parsedExprs,
      xRange: obj.xRange || [-10, 10],
      yRange: obj.yRange || [-7, 7],
      yaw: 0.72,
      pitch: 0.52,
    },
    timeSec,
    true
  );
  ctx.restore();
}

function renderSimulationObjectToCtx(
  ctx: CanvasRenderingContext2D,
  obj: SimulationObject,
  simStates: Map<string, any>
) {
  const isUserBuilt = obj.simId === USER_BUILT_SIM_ID;
  const builderCfg = obj.builderConfig || DEFAULT_BUILDER_CONFIG;
  const def = isUserBuilt ? undefined : getSimulationById(obj.simId);
  if (!isUserBuilt && !def) return;

  // Card frame
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(obj.x, obj.y, obj.width, obj.height);

  // Header bar
  const headerH = 28;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(obj.x, obj.y, obj.width, headerH);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(obj.title || def?.title || 'Simulation', obj.x + 10, obj.y + 18);

  // Simulation viewport
  const simW = Math.max(60, obj.width);
  const simH = Math.max(60, obj.height - headerH);
  const numericParams: Record<string, number> = {
    ...(isUserBuilt
      ? Object.fromEntries(builderCfg.params.map((p) => [p.key, p.defaultValue]))
      : getDefaultParams(def!)),
  };
  for (const [k, v] of Object.entries(obj.params || {})) {
    if (typeof v === 'number') numericParams[k] = v;
  }

  let st = simStates.get(obj.id);
  if (!st) {
    st = isUserBuilt ? createBuiltSimState(builderCfg) : def!.createState(numericParams, obj.customCode);
    simStates.set(obj.id, st);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(obj.x, obj.y + headerH, simW, simH);
  ctx.clip();
  ctx.translate(obj.x, obj.y + headerH);
  if (isUserBuilt) drawBuiltSim(ctx, simW, simH, st, numericParams, builderCfg);
  else def!.draw(ctx, simW, simH, st, numericParams, obj.customCode);
  ctx.restore();
}

export async function exportStaticDocument(
  doc: NotebookDocument,
  format: StaticExportFormat,
  options: {
    scale?: number;
    includeBg?: boolean;
    seamless?: boolean;
    pageWidthIn?: number;
    pageHeightIn?: number;
    liveSimStates?: Map<string, any>;
    ephemeralDesmosSnapshots?: Record<string, string>;
  } = {}
) {
  const scale = options.scale ?? 2;
  const includeBg = options.includeBg ?? true;
  const seamless = options.seamless ?? doc.seamlessExport ?? false;
  const pageWidthIn = options.pageWidthIn ?? doc.pageWidthIn ?? 8.5;
  const pageHeightIn = options.pageHeightIn ?? doc.pageHeightIn ?? 11;
  const safeTitle = (doc.title || 'axiomboard-note').replace(/[^a-zA-Z0-9_-]+/g, '_');

  if (format === 'json') {
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `${safeTitle}.axiom.json`);
    return;
  }

  if (format === 'markdown') {
    const lines: string[] = [`# ${doc.title}\n`];
    for (const o of doc.objects) {
      if (o.type === 'text') lines.push(o.text + '\n');
      else if (o.type === 'math') lines.push(`$$\n${o.latex}\n$$\n`);
      else if (o.type === 'image') lines.push(`![${o.originalFilename || o.alt || 'Image'}](${o.src})\n`);
      else if (o.type === 'video') lines.push(`[Video: ${o.originalFilename}](${o.src})\n`);
      else if (o.type === 'file') lines.push(`[Attachment: ${o.originalFilename}](${o.src})\n`);
      else if (o.type === 'simulation') {
        const def = getSimulationById(o.simId);
        lines.push(`### Simulation: ${o.title}\n`);
        if (def?.equationLatex) lines.push(`$$\n${def.equationLatex}\n$$\n`);
        lines.push('```json\n' + JSON.stringify(o.params, null, 2) + '\n```\n');
      } else if (o.type === 'graph') {
        lines.push(`### Graph (${o.dimension.toUpperCase()}): ${o.title}\nPrompt: \`${o.prompt}\`\n`);
      } else if (o.type === 'desmos') {
        lines.push(`### Desmos ${o.dimension.toUpperCase()}: [${o.title}](${o.url})\n`);
      }
    }
    downloadBlob(new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' }), `${safeTitle}.md`);
    return;
  }

  if (format === 'html') {
    const bodyParts = doc.objects
      .map((o: CanvasObject) => {
        if (o.type === 'math') return `<div class="math-block">\\[${o.latex}\\]</div>`;
        if (o.type === 'text') return `<p>${o.text.replace(/\n/g, '<br/>')}</p>`;
        if (o.type === 'image') return `<figure><img src="${o.src}" style="max-width:100%"/><figcaption>${o.originalFilename || ''}</figcaption></figure>`;
        if (o.type === 'video') return `<video controls src="${o.src}" style="max-width:100%"></video>`;
        if (o.type === 'simulation') return `<div class="sim"><strong>Simulation: ${o.title}</strong><pre>${JSON.stringify(o.params, null, 2)}</pre></div>`;
        if (o.type === 'graph') return `<div class="sim"><strong>Graph (${o.dimension.toUpperCase()}): ${o.title}</strong><p>${o.prompt}</p></div>`;
        if (o.type === 'desmos') return `<div class="sim"><strong>Desmos ${o.dimension.toUpperCase()}: ${o.title}</strong><iframe src="${o.embedUrl}" width="100%" height="360"></iframe></div>`;
        return `<p>Attachment: <a href="${o.src}">${o.originalFilename}</a></p>`;
      })
      .join('\n');

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${doc.title}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.css">
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.js"></script>
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/contrib/auto-render.min.js" onload="renderMathInElement(document.body);"></script>
<style>body{font-family:system-ui,sans-serif;max-width:960px;margin:2rem auto;padding:0 1rem;background:#0b1120;color:#e2e8f0} .math-block,.sim{background:#1e293b;padding:1rem;border-radius:8px;margin:1rem 0}</style>
</head><body><h1>${doc.title}</h1>${bodyParts}</body></html>`;
    downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `${safeTitle}.html`);
    return;
  }

  if (format === 'svg') {
    const bounds = getDocumentBounds(doc);
    const w = Math.max(400, bounds.maxX - bounds.minX);
    const h = Math.max(300, bounds.maxY - bounds.minY);
    const { bg } = getTemplateColors(doc.template);
    const paths = doc.strokes
      .map((s) => {
        if (s.points.length < 2) return '';
        const d = s.points
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${(pt.x - bounds.minX).toFixed(1)} ${(pt.y - bounds.minY).toFixed(1)}`)
          .join(' ');
        return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.size}" stroke-opacity="${s.opacity}" stroke-linecap="round" stroke-linejoin="round" />`;
      })
      .join('\n');

    const texts = doc.objects
      .map((o) => {
        const x = (o.x - bounds.minX).toFixed(1);
        const y = (o.y - bounds.minY + 24).toFixed(1);
        if (o.type === 'text') {
          return `<text x="${x}" y="${y}" fill="${o.color}" font-size="${o.fontSize}" font-family="sans-serif">${o.text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`;
        }
        if (o.type === 'math') {
          const pretty = latexToReadableUnicode(o.latex);
          return `<text x="${x}" y="${y}" fill="${o.color}" font-size="16" font-family="Cambria, Georgia, serif">${pretty.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`;
        }
        return '';
      })
      .join('\n');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
${includeBg ? `<rect width="100%" height="100%" fill="${bg}" />` : ''}
${paths}
${texts}
</svg>`;
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${safeTitle}.svg`);
    return;
  }

  // Raster formats (PNG, JPEG, WebP, PDF) — uses paused simulation state!
  const exportDoc: NotebookDocument = { ...doc, seamlessExport: seamless };
  const canvas = document.createElement('canvas');
  const simStates = new Map<string, any>(options.liveSimStates || []);
  const imgCache = new Map<string, HTMLImageElement | null>();
  const isInfinitePdf = format === 'pdf' && !seamless && doc.mode !== 'paged';
  await compositeDocumentToCanvas(
    exportDoc,
    canvas,
    scale,
    isInfinitePdf ? false : includeBg,
    simStates,
    imgCache,
    0,
    options.ephemeralDesmosSnapshots,
    format !== 'pdf'
  );

  if (format === 'pdf') {
    if (seamless) {
      // Seamless single continuous PDF without page borders/separators
      const wIn = Math.max(2, pageWidthIn);
      const hIn = (canvas.height / Math.max(1, canvas.width)) * wIn;
      const pdf = new jsPDF({
        orientation: wIn >= hIn ? 'l' : 'p',
        unit: 'in',
        format: [wIn, hIn],
      });
      fillPdfPageBg(pdf, doc, includeBg, wIn, hIn);
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, wIn, hIn);
      pdf.save(`${safeTitle}.pdf`);
      return;
    }

    // Full-bleed edge-to-edge multi-page PDF without white margin borders
    const orient = pageWidthIn >= pageHeightIn ? 'l' : 'p';
    const pdf = new jsPDF({
      orientation: orient,
      unit: 'in',
      format: [pageWidthIn, pageHeightIn],
    });
    const innerW = pageWidthIn;
    const innerH = pageHeightIn;

    if (doc.mode === 'paged') {
      const stride = getPageStride(doc);
      let maxContentY = 0;
      for (const s of doc.strokes) {
        for (const pt of s.points) if (pt.y > maxContentY) maxContentY = pt.y;
      }
      for (const o of doc.objects) {
        if (o.y + o.height > maxContentY) maxContentY = o.y + o.height;
      }
      const usedPages = maxContentY > PAGE_OFFSET_Y ? getPageNumberAtWorldY(doc, maxContentY) : 1;
      const totalPages = Math.max(1, Math.min(doc.pageCount, usedPages));

      for (let p = 0; p < totalPages; p++) {
        if (p > 0) pdf.addPage([pageWidthIn, pageHeightIn], orient);
        fillPdfPageBg(pdf, doc, includeBg, pageWidthIn, pageHeightIn);

        const pageWorldX = PAGE_OFFSET_X;
        const pageWorldY = PAGE_OFFSET_Y + p * stride;
        const bounds = getDocumentBounds(exportDoc);
        const srcX = Math.max(0, Math.round((pageWorldX - bounds.minX) * scale));
        const srcY = Math.max(0, Math.round((pageWorldY - bounds.minY) * scale));
        const srcW = Math.min(canvas.width - srcX, Math.round(doc.pageWidth * scale));
        const srcH = Math.min(canvas.height - srcY, Math.round(doc.pageHeight * scale));

        if (srcW > 0 && srcH > 0) {
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = srcW;
          sliceCanvas.height = srcH;
          sliceCanvas.getContext('2d')!.drawImage(canvas, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH);

          // Fill the entire PDF viewing area edge-to-edge without any white margin
          const fit = Math.min(innerW / srcW, innerH / srcH);
          const drawW = srcW * fit;
          const drawH = srcH * fit;
          const drawX = (innerW - drawW) * 0.5;
          const drawY = (innerH - drawH) * 0.5;
          pdf.addImage(sliceCanvas.toDataURL('image/png'), 'PNG', drawX, drawY, drawW, drawH);
        }
      }

      pdf.save(`${safeTitle}.pdf`);
      return;
    }

    const slicePxH = Math.max(100, Math.round((canvas.width * innerH) / innerW));
    const totalPages = Math.max(1, Math.ceil(canvas.height / slicePxH));
    const bounds = getDocumentBounds(exportDoc);

    for (let p = 0; p < totalPages; p++) {
      if (p > 0) pdf.addPage([pageWidthIn, pageHeightIn], orient);
      fillPdfPageBg(pdf, doc, includeBg, pageWidthIn, pageHeightIn);

      const sy = p * slicePxH;
      const sh = Math.max(0, Math.min(slicePxH, canvas.height - sy));
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = slicePxH;
      const sctx = sliceCanvas.getContext('2d')!;
      if (includeBg) {
        drawPaperBackground(
          sctx,
          sliceCanvas.width,
          sliceCanvas.height,
          doc,
          {
            x: -bounds.minX * scale,
            y: -bounds.minY * scale - sy,
            zoom: scale,
          },
          false
        );
      }
      if (sh > 0) {
        sctx.drawImage(canvas, 0, sy, canvas.width, sh, 0, 0, canvas.width, sh);
      }

      pdf.addImage(sliceCanvas.toDataURL('image/png'), 'PNG', 0, 0, innerW, innerH);
    }

    pdf.save(`${safeTitle}.pdf`);
    return;
  }

  const mime =
    format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, 0.94));
  if (blob) {
    downloadBlob(blob, `${safeTitle}.${format === 'jpeg' ? 'jpg' : format}`);
  }
}

/**
 * Exports a video by running all simulations on the canvas for the user-requested duration!
 */
export async function exportSimulationVideo(
  doc: NotebookDocument,
  options: {
    durationSec: number;
    fps: number;
    scale: number;
    resetToZero: boolean;
    onProgress: (pct: number) => void;
  }
): Promise<void> {
  const { durationSec, fps, scale, resetToZero, onProgress } = options;
  const safeTitle = (doc.title || 'axiomboard-sim').replace(/[^a-zA-Z0-9_-]+/g, '_');

  const canvas = document.createElement('canvas');
  const simStates = new Map<string, any>();
  const imgCache = new Map<string, HTMLImageElement | null>();

  // Initialize states for every simulation on the canvas
  const simObjs = doc.objects.filter((o): o is SimulationObject => o.type === 'simulation');
  for (const sObj of simObjs) {
    if (sObj.simId === USER_BUILT_SIM_ID) {
      simStates.set(sObj.id, createBuiltSimState(sObj.builderConfig || DEFAULT_BUILDER_CONFIG));
      continue;
    }
    const def = getSimulationById(sObj.simId);
    if (!def) continue;
    const numericParams: Record<string, number> = { ...getDefaultParams(def) };
    for (const [k, v] of Object.entries(sObj.params || {})) {
      if (typeof v === 'number') numericParams[k] = v;
    }
    simStates.set(sObj.id, def.createState(numericParams, sObj.customCode));
  }

  // Render first frame to establish canvas dimensions
  await compositeDocumentToCanvas(doc, canvas, scale, true, simStates, imgCache);

  const mimeCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 6_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  recorder.start(250);

  const totalFrames = Math.max(1, Math.round(durationSec * fps));
  const dt = 1 / fps;
  void resetToZero;

  for (let frame = 0; frame < totalFrames; frame++) {
    for (const sObj of simObjs) {
      const st = simStates.get(sObj.id);
      if (!st) continue;
      if (sObj.simId === USER_BUILT_SIM_ID) {
        const cfg = sObj.builderConfig || DEFAULT_BUILDER_CONFIG;
        const numericParams: Record<string, number> = Object.fromEntries(
          cfg.params.map((p) => [p.key, p.defaultValue])
        );
        for (const [k, v] of Object.entries(sObj.params || {})) {
          if (typeof v === 'number') numericParams[k] = v;
        }
        stepBuiltSim(st, dt * (sObj.speed || 1), numericParams, cfg);
        continue;
      }
      const def = getSimulationById(sObj.simId);
      if (!def) continue;
      const numericParams: Record<string, number> = { ...getDefaultParams(def) };
      for (const [k, v] of Object.entries(sObj.params || {})) {
        if (typeof v === 'number') numericParams[k] = v;
      }
      def.step(st, dt * (sObj.speed || 1), numericParams, sObj.customCode);
    }

    await compositeDocumentToCanvas(doc, canvas, scale, true, simStates, imgCache, frame * dt);
    onProgress(Math.min(99, Math.round(((frame + 1) / totalFrames) * 100)));

    // Pace frames near real-time so MediaRecorder timestamps match durationSec
    await new Promise((r) => setTimeout(r, Math.max(4, Math.round(1000 / fps) - 2)));
  }

  recorder.stop();
  await stopped;
  onProgress(100);

  const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
  const blob = new Blob(chunks, { type: mimeType });
  downloadBlob(blob, `${safeTitle}_${durationSec}s.${ext}`);
}
