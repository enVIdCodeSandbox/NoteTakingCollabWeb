import { db } from './db.ts';
import type { NotebookDocument } from '../src/types/canvas.ts';
import { applyOpsToDoc, type CollabOp } from '../src/lib/docOps.ts';

export interface HotNotebook {
  id: string;
  ownerId: string;
  title: string;
  shareCode: string;
  shareRole: string;
  doc: NotebookDocument;
  rev: number;
  dirty: boolean;
  firstDirtyAt: number;
  lastAccessAt: number;
  createdAt: number;
  updatedAt: number;
}

const TRICKLE_DEBOUNCE_MS = 2500;
const TRICKLE_MAX_WAIT_MS = 8000;
const CLEAN_EVICT_IDLE_MS = 10 * 60 * 1000;
const MAX_CLEAN_CACHE = 64;

const hotDocs = new Map<string, HotNotebook>();
const flushTimers = new Map<string, ReturnType<typeof setTimeout>>();

let hooksRegistered = false;
function ensureShutdownHooks() {
  if (hooksRegistered) return;
  hooksRegistered = true;

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    // Flush any doc that hit its max-wait ceiling even during non-stop writing
    const overdue: HotNotebook[] = [];
    for (const entry of hotDocs.values()) {
      if (entry.dirty && entry.firstDirtyAt > 0 && now - entry.firstDirtyAt >= TRICKLE_MAX_WAIT_MS) {
        overdue.push(entry);
      }
    }
    if (overdue.length > 0) {
      flushEntriesBatch(overdue);
    }

    // Evict clean cold entries if cache exceeds soft cap
    if (hotDocs.size > MAX_CLEAN_CACHE) {
      for (const [id, entry] of hotDocs.entries()) {
        if (!entry.dirty && now - entry.lastAccessAt > CLEAN_EVICT_IDLE_MS) {
          hotDocs.delete(id);
        }
      }
    }
  }, 5000);
  if (typeof sweepTimer.unref === 'function') sweepTimer.unref();

  const onExit = () => {
    flushAllDirtyToDisk();
  };
  process.once('SIGINT', () => {
    onExit();
    process.exit(0);
  });
  process.once('SIGTERM', () => {
    onExit();
    process.exit(0);
  });
  process.once('beforeExit', onExit);
}

ensureShutdownHooks();

function scheduleTrickleFlush(notebookId: string, delayMs = TRICKLE_DEBOUNCE_MS) {
  const existing = flushTimers.get(notebookId);
  if (existing) clearTimeout(existing);

  const entry = hotDocs.get(notebookId);
  const elapsed = entry && entry.firstDirtyAt > 0 ? Date.now() - entry.firstDirtyAt : 0;
  const effectiveDelay = Math.max(50, Math.min(delayMs, Math.max(50, TRICKLE_MAX_WAIT_MS - elapsed)));

  const timer = setTimeout(() => {
    flushTimers.delete(notebookId);
    flushNotebookToDisk(notebookId);
  }, effectiveDelay);
  if (typeof timer.unref === 'function') timer.unref();
  flushTimers.set(notebookId, timer);
}

function flushEntriesBatch(entries: HotNotebook[]) {
  if (entries.length === 0) return;
  const stmt = db.prepare('UPDATE notebooks SET title = ?, content_json = ?, updated_at = ? WHERE id = ?');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const entry of entries) {
      if (!entry.dirty) continue;
      stmt.run(entry.title || 'Untitled', JSON.stringify(entry.doc), entry.updatedAt, entry.id);
      entry.dirty = false;
      entry.firstDirtyAt = 0;
      const t = flushTimers.get(entry.id);
      if (t) {
        clearTimeout(t);
        flushTimers.delete(entry.id);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    console.error('[docStore] batched trickle flush error:', err);
  }
}

export function getHotIfLoaded(notebookId: string): HotNotebook | undefined {
  const entry = hotDocs.get(notebookId);
  if (entry) entry.lastAccessAt = Date.now();
  return entry;
}

export function getHotNotebook(notebookId: string): HotNotebook | null {
  const cached = hotDocs.get(notebookId);
  if (cached) {
    cached.lastAccessAt = Date.now();
    return cached;
  }
  const row = db
    .prepare(
      'SELECT id, owner_id, title, share_code, share_role, content_json, created_at, updated_at FROM notebooks WHERE id = ?'
    )
    .get(notebookId) as
    | {
        id: string;
        owner_id: string;
        title: string;
        share_code: string;
        share_role: string;
        content_json: string;
        created_at: number;
        updated_at: number;
      }
    | undefined;
  if (!row) return null;

  const doc = JSON.parse(row.content_json) as NotebookDocument;
  const entry: HotNotebook = {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    shareCode: row.share_code,
    shareRole: row.share_role,
    doc,
    rev: 1,
    dirty: false,
    firstDirtyAt: 0,
    lastAccessAt: Date.now(),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  hotDocs.set(notebookId, entry);
  return entry;
}

export function applyOpsHot(notebookId: string, ops: CollabOp[]): HotNotebook | null {
  const entry = getHotNotebook(notebookId);
  if (!entry) return null;
  if (ops.length === 0) return entry;

  const now = Date.now();
  const nextDoc = applyOpsToDoc(entry.doc, ops);
  nextDoc.updatedAt = now;

  entry.doc = nextDoc;
  entry.title = nextDoc.title || entry.title;
  entry.updatedAt = now;
  entry.rev += 1;
  entry.lastAccessAt = now;
  if (!entry.dirty) {
    entry.dirty = true;
    entry.firstDirtyAt = now;
  }

  scheduleTrickleFlush(notebookId, TRICKLE_DEBOUNCE_MS);
  return entry;
}

export function replaceDocHot(notebookId: string, nextDoc: NotebookDocument): HotNotebook | null {
  const entry = getHotNotebook(notebookId);
  if (!entry) return null;
  const now = Date.now();
  const stamped: NotebookDocument = { ...nextDoc, updatedAt: now };
  entry.doc = stamped;
  entry.title = stamped.title || entry.title;
  entry.updatedAt = now;
  entry.rev += 1;
  entry.lastAccessAt = now;
  if (!entry.dirty) {
    entry.dirty = true;
    entry.firstDirtyAt = now;
  }

  scheduleTrickleFlush(notebookId, TRICKLE_DEBOUNCE_MS);
  return entry;
}

export function renameNotebookHot(notebookId: string, title: string): HotNotebook | null {
  return applyOpsHot(notebookId, [{ kind: 'update-meta', title }]);
}

export function updateShareRoleHot(notebookId: string, shareRole: string) {
  db.prepare('UPDATE notebooks SET share_role = ? WHERE id = ?').run(shareRole, notebookId);
  const entry = hotDocs.get(notebookId);
  if (entry) {
    entry.shareRole = shareRole;
  }
}

export function flushNotebookToDisk(notebookId: string, delayIfSoonMs?: number): boolean {
  if (typeof delayIfSoonMs === 'number' && delayIfSoonMs > 0) {
    const entry = hotDocs.get(notebookId);
    if (entry?.dirty) scheduleTrickleFlush(notebookId, delayIfSoonMs);
    return false;
  }
  const entry = hotDocs.get(notebookId);
  if (!entry || !entry.dirty) return false;
  flushEntriesBatch([entry]);
  return true;
}

export function flushAllDirtyToDisk(): number {
  const dirtyList: HotNotebook[] = [];
  for (const entry of hotDocs.values()) {
    if (entry.dirty) dirtyList.push(entry);
  }
  if (dirtyList.length > 0) {
    flushEntriesBatch(dirtyList);
  }
  return dirtyList.length;
}

export function evictDeletedNotebook(notebookId: string) {
  const t = flushTimers.get(notebookId);
  if (t) {
    clearTimeout(t);
    flushTimers.delete(notebookId);
  }
  hotDocs.delete(notebookId);
}
