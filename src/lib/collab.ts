import type {
  CollaboratorPresence,
  CollaboratorRole,
  NotebookDocument,
  ShareLinkRole,
  Stroke,
  ToolType,
} from '../types/canvas';
import { detectDeviceLabel, getStoredToken } from './api';
import {
  applyOpsToDoc,
  compactOpForWire,
  compactStrokeForWire,
  type CollabOp,
} from './docOps';

export type { CollabOp };

interface PendingOpEntry {
  opId: string;
  op: CollabOp;
}

export interface CollabCallbacks {
  onInit: (
    doc: NotebookDocument,
    role: CollaboratorRole,
    presence: CollaboratorPresence[],
    meta?: { shareCode?: string; shareRole?: ShareLinkRole; rev?: number }
  ) => void;
  onSyncDoc: (doc: NotebookDocument) => void;
  onOp: (op: CollabOp) => void;
  onPresence: (presence: CollaboratorPresence[]) => void;
  onCursor: (peer: CollaboratorPresence) => void;
  onLiveStroke: (clientId: string, stroke: Stroke | null) => void;
  onStatus: (status: 'connecting' | 'connected' | 'disconnected') => void;
  onPendingChange?: (pendingCount: number) => void;
}

export class CollabClient {
  private ws: WebSocket | null = null;
  private notebookId: string;
  private callbacks: CollabCallbacks;
  private closed = false;
  private reconnectTimer: number | null = null;
  private httpSyncTimer: number | null = null;
  private httpSyncInFlight = false;
  private lastCursorSent = 0;
  private lastLiveStrokeSent = 0;
  private pendingOps: PendingOpEntry[] = [];
  private seq = 0;

  constructor(notebookId: string, callbacks: CollabCallbacks) {
    this.notebookId = notebookId;
    this.callbacks = callbacks;
    this.pendingOps = this.loadPendingFromStorage();
    this.callbacks.onPendingChange?.(this.pendingOps.length);
    this.connect();

    // Background HTTP fallback retry in case WebSocket is unavailable while ops are waiting to sync
    if (typeof window !== 'undefined') {
      this.httpSyncTimer = window.setInterval(() => {
        if (this.pendingOps.length > 0 && this.ws?.readyState !== WebSocket.OPEN) {
          this.flushPendingOverHttp().catch(() => {});
        }
      }, 1600);
    }
  }

  private storageKey(): string {
    return `axiomboard_pending_${this.notebookId}`;
  }

  private loadPendingFromStorage(): PendingOpEntry[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(this.storageKey());
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((x) => x && typeof x.opId === 'string' && x.op && typeof x.op.kind === 'string')
        : [];
    } catch {
      return [];
    }
  }

  private persistPendingToStorage() {
    if (typeof window === 'undefined') return;
    try {
      if (this.pendingOps.length === 0) {
        localStorage.removeItem(this.storageKey());
      } else {
        localStorage.setItem(this.storageKey(), JSON.stringify(this.pendingOps));
      }
    } catch {}
    this.callbacks.onPendingChange?.(this.pendingOps.length);
  }

  private nextOpId(): string {
    this.seq += 1;
    return `op-${Date.now().toString(36)}-${this.seq}-${Math.random().toString(36).slice(2, 6)}`;
  }

  reconcileDoc(serverDoc: NotebookDocument): NotebookDocument {
    if (this.pendingOps.length === 0) return serverDoc;
    return applyOpsToDoc(
      serverDoc,
      this.pendingOps.map((e) => e.op)
    );
  }

  getPendingCount(): number {
    return this.pendingOps.length;
  }

  private flushPendingOverWs() {
    if (this.ws?.readyState !== WebSocket.OPEN || this.pendingOps.length === 0) return;
    if (this.pendingOps.length === 1) {
      const only = this.pendingOps[0];
      this.ws.send(JSON.stringify({ type: 'op', opId: only.opId, op: only.op }));
    } else {
      this.ws.send(JSON.stringify({ type: 'ops-batch', ops: this.pendingOps }));
    }
  }

  async flushPendingOverHttp(): Promise<void> {
    if (this.httpSyncInFlight || this.pendingOps.length === 0) return;
    const token = getStoredToken();
    if (!token) return;
    this.httpSyncInFlight = true;
    const snapshot = [...this.pendingOps];
    try {
      const res = await fetch(`/api/notebooks/${encodeURIComponent(this.notebookId)}/ops`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'same-origin',
        body: JSON.stringify({ ops: snapshot }),
      });
      if (res.ok) {
        const ackedIds = new Set(snapshot.map((s) => s.opId));
        this.pendingOps = this.pendingOps.filter((p) => !ackedIds.has(p.opId));
        this.persistPendingToStorage();
      }
    } finally {
      this.httpSyncInFlight = false;
    }
  }

  flushPendingWithBeacon() {
    if (typeof navigator === 'undefined' || !navigator.sendBeacon || this.pendingOps.length === 0) return;
    const token = getStoredToken();
    if (!token) return;
    const blob = new Blob([JSON.stringify({ ops: this.pendingOps })], { type: 'application/json' });
    navigator.sendBeacon(
      `/api/notebooks/${encodeURIComponent(this.notebookId)}/ops?token=${encodeURIComponent(token)}`,
      blob
    );
  }

  private connect() {
    if (this.closed) return;
    const token = getStoredToken();
    if (!token) return;

    this.callbacks.onStatus('connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const device = encodeURIComponent(detectDeviceLabel());
    const url = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}&notebookId=${encodeURIComponent(this.notebookId)}&device=${device}`;

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.callbacks.onStatus('connected');
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'init') {
          // Server is authoritative between devices, while unacked client ops stay authoritative until pushed
          const reconciled = this.reconcileDoc(msg.document);
          this.callbacks.onInit(reconciled, msg.role, msg.presence || [], {
            shareCode: msg.shareCode,
            shareRole: msg.shareRole,
            rev: msg.rev,
          });
          this.flushPendingOverWs();
        } else if (msg.type === 'op-ack') {
          const acked = new Set<string>(Array.isArray(msg.opIds) ? msg.opIds : []);
          if (typeof msg.opId === 'string') acked.add(msg.opId);
          if (acked.size > 0) {
            const before = this.pendingOps.length;
            this.pendingOps = this.pendingOps.filter((p) => !acked.has(p.opId));
            if (this.pendingOps.length !== before) {
              this.persistPendingToStorage();
            }
          }
        } else if (msg.type === 'sync-doc') {
          const reconciled = this.reconcileDoc(msg.document);
          this.callbacks.onSyncDoc(reconciled);
        } else if (msg.type === 'op' && msg.op) {
          this.callbacks.onOp(msg.op);
        } else if (msg.type === 'ops-batch' && Array.isArray(msg.ops)) {
          for (const op of msg.ops) {
            this.callbacks.onOp(op);
          }
        } else if (msg.type === 'presence') {
          this.callbacks.onPresence(msg.presence || []);
        } else if (msg.type === 'cursor') {
          this.callbacks.onCursor({
            clientId: msg.clientId,
            userId: msg.userId,
            displayName: msg.displayName,
            color: msg.color,
            device: msg.device,
            cursor: msg.cursor,
            activeTool: msg.activeTool,
          });
        } else if (msg.type === 'stroke-live') {
          this.callbacks.onLiveStroke(msg.clientId, msg.stroke);
        }
      } catch (err) {
        console.error('Collab parse error', err);
      }
    };

    ws.onclose = () => {
      this.callbacks.onStatus('disconnected');
      if (!this.closed) {
        this.reconnectTimer = window.setTimeout(() => this.connect(), 1500);
      }
    };
  }

  sendOp(rawOp: CollabOp) {
    const op = compactOpForWire(rawOp);
    const entry: PendingOpEntry = { opId: this.nextOpId(), op };
    this.pendingOps.push(entry);
    this.persistPendingToStorage();
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'op', opId: entry.opId, op: entry.op }));
    } else {
      this.flushPendingOverHttp().catch(() => {});
    }
  }

  sendOpsBatch(rawOps: CollabOp[]) {
    if (rawOps.length === 0) return;
    if (rawOps.length === 1) {
      this.sendOp(rawOps[0]);
      return;
    }
    const entries: PendingOpEntry[] = rawOps.map((raw) => ({
      opId: this.nextOpId(),
      op: compactOpForWire(raw),
    }));
    this.pendingOps.push(...entries);
    this.persistPendingToStorage();
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ops-batch', ops: entries }));
    } else {
      this.flushPendingOverHttp().catch(() => {});
    }
  }

  sendFullDoc(document: NotebookDocument) {
    this.pendingOps = [];
    this.persistPendingToStorage();
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'sync-doc', document }));
    }
  }

  sendLiveStroke(stroke: Stroke | null) {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    if (!stroke) {
      this.ws.send(JSON.stringify({ type: 'stroke-live', stroke: null }));
      return;
    }
    const now = performance.now();
    if (now - this.lastLiveStrokeSent < 45) return;
    this.lastLiveStrokeSent = now;
    // Downsample preview points to keep real-time peer rendering lightweight
    const pts = stroke.points || [];
    const sampled =
      pts.length > 64
        ? pts.filter((_, i) => i === pts.length - 1 || i % Math.ceil(pts.length / 64) === 0)
        : pts;
    this.ws.send(
      JSON.stringify({
        type: 'stroke-live',
        stroke: compactStrokeForWire({ ...stroke, points: sampled }),
      })
    );
  }

  sendCursor(cursor: { x: number; y: number }, activeTool: ToolType) {
    const now = performance.now();
    if (now - this.lastCursorSent < 45) return;
    this.lastCursorSent = now;
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'cursor', cursor, activeTool }));
    }
  }

  sendViewState(state: {
    centerX: number;
    centerY: number;
    zoom: number;
    activeLayerId?: string;
    activeTool?: ToolType;
    color?: string;
    size?: number;
    opacity?: number;
  }) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'save-view-state', state }));
    }
  }

  disconnect() {
    this.closed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.httpSyncTimer) clearInterval(this.httpSyncTimer);
    if (this.pendingOps.length > 0) {
      this.flushPendingWithBeacon();
    }
    this.ws?.close();
    this.ws = null;
  }
}
