'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Upload,
  Wand2,
  Layers,
  Image as ImageIcon,
  FileCode2,
  Check,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { CanvasObject, Layer, Stroke } from '../types/canvas';
import { api } from '../lib/api';
import { renderPdfFileToImages, type RenderedPdfPage } from '../lib/pdf';
import { drawStroke, getStrokeBBox } from '../lib/renderer';
import {
  detectSketchSource,
  parseConceptsOrBundleArchive,
  parseExcalidrawSketch,
  parseSvgSketch,
  parseXournalppSketch,
  stripSketchBackground,
  traceRasterInkToStrokes,
  type ParsedSketchResult,
} from '../lib/sketchImporter';

type RasterMode = 'original' | 'transparent' | 'vectorize';

interface SketchImportModalProps {
  notebookId: string;
  activeLayerId: string;
  layers: Layer[];
  activeColor: string;
  worldCenter: { x: number; y: number };
  initialFile?: File | null;
  onImportBatch: (strokes: Stroke[], objects: CanvasObject[]) => void;
  onClose: () => void;
}

export function SketchImportModal({
  notebookId,
  activeLayerId,
  layers,
  activeColor,
  worldCenter,
  initialFile = null,
  onImportBatch,
  onClose,
}: SketchImportModalProps) {
  const [targetLayerId, setTargetLayerId] = useState(activeLayerId || layers[0]?.id || 'layer-ink');
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedSketchResult | null>(null);
  const [pdfPages, setPdfPages] = useState<RenderedPdfPage[]>([]);
  const [rasterSourceUrl, setRasterSourceUrl] = useState('');
  const [rasterDims, setRasterDims] = useState<{ width: number; height: number }>({ width: 520, height: 380 });

  // Options
  const [rasterMode, setRasterMode] = useState<RasterMode>('transparent');
  const [bgRemoveType, setBgRemoveType] = useState<'remove-light' | 'remove-dark'>('remove-light');
  const [autoTintDarkCanvas, setAutoTintDarkCanvas] = useState(true);
  const [sensitivity, setSensitivity] = useState(42);
  const [keepColors, setKeepColors] = useState(true);
  const [vectorScale, setVectorScale] = useState(1);
  const [recolorVector, setRecolorVector] = useState(false);

  // Live previews
  const [processedImageUrl, setProcessedImageUrl] = useState('');
  const [tracedStrokes, setTracedStrokes] = useState<Stroke[]>([]);
  const [pasteMode, setPasteMode] = useState(false);
  const [pastedMarkup, setPastedMarkup] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const vectorPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadFile = useCallback(
    async (file: File) => {
      setLoading(true);
      setErrorMsg('');
      setSelectedFile(file);
      setParsed(null);
      setPdfPages([]);
      setRasterSourceUrl('');
      setProcessedImageUrl('');
      setTracedStrokes([]);

      try {
        const kind = detectSketchSource(file.name, file.type);

        if (kind === 'svg') {
          const text = await file.text();
          const res = parseSvgSketch(text, { x: 0, y: 0 }, targetLayerId, file.name);
          setParsed(res);
          return;
        }

        if (kind === 'excalidraw' || kind === 'axiom-json') {
          const text = await file.text();
          const json = JSON.parse(text);
          if (Array.isArray(json?.elements)) {
            setParsed(parseExcalidrawSketch(text, { x: 0, y: 0 }, targetLayerId));
            return;
          }
          if (Array.isArray(json?.strokes) || Array.isArray(json?.objects)) {
            setParsed({
              sourceKind: 'axiom-json',
              sourceLabel: 'AxiomBoard JSON',
              strokes: Array.isArray(json.strokes) ? json.strokes : [],
              objects: Array.isArray(json.objects) ? json.objects : [],
              previewImages: [],
              notes: [`Loaded ${json.strokes?.length || 0} stroke(s) and ${json.objects?.length || 0} object(s).`],
            });
            return;
          }
          throw new Error('JSON file is not an Excalidraw or AxiomBoard sketch.');
        }

        if (kind === 'xournalpp') {
          const buf = await file.arrayBuffer();
          const res = await parseXournalppSketch(buf, { x: 0, y: 0 }, targetLayerId);
          setParsed(res);
          return;
        }

        if (kind === 'concepts' || kind === 'freeform') {
          const buf = await file.arrayBuffer();
          const res = await parseConceptsOrBundleArchive(buf, file.name, { x: 0, y: 0 }, targetLayerId);
          setParsed(res);
          if (res.strokes.length === 0 && res.previewImages.length > 0) {
            const top = res.previewImages[0];
            setRasterSourceUrl(top.dataUrl);
            setRasterDims({ width: top.width, height: top.height });
            setRasterMode('vectorize');
          }
          return;
        }

        if (kind === 'pdf') {
          const pages = await renderPdfFileToImages(file, 1.8);
          if (pages.length === 0) throw new Error('PDF contains no renderable pages.');
          setPdfPages(pages);
          setRasterSourceUrl(pages[0].dataUrl);
          setRasterDims({ width: pages[0].width, height: pages[0].height });
          setParsed({
            sourceKind: 'pdf',
            sourceLabel: 'Exported Sketch PDF (Freeform / Concepts / Notes)',
            strokes: [],
            objects: [],
            previewImages: pages.map((p) => ({
              name: `${file.name}_p${p.pageNumber}`,
              dataUrl: p.dataUrl,
              width: p.width,
              height: p.height,
            })),
            notes: [`Rendered ${pages.length} PDF page(s). Choose Original, Transparent Overlay, or Vectorize Ink below.`],
          });
          return;
        }

        if (kind === 'image') {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result));
            r.onerror = () => reject(new Error('Failed to read image'));
            r.readAsDataURL(file);
          });
          const dims = await new Promise<{ width: number; height: number }>((resolve) => {
            const img = new Image();
            img.onload = () => resolve({ width: img.naturalWidth || 520, height: img.naturalHeight || 380 });
            img.onerror = () => resolve({ width: 520, height: 380 });
            img.src = dataUrl;
          });
          setRasterSourceUrl(dataUrl);
          setRasterDims(dims);
          setParsed({
            sourceKind: 'image',
            sourceLabel: 'Exported Sketch Image',
            strokes: [],
            objects: [],
            previewImages: [{ name: file.name, dataUrl, width: dims.width, height: dims.height }],
            notes: ['Choose Original Image, Transparent Background Removal, or Vectorize to Editable Ink Strokes.'],
          });
          return;
        }

        throw new Error(
          `Unsupported file "${file.name}". Export from Freeform or Concepts as PDF, PNG, SVG, or .concept/.xopp/.excalidraw.`
        );
      } catch (err: any) {
        setErrorMsg(err?.message || 'Failed to parse sketch file');
      } finally {
        setLoading(false);
      }
    },
    [targetLayerId]
  );

  useEffect(() => {
    if (initialFile) {
      loadFile(initialFile);
    }
  }, [initialFile, loadFile]);

  // Process live raster preview whenever rasterSourceUrl or options change
  useEffect(() => {
    if (!rasterSourceUrl) return;
    let cancelled = false;

    if (rasterMode === 'original') {
      setProcessedImageUrl(rasterSourceUrl);
      setTracedStrokes([]);
      return;
    }

    if (rasterMode === 'transparent') {
      stripSketchBackground(rasterSourceUrl, {
        mode: bgRemoveType,
        sensitivity,
        tintColor: autoTintDarkCanvas && bgRemoveType === 'remove-light' ? '#e2e8f0' : null,
      })
        .then((out) => {
          if (!cancelled) setProcessedImageUrl(out);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }

    if (rasterMode === 'vectorize') {
      traceRasterInkToStrokes(rasterSourceUrl, {
        layerId: targetLayerId,
        origin: { x: 0, y: 0 },
        targetWidth: Math.min(760, Math.max(380, rasterDims.width)),
        threshold: sensitivity,
        keepOriginalColors: keepColors,
        overrideColor: activeColor,
        strokeSize: 2.8,
      })
        .then((traced) => {
          if (!cancelled) setTracedStrokes(traced);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }
  }, [
    rasterSourceUrl,
    rasterMode,
    bgRemoveType,
    autoTintDarkCanvas,
    sensitivity,
    keepColors,
    activeColor,
    targetLayerId,
    rasterDims.width,
  ]);

  // Render vector preview on dark grid canvas
  const previewVectorStrokes =
    parsed && parsed.strokes.length > 0 ? parsed.strokes : rasterMode === 'vectorize' ? tracedStrokes : [];

  useEffect(() => {
    const canvas = vectorPreviewCanvasRef.current;
    if (!canvas || previewVectorStrokes.length === 0) return;
    const w = 520;
    const h = 210;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of previewVectorStrokes) {
      const b = getStrokeBBox(s);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    if (!Number.isFinite(minX)) return;
    const bw = Math.max(10, maxX - minX);
    const bh = Math.max(10, maxY - minY);
    const fitScale = Math.min((w - 32) / bw, (h - 32) / bh);

    ctx.save();
    ctx.translate((w - bw * fitScale) * 0.5 - minX * fitScale, (h - bh * fitScale) * 0.5 - minY * fitScale);
    ctx.scale(fitScale, fitScale);
    for (const s of previewVectorStrokes) {
      const displayStroke =
        recolorVector && parsed && parsed.strokes.length > 0 ? { ...s, color: activeColor } : s;
      drawStroke(ctx, displayStroke, 1, fitScale);
    }
    ctx.restore();
  }, [previewVectorStrokes, recolorVector, parsed, activeColor]);

  const handleLoadPastedMarkup = () => {
    const raw = pastedMarkup.trim();
    if (!raw) return;
    setErrorMsg('');
    try {
      if (raw.startsWith('<')) {
        const res = parseSvgSketch(raw, { x: 0, y: 0 }, targetLayerId, 'Pasted SVG Sketch');
        if (res.strokes.length === 0 && res.objects.length === 0) {
          throw new Error('No vector paths or shapes found in pasted SVG.');
        }
        setParsed(res);
        setRasterSourceUrl('');
        setPasteMode(false);
      } else {
        const json = JSON.parse(raw);
        if (Array.isArray(json?.elements)) {
          setParsed(parseExcalidrawSketch(raw, { x: 0, y: 0 }, targetLayerId));
          setRasterSourceUrl('');
          setPasteMode(false);
        } else {
          throw new Error('Unrecognized pasted format. Paste SVG XML or Excalidraw JSON.');
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to parse pasted sketch');
    }
  };

  const handleCommitImport = async () => {
    if (!parsed) return;
    setImporting(true);
    setErrorMsg('');

    try {
      // Case 1: Native Vector / App Strokes (SVG, Excalidraw, Xournal++, Concepts vectors)
      if (parsed.strokes.length > 0 || parsed.objects.length > 0) {
        let minX = Infinity;
        let minY = Infinity;
        for (const s of parsed.strokes) {
          for (const p of s.points) {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
          }
        }
        for (const o of parsed.objects) {
          if (o.x < minX) minX = o.x;
          if (o.y < minY) minY = o.y;
        }
        if (!Number.isFinite(minX)) {
          minX = 0;
          minY = 0;
        }
        const ox = worldCenter.x - 180;
        const oy = worldCenter.y - 120;

        const outStrokes = parsed.strokes.map((s) => ({
          ...s,
          layerId: targetLayerId,
          color: recolorVector ? activeColor : s.color,
          size: Math.max(1.2, s.size * vectorScale),
          points: s.points.map((p) => ({
            ...p,
            x: ox + (p.x - minX) * vectorScale,
            y: oy + (p.y - minY) * vectorScale,
          })),
        }));

        const outObjects = parsed.objects.map((o) => ({
          ...o,
          layerId: targetLayerId,
          x: ox + (o.x - minX) * vectorScale,
          y: oy + (o.y - minY) * vectorScale,
          width: Math.round(o.width * vectorScale),
          height: Math.round(o.height * vectorScale),
        }));

        onImportBatch(outStrokes, outObjects);
        onClose();
        return;
      }

      // Case 2: Raster / PDF / Concepts preview image
      const sourcePages =
        pdfPages.length > 0
          ? pdfPages.map((pg) => ({
              name: `${selectedFile?.name?.replace(/\.pdf$/i, '') || 'sketch'}_page_${pg.pageNumber}.png`,
              dataUrl: pg.dataUrl,
              width: pg.width,
              height: pg.height,
              isPdfPage: true,
              pageNumber: pg.pageNumber,
            }))
          : rasterSourceUrl
            ? [
                {
                  name:
                    selectedFile?.name?.replace(/\.[^.]+$/, '') +
                      (rasterMode === 'transparent' ? '_ink.png' : '.png') || 'imported_sketch.png',
                  dataUrl: rasterSourceUrl,
                  width: Math.min(720, rasterDims.width),
                  height: Math.round(
                    (Math.min(720, rasterDims.width) / Math.max(1, rasterDims.width)) * rasterDims.height
                  ),
                  isPdfPage: false,
                  pageNumber: undefined,
                },
              ]
            : [];

      if (sourcePages.length === 0) {
        throw new Error('Nothing to import from this file.');
      }

      if (rasterMode === 'vectorize') {
        let yOff = worldCenter.y - 140;
        const allTraced: Stroke[] = [];
        for (const pg of sourcePages) {
          const traced = await traceRasterInkToStrokes(pg.dataUrl, {
            layerId: targetLayerId,
            origin: { x: worldCenter.x - 240, y: yOff },
            targetWidth: Math.min(760, Math.max(380, pg.width)) * vectorScale,
            threshold: sensitivity,
            keepOriginalColors: keepColors,
            overrideColor: activeColor,
            strokeSize: 2.8,
          });
          allTraced.push(...traced);
          yOff += pg.height * vectorScale + 32;
        }
        onImportBatch(allTraced, []);
        onClose();
        return;
      }

      // Original or Transparent Background Overlay (uploaded & stored with original filename)
      const createdObjs: CanvasObject[] = [];
      let yCursor = worldCenter.y - 160;
      for (const pg of sourcePages) {
        const finalDataUrl =
          rasterMode === 'transparent'
            ? await stripSketchBackground(pg.dataUrl, {
                mode: bgRemoveType,
                sensitivity,
                tintColor: autoTintDarkCanvas && bgRemoveType === 'remove-light' ? '#e2e8f0' : null,
              })
            : pg.dataUrl;

        const uploadFilename =
          rasterMode === 'original' && selectedFile && !pg.isPdfPage ? selectedFile.name : pg.name;

        const uploaded = await api.uploadMedia({
          dataUrl: finalDataUrl,
          filename: uploadFilename,
          notebookId,
          category: 'image',
        });

        createdObjs.push({
          id: `skimg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          layerId: targetLayerId,
          type: 'image',
          x: worldCenter.x - Math.round(pg.width * 0.5),
          y: yCursor,
          width: Math.max(160, Math.round(pg.width * vectorScale)),
          height: Math.max(100, Math.round(pg.height * vectorScale)),
          src: uploaded.url,
          originalFilename: uploaded.savedFilename,
          storagePath: uploaded.storagePath,
          alt: uploaded.savedFilename,
          isPdfPage: pg.isPdfPage && rasterMode === 'original',
          pageNumber: pg.pageNumber,
        });
        yCursor += pg.height * vectorScale + 28;
      }

      onImportBatch([], createdObjs);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const hasNativeVector = Boolean(parsed && (parsed.strokes.length > 0 || parsed.objects.length > 0));
  const hasRasterOrPdf = Boolean(rasterSourceUrl);

  return (
    <div className="ab-modal-backdrop" onClick={onClose}>
      <div className="ab-modal ab-modal--lg" onClick={(e) => e.stopPropagation()}>
        <div className="ab-modal__header">
          <div>
            <div className="ab-row">
              <Sparkles size={17} color="#38bdf8" />
              <h2>Import Sketch (Freeform, Concepts, SVG, PDF, Xournal++)</h2>
            </div>
            <p>
              Import native files (<code>.concept</code>, <code>.svg</code>, <code>.xopp</code>,{' '}
              <code>.excalidraw</code>) or exported <strong>PDF / PNG / JPG</strong> sketches as transparent ink or editable vector strokes.
            </p>
          </div>
          <button onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
            <X size={16} />
          </button>
        </div>

        <div className="ab-modal__body">
          <div className="ab-row ab-row--between ab-row--wrap" style={{ gap: 8 }}>
            <div className="ab-chip-list">
              <span className="ab-badge ab-badge--sky">Apple Freeform (PDF / PNG / SVG)</span>
              <span className="ab-badge ab-badge--violet">Concepts (.concept / SVG / PDF)</span>
              <span className="ab-badge ab-badge--emerald">Xournal++ (.xopp) &amp; Excalidraw</span>
            </div>
            <button
              type="button"
              onClick={() => setPasteMode((v) => !v)}
              className="ab-btn ab-btn--secondary ab-btn--sm"
            >
              <FileCode2 size={13} /> {pasteMode ? 'Choose File Instead' : 'Paste SVG / Excalidraw'}
            </button>
          </div>

          {pasteMode ? (
            <div className="ab-card-box">
              <span className="ab-label">Paste SVG XML (`&lt;svg ...&gt;`) or Excalidraw JSON</span>
              <textarea
                rows={5}
                value={pastedMarkup}
                onChange={(e) => setPastedMarkup(e.target.value)}
                placeholder='<svg viewBox="0 0 400 200">...</svg>'
                className="ab-textarea"
              />
              <div className="ab-row ab-row--between">
                <span className="ab-muted">Great for Copy as SVG from Concepts, Figma, or Illustrator.</span>
                <button type="button" onClick={handleLoadPastedMarkup} className="ab-btn ab-btn--primary ab-btn--sm">
                  Parse Vector Sketch
                </button>
              </div>
            </div>
          ) : (
            <div
              className="ab-sketch-dropzone"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files?.[0]) loadFile(e.dataTransfer.files[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".concept,.concepts,.freeform,.svg,.xopp,.xoj,.excalidraw,.json,.pdf,image/*"
                className="ab-hidden"
                onChange={(e) => {
                  if (e.target.files?.[0]) loadFile(e.target.files[0]);
                  e.target.value = '';
                }}
              />
              {loading ? (
                <div className="ab-row">
                  <Loader2 size={18} className="ab-spin" color="#38bdf8" />
                  <span>Parsing sketch file...</span>
                </div>
              ) : (
                <>
                  <Upload size={22} color="#38bdf8" />
                  <strong>
                    {selectedFile ? `Selected: ${selectedFile.name}` : 'Click or drop a sketch file here'}
                  </strong>
                  <span className="ab-muted">
                    Supports Freeform / Concepts PDF, PNG, JPG, SVG, .concept, .xopp, .excalidraw, and Axiom JSON
                  </span>
                </>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="ab-card-box" style={{ borderColor: 'rgba(244, 63, 94, 0.5)', color: '#fda4af', fontSize: 12.5 }}>
              {errorMsg}
            </div>
          )}

          {parsed && (
            <div className="ab-card-box">
              <div className="ab-row ab-row--between ab-row--wrap">
                <div className="ab-row">
                  <span className="ab-badge ab-badge--sky">{parsed.sourceLabel}</span>
                  {hasNativeVector && (
                    <span className="ab-badge ab-badge--emerald">
                      {parsed.strokes.length} vector strokes · {parsed.objects.length} text objects
                    </span>
                  )}
                </div>
                <label className="ab-row" style={{ gap: 6, fontSize: 12 }}>
                  <Layers size={13} color="#94a3b8" />
                  <span>Target Layer</span>
                  <select
                    value={targetLayerId}
                    onChange={(e) => setTargetLayerId(e.target.value)}
                    className="ab-select"
                    style={{ width: 150, padding: '4px 8px', fontSize: 12 }}
                  >
                    {layers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {parsed.notes.map((n, idx) => (
                <div key={idx} className="ab-muted">
                  {n}
                </div>
              ))}

              {hasRasterOrPdf && !hasNativeVector && (
                <>
                  <div className="ab-sketch-modes">
                    <button
                      type="button"
                      onClick={() => setRasterMode('transparent')}
                      className={`ab-chip ${rasterMode === 'transparent' ? 'is-active' : ''}`}
                    >
                      <Sparkles size={13} /> Transparent Ink Overlay
                    </button>
                    <button
                      type="button"
                      onClick={() => setRasterMode('vectorize')}
                      className={`ab-chip ${rasterMode === 'vectorize' ? 'is-active' : ''}`}
                    >
                      <Wand2 size={13} /> Vectorize to Editable Strokes
                    </button>
                    <button
                      type="button"
                      onClick={() => setRasterMode('original')}
                      className={`ab-chip ${rasterMode === 'original' ? 'is-active' : ''}`}
                    >
                      <ImageIcon size={13} /> Place Original File
                    </button>
                  </div>

                  {rasterMode !== 'original' && (
                    <div className="ab-row ab-row--wrap" style={{ gap: 14, fontSize: 12 }}>
                      <label className="ab-row" style={{ gap: 6 }}>
                        <span className="ab-muted">Ink Sensitivity</span>
                        <input
                          type="range"
                          min={10}
                          max={90}
                          value={sensitivity}
                          onChange={(e) => setSensitivity(Number(e.target.value))}
                        />
                        <span className="ab-mono">{sensitivity}</span>
                      </label>

                      {rasterMode === 'transparent' && (
                        <>
                          <select
                            value={bgRemoveType}
                            onChange={(e) => setBgRemoveType(e.target.value as 'remove-light' | 'remove-dark')}
                            className="ab-select"
                            style={{ width: 165, padding: '4px 8px', fontSize: 12 }}
                          >
                            <option value="remove-light">Light Paper (Freeform/PDF)</option>
                            <option value="remove-dark">Dark Background</option>
                          </select>
                          <label className="ab-row" style={{ gap: 5, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={autoTintDarkCanvas}
                              onChange={(e) => setAutoTintDarkCanvas(e.target.checked)}
                            />
                            <span>Brighten dark ink</span>
                          </label>
                        </>
                      )}

                      {rasterMode === 'vectorize' && (
                        <label className="ab-row" style={{ gap: 5, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={keepColors}
                            onChange={(e) => setKeepColors(e.target.checked)}
                          />
                          <span>Preserve ink colors ({tracedStrokes.length} strokes)</span>
                        </label>
                      )}
                    </div>
                  )}

                  {rasterMode === 'vectorize' ? (
                    <div className="ab-sketch-preview">
                      <canvas ref={vectorPreviewCanvasRef} />
                    </div>
                  ) : (
                    <div className="ab-sketch-preview">
                      {processedImageUrl && <img src={processedImageUrl} alt="Sketch import preview" />}
                    </div>
                  )}
                </>
              )}

              {hasNativeVector && (
                <>
                  <div className="ab-row ab-row--wrap" style={{ gap: 14, fontSize: 12 }}>
                    <label className="ab-row" style={{ gap: 6 }}>
                      <span className="ab-muted">Scale</span>
                      <input
                        type="range"
                        min={0.4}
                        max={2}
                        step={0.1}
                        value={vectorScale}
                        onChange={(e) => setVectorScale(Number(e.target.value))}
                      />
                      <span className="ab-mono">{vectorScale.toFixed(1)}×</span>
                    </label>
                    <label className="ab-row" style={{ gap: 5, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={recolorVector}
                        onChange={(e) => setRecolorVector(e.target.checked)}
                      />
                      <span>Use active brush color</span>
                    </label>
                  </div>
                  {parsed.strokes.length > 0 && (
                    <div className="ab-sketch-preview">
                      <canvas ref={vectorPreviewCanvasRef} />
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <div className="ab-modal__footer ab-modal__footer--between">
          <button type="button" onClick={onClose} className="ab-btn ab-btn--ghost">
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || (!hasNativeVector && !hasRasterOrPdf)}
            onClick={handleCommitImport}
            className="ab-btn ab-btn--primary"
          >
            {importing ? (
              <>
                <Loader2 size={14} className="ab-spin" /> Importing…
              </>
            ) : (
              <>
                <Check size={15} />{' '}
                {hasNativeVector
                  ? `Import ${parsed?.strokes.length || 0} Vector Strokes`
                  : rasterMode === 'vectorize'
                    ? `Import ${tracedStrokes.length} Traced Vector Strokes`
                    : 'Import onto Canvas'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
