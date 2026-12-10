import type { CanvasComment, CanvasObject, NotebookDocument, Stroke } from '../types/canvas';

export type CollabOp =
  | { kind: 'add-stroke'; stroke: Stroke }
  | { kind: 'add-strokes'; strokes: Stroke[] }
  | { kind: 'add-objects'; objects: CanvasObject[] }
  | { kind: 'move-strokes'; ids: string[]; dx: number; dy: number }
  | { kind: 'delete-strokes'; ids: string[] }
  | { kind: 'upsert-object'; object: CanvasObject }
  | { kind: 'delete-objects'; ids: string[] }
  | { kind: 'upsert-comment'; comment: CanvasComment }
  | { kind: 'delete-comment'; id: string }
  | {
      kind: 'update-meta';
      title?: string;
      mode?: NotebookDocument['mode'];
      template?: NotebookDocument['template'];
      pageSizePreset?: NotebookDocument['pageSizePreset'];
      pageWidthIn?: number;
      pageHeightIn?: number;
      pageWidth?: number;
      pageHeight?: number;
      pageCount?: number;
      infinitePages?: boolean;
      seamlessExport?: boolean;
      layers?: NotebookDocument['layers'];
    };

export function applyOpToDoc(doc: NotebookDocument, op: CollabOp): NotebookDocument {
  if (!op || typeof op !== 'object') return doc;
  const curStrokes = doc.strokes || [];
  const curObjects = doc.objects || [];
  const curComments = doc.comments || [];

  if (op.kind === 'add-stroke' && op.stroke) {
    return {
      ...doc,
      strokes: [...curStrokes.filter((s) => s.id !== op.stroke.id), op.stroke],
    };
  }
  if (op.kind === 'add-strokes' && Array.isArray(op.strokes)) {
    const incoming = new Set(op.strokes.map((s) => s.id));
    return {
      ...doc,
      strokes: [...curStrokes.filter((s) => !incoming.has(s.id)), ...op.strokes],
    };
  }
  if (op.kind === 'add-objects' && Array.isArray(op.objects)) {
    const incoming = new Set(op.objects.map((o) => o.id));
    return {
      ...doc,
      objects: [...curObjects.filter((o) => !incoming.has(o.id)), ...op.objects],
    };
  }
  if (op.kind === 'move-strokes' && Array.isArray(op.ids) && Number.isFinite(op.dx) && Number.isFinite(op.dy)) {
    const set = new Set(op.ids);
    return {
      ...doc,
      strokes: curStrokes.map((s) =>
        set.has(s.id)
          ? { ...s, points: (s.points || []).map((p) => ({ ...p, x: p.x + op.dx, y: p.y + op.dy })) }
          : s
      ),
    };
  }
  if (op.kind === 'delete-strokes' && Array.isArray(op.ids)) {
    const set = new Set(op.ids);
    return { ...doc, strokes: curStrokes.filter((s) => !set.has(s.id)) };
  }
  if (op.kind === 'upsert-object' && op.object) {
    const exists = curObjects.some((o) => o.id === op.object.id);
    return {
      ...doc,
      objects: exists
        ? curObjects.map((o) => (o.id === op.object.id ? op.object : o))
        : [...curObjects, op.object],
    };
  }
  if (op.kind === 'delete-objects' && Array.isArray(op.ids)) {
    const set = new Set(op.ids);
    return { ...doc, objects: curObjects.filter((o) => !set.has(o.id)) };
  }
  if (op.kind === 'upsert-comment' && op.comment) {
    const exists = curComments.some((c) => c.id === op.comment.id);
    return {
      ...doc,
      comments: exists
        ? curComments.map((c) => (c.id === op.comment.id ? op.comment : c))
        : [...curComments, op.comment],
    };
  }
  if (op.kind === 'delete-comment' && op.id) {
    return { ...doc, comments: curComments.filter((c) => c.id !== op.id) };
  }
  if (op.kind === 'update-meta') {
    return {
      ...doc,
      title: op.title ?? doc.title,
      mode: op.mode ?? doc.mode,
      template: op.template ?? doc.template,
      pageSizePreset: op.pageSizePreset ?? doc.pageSizePreset,
      pageWidthIn: op.pageWidthIn ?? doc.pageWidthIn,
      pageHeightIn: op.pageHeightIn ?? doc.pageHeightIn,
      pageWidth: op.pageWidth ?? doc.pageWidth,
      pageHeight: op.pageHeight ?? doc.pageHeight,
      pageCount: op.pageCount ?? doc.pageCount,
      infinitePages: op.infinitePages ?? doc.infinitePages,
      seamlessExport: op.seamlessExport ?? doc.seamlessExport,
      layers: op.layers ?? doc.layers,
    };
  }
  return doc;
}

export function applyOpsToDoc(doc: NotebookDocument, ops: CollabOp[]): NotebookDocument {
  let next = doc;
  for (const op of ops) {
    next = applyOpToDoc(next, op);
  }
  return next;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function compactStrokeForWire(stroke: Stroke): Stroke {
  return {
    ...stroke,
    points: (stroke.points || []).map((pt) => ({
      x: r2(pt.x),
      y: r2(pt.y),
      p: r2(pt.p),
    })),
  };
}

export function compactOpForWire(op: CollabOp): CollabOp {
  if (op.kind === 'add-stroke' && op.stroke) {
    return { kind: 'add-stroke', stroke: compactStrokeForWire(op.stroke) };
  }
  if (op.kind === 'add-strokes' && Array.isArray(op.strokes)) {
    return { kind: 'add-strokes', strokes: op.strokes.map(compactStrokeForWire) };
  }
  if (op.kind === 'move-strokes') {
    return { ...op, dx: r2(op.dx), dy: r2(op.dy) };
  }
  return op;
}

/**
 * Computes minimal delta ops to transform `fromDoc` into `toDoc` (for light undo/redo sync).
 */
export function diffDocsToOps(fromDoc: NotebookDocument, toDoc: NotebookDocument): CollabOp[] {
  const ops: CollabOp[] = [];

  const fromStrokes = new Map((fromDoc.strokes || []).map((s) => [s.id, s]));
  const toStrokes = new Map((toDoc.strokes || []).map((s) => [s.id, s]));

  const deletedStrokeIds: string[] = [];
  for (const id of fromStrokes.keys()) {
    if (!toStrokes.has(id)) deletedStrokeIds.push(id);
  }
  if (deletedStrokeIds.length > 0) {
    ops.push({ kind: 'delete-strokes', ids: deletedStrokeIds });
  }

  const upsertedStrokes: Stroke[] = [];
  for (const [id, st] of toStrokes.entries()) {
    if (fromStrokes.get(id) !== st) {
      upsertedStrokes.push(st);
    }
  }
  if (upsertedStrokes.length > 0) {
    ops.push({ kind: 'add-strokes', strokes: upsertedStrokes });
  }

  const fromObjs = new Map((fromDoc.objects || []).map((o) => [o.id, o]));
  const toObjs = new Map((toDoc.objects || []).map((o) => [o.id, o]));

  const deletedObjIds: string[] = [];
  for (const id of fromObjs.keys()) {
    if (!toObjs.has(id)) deletedObjIds.push(id);
  }
  if (deletedObjIds.length > 0) {
    ops.push({ kind: 'delete-objects', ids: deletedObjIds });
  }

  const addedOrUpdatedObjs: CanvasObject[] = [];
  for (const [id, obj] of toObjs.entries()) {
    if (fromObjs.get(id) !== obj) {
      addedOrUpdatedObjs.push(obj);
    }
  }
  if (addedOrUpdatedObjs.length > 0) {
    ops.push({ kind: 'add-objects', objects: addedOrUpdatedObjs });
  }

  const fromComments = new Map((fromDoc.comments || []).map((c) => [c.id, c]));
  const toComments = new Map((toDoc.comments || []).map((c) => [c.id, c]));
  for (const id of fromComments.keys()) {
    if (!toComments.has(id)) ops.push({ kind: 'delete-comment', id });
  }
  for (const [id, c] of toComments.entries()) {
    if (fromComments.get(id) !== c) ops.push({ kind: 'upsert-comment', comment: c });
  }

  if (
    fromDoc.title !== toDoc.title ||
    fromDoc.mode !== toDoc.mode ||
    fromDoc.template !== toDoc.template ||
    fromDoc.pageSizePreset !== toDoc.pageSizePreset ||
    fromDoc.pageWidthIn !== toDoc.pageWidthIn ||
    fromDoc.pageHeightIn !== toDoc.pageHeightIn ||
    fromDoc.pageWidth !== toDoc.pageWidth ||
    fromDoc.pageHeight !== toDoc.pageHeight ||
    fromDoc.pageCount !== toDoc.pageCount ||
    fromDoc.infinitePages !== toDoc.infinitePages ||
    fromDoc.seamlessExport !== toDoc.seamlessExport ||
    fromDoc.layers !== toDoc.layers
  ) {
    ops.push({
      kind: 'update-meta',
      title: toDoc.title,
      mode: toDoc.mode,
      template: toDoc.template,
      pageSizePreset: toDoc.pageSizePreset,
      pageWidthIn: toDoc.pageWidthIn,
      pageHeightIn: toDoc.pageHeightIn,
      pageWidth: toDoc.pageWidth,
      pageHeight: toDoc.pageHeight,
      pageCount: toDoc.pageCount,
      infinitePages: toDoc.infinitePages,
      seamlessExport: toDoc.seamlessExport,
      layers: toDoc.layers,
    });
  }

  return ops;
}
