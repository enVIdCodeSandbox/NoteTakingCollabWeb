import type {
  CanvasComment,
  CanvasObject,
  CollaboratorPresence,
  CollaboratorRole,
  NotebookDocument,
  Stroke,
  ToolType,
} from '../types/canvas';
import { detectDeviceLabel, getStoredToken } from './api';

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

export interface CollabCallbacks {
  onInit: (doc: NotebookDocument, role: CollaboratorRole, presence: CollaboratorPresence[]) => void;
  onSyncDoc: (doc: NotebookDocument) => void;
  onOp: (op: CollabOp) => void;
  onPresence: (presence: CollaboratorPresence[]) => void;
  onCursor: (peer: CollaboratorPresence) => void;
  onLiveStroke: (clientId: string, stroke: Stroke | null) => void;
  onStatus: (status: 'connecting' | 'connected' | 'disconnected') => void;
}

export class CollabClient {
  private ws: WebSocket | null = null;
  private notebookId: string;
  private callbacks: CollabCallbacks;
  private closed = false;
  private reconnectTimer: number | null = null;
  private lastCursorSent = 0;

  constructor(notebookId: string, callbacks: CollabCallbacks) {
    this.notebookId = notebookId;
    this.callbacks = callbacks;
    this.connect();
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
          this.callbacks.onInit(msg.document, msg.role, msg.presence || []);
        } else if (msg.type === 'sync-doc') {
          this.callbacks.onSyncDoc(msg.document);
        } else if (msg.type === 'op') {
          this.callbacks.onOp(msg.op);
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
        this.reconnectTimer = window.setTimeout(() => this.connect(), 2000);
      }
    };
  }

  sendOp(op: CollabOp) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'op', op }));
    }
  }

  sendFullDoc(document: NotebookDocument) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'sync-doc', document }));
    }
  }

  sendLiveStroke(stroke: Stroke | null) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'stroke-live', stroke }));
    }
  }

  sendCursor(cursor: { x: number; y: number }, activeTool: ToolType) {
    const now = performance.now();
    if (now - this.lastCursorSent < 40) return;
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
    this.ws?.close();
    this.ws = null;
  }
}
