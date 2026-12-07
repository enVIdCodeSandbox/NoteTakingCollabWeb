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
