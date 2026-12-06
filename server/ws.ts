import { WebSocketServer, WebSocket } from 'ws';
import type { Server as HttpServer } from 'node:http';
import crypto from 'node:crypto';
import { db, saveUserViewState } from './db.ts';
import { getUserByToken, parseCookieToken } from './auth.ts';

type Role = 'owner' | 'editor' | 'commenter' | 'viewer';

interface RoomClient {
  ws: WebSocket;
  clientId: string;
  userId: string;
  displayName: string;
  color: string;
  device: string;
  notebookId: string;
  role: Role;
  cursor?: { x: number; y: number };
  activeTool?: string;
}

const rooms = new Map<string, Map<string, RoomClient>>();

function broadcastToRoom(notebookId: string, payload: unknown, excludeClientId?: string) {
  const room = rooms.get(notebookId);
  if (!room) return;
  const msg = JSON.stringify(payload);
  for (const [cid, client] of room.entries()) {
    if (cid === excludeClientId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(msg);
    }
  }
}

function getPresenceList(notebookId: string) {
  const room = rooms.get(notebookId);
  if (!room) return [];
  return Array.from(room.values()).map((c) => ({
    clientId: c.clientId,
    userId: c.userId,
    displayName: c.displayName,
    color: c.color,
    device: c.device,
    cursor: c.cursor,
    activeTool: c.activeTool,
  }));
}

export function broadcastObjectInserted(notebookId: string, obj: unknown) {
  broadcastToRoom(notebookId, { type: 'op', op: { kind: 'upsert-object', object: obj } });
}

export function setupWebSocket(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const heartbeatMap = new WeakMap<WebSocket, boolean>();

  const heartbeatTimer = setInterval(() => {
    for (const client of wss.clients) {
      if (heartbeatMap.get(client) === false) {
        client.terminate();
        continue;
      }
      heartbeatMap.set(client, false);
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    }
  }, 30_000);

  wss.on('close', () => {
    clearInterval(heartbeatTimer);
  });

  wss.on('connection', (ws, req) => {
    heartbeatMap.set(ws, true);
    ws.on('pong', () => heartbeatMap.set(ws, true));
    ws.on('error', (err) => {
      console.error('[ws] socket error:', err.message);
    });
    const url = new URL(req.url || '/', 'http://localhost');
    const token = url.searchParams.get('token') || parseCookieToken(req.headers.cookie);
    const notebookId = url.searchParams.get('notebookId') || '';
    const device = url.searchParams.get('device') || 'Web';

    const user = getUserByToken(token);
    if (!user || !notebookId) {
      ws.close(4001, 'Unauthorized or missing notebookId');
      return;
    }

    const nb = db
      .prepare('SELECT id, owner_id, share_role, content_json FROM notebooks WHERE id = ?')
      .get(notebookId) as { id: string; owner_id: string; share_role: string; content_json: string } | undefined;

    if (!nb) {
      ws.close(4004, 'Notebook not found');
      return;
    }

    let role: Role | null = null;
    if (user.isGuest) {
      if (
        user.guestNotebookId === notebookId &&
        (nb.share_role === 'editor' || nb.share_role === 'commenter' || nb.share_role === 'viewer')
      ) {
        role = nb.share_role;
      }
    } else if (nb.owner_id === user.id) {
      role = 'owner';
    } else {
      const collab = db
        .prepare('SELECT role FROM notebook_collaborators WHERE notebook_id = ? AND user_id = ?')
        .get(notebookId, user.id) as { role: Role } | undefined;
      if (collab) {
        role = collab.role;
      } else if (nb.share_role === 'editor' || nb.share_role === 'commenter' || nb.share_role === 'viewer') {
        role = nb.share_role;
      }
    }

    if (!role) {
      ws.close(4003, 'Forbidden');
      return;
    }

    const clientId = crypto.randomUUID();
    const client: RoomClient = {
      ws,
      clientId,
      userId: user.id,
      displayName: user.display_name,
      color: user.color,
      device,
      notebookId,
      role,
    };

    if (!rooms.has(notebookId)) {
      rooms.set(notebookId, new Map());
    }
    rooms.get(notebookId)!.set(clientId, client);

    ws.send(
      JSON.stringify({
        type: 'init',
        clientId,
        role,
        document: JSON.parse(nb.content_json),
        presence: getPresenceList(notebookId),
      })
    );

    broadcastToRoom(
      notebookId,
      {
        type: 'presence',
        presence: getPresenceList(notebookId),
      },
      clientId
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        if (msg.type === 'cursor') {
          client.cursor = msg.cursor;
          client.activeTool = msg.activeTool;
          broadcastToRoom(
            notebookId,
            {
              type: 'cursor',
              clientId,
              userId: client.userId,
              displayName: client.displayName,
              color: client.color,
              device: client.device,
              cursor: msg.cursor,
              activeTool: msg.activeTool,
            },
            clientId
          );
          return;
        }

        if (msg.type === 'save-view-state' && msg.state) {
          saveUserViewState(client.userId, {
            activeNotebookId: notebookId,
            notebookId,
            ...msg.state,
          });
          return;
        }

        if (client.role === 'viewer') {
          return;
        }

        const isCommentOp =
          msg.type === 'op' &&
          msg.op &&
          (msg.op.kind === 'upsert-comment' || msg.op.kind === 'delete-comment');

        // Commenters may ONLY perform comment operations
        if (client.role === 'commenter' && !isCommentOp) {
          return;
        }

        if (msg.type === 'stroke-live') {
          broadcastToRoom(
            notebookId,
            {
              type: 'stroke-live',
              clientId,
              stroke: msg.stroke,
            },
            clientId
          );
          return;
        }

        if (msg.type === 'sync-doc' && msg.document) {
          const updatedAt = Date.now();
          const doc = { ...msg.document, updatedAt };
          db.prepare('UPDATE notebooks SET title = ?, content_json = ?, updated_at = ? WHERE id = ?').run(
            doc.title || 'Untitled',
            JSON.stringify(doc),
            updatedAt,
            notebookId
          );
          broadcastToRoom(
            notebookId,
            {
              type: 'sync-doc',
              clientId,
              document: doc,
            },
            clientId
          );
          return;
        }

        if (msg.type === 'op' && msg.op) {
          const currentRow = db
            .prepare('SELECT content_json FROM notebooks WHERE id = ?')
            .get(notebookId) as { content_json: string } | undefined;
          if (!currentRow) return;
          const doc = JSON.parse(currentRow.content_json);
          const op = msg.op;

          if (op.kind === 'add-stroke' && op.stroke) {
            doc.strokes = [...(doc.strokes || []).filter((s: { id: string }) => s.id !== op.stroke.id), op.stroke];
          } else if (op.kind === 'add-strokes' && Array.isArray(op.strokes)) {
            const incomingIds = new Set(op.strokes.map((s: { id: string }) => s.id));
            doc.strokes = [...(doc.strokes || []).filter((s: { id: string }) => !incomingIds.has(s.id)), ...op.strokes];
          } else if (op.kind === 'add-objects' && Array.isArray(op.objects)) {
            const incomingIds = new Set(op.objects.map((o: { id: string }) => o.id));
            doc.objects = [...(doc.objects || []).filter((o: { id: string }) => !incomingIds.has(o.id)), ...op.objects];
          } else if (op.kind === 'move-strokes' && Array.isArray(op.ids) && Number.isFinite(op.dx) && Number.isFinite(op.dy)) {
            const set = new Set(op.ids);
            doc.strokes = (doc.strokes || []).map((s: any) =>
              set.has(s.id)
                ? {
                    ...s,
                    points: (s.points || []).map((p: any) => ({ ...p, x: p.x + op.dx, y: p.y + op.dy })),
                  }
                : s
            );
          } else if (op.kind === 'delete-strokes' && Array.isArray(op.ids)) {
            const set = new Set(op.ids);
            doc.strokes = (doc.strokes || []).filter((s: { id: string }) => !set.has(s.id));
          } else if (op.kind === 'upsert-object' && op.object) {
            const idx = (doc.objects || []).findIndex((o: { id: string }) => o.id === op.object.id);
            if (idx >= 0) doc.objects[idx] = op.object;
            else doc.objects.push(op.object);
          } else if (op.kind === 'delete-objects' && Array.isArray(op.ids)) {
            const set = new Set(op.ids);
            doc.objects = (doc.objects || []).filter((o: { id: string }) => !set.has(o.id));
          } else if (op.kind === 'upsert-comment' && op.comment) {
            const list = doc.comments || [];
            const idx = list.findIndex((c: { id: string }) => c.id === op.comment.id);
            if (idx >= 0) list[idx] = op.comment;
            else list.push(op.comment);
            doc.comments = list;
          } else if (op.kind === 'delete-comment' && op.id) {
            doc.comments = (doc.comments || []).filter((c: { id: string }) => c.id !== op.id);
          } else if (op.kind === 'update-meta') {
            if (op.title !== undefined) doc.title = op.title;
            if (op.mode !== undefined) doc.mode = op.mode;
            if (op.template !== undefined) doc.template = op.template;
            if (op.pageSizePreset !== undefined) doc.pageSizePreset = op.pageSizePreset;
            if (op.pageWidthIn !== undefined) doc.pageWidthIn = op.pageWidthIn;
            if (op.pageHeightIn !== undefined) doc.pageHeightIn = op.pageHeightIn;
            if (op.pageWidth !== undefined) doc.pageWidth = op.pageWidth;
            if (op.pageHeight !== undefined) doc.pageHeight = op.pageHeight;
            if (op.pageCount !== undefined) doc.pageCount = op.pageCount;
            if (op.infinitePages !== undefined) doc.infinitePages = op.infinitePages;
            if (op.seamlessExport !== undefined) doc.seamlessExport = op.seamlessExport;
            if (op.layers !== undefined) doc.layers = op.layers;
          }

          doc.updatedAt = Date.now();
          db.prepare('UPDATE notebooks SET title = ?, content_json = ?, updated_at = ? WHERE id = ?').run(
            doc.title || 'Untitled',
            JSON.stringify(doc),
            doc.updatedAt,
            notebookId
          );

          broadcastToRoom(notebookId, { type: 'op', clientId, op }, clientId);
        }
      } catch (err) {
        console.error('[ws] message error:', err);
      }
    });

    ws.on('close', () => {
      const room = rooms.get(notebookId);
      if (room) {
        room.delete(clientId);
        if (room.size === 0) {
          rooms.delete(notebookId);
        } else {
          broadcastToRoom(notebookId, {
            type: 'presence',
            presence: getPresenceList(notebookId),
          });
        }
      }
    });
  });
}
