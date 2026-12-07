import { WebSocketServer, WebSocket } from 'ws';
import type { Server as HttpServer } from 'node:http';
import crypto from 'node:crypto';
import { db, saveUserViewState, touchUserLastSeen } from './db.ts';
import { getUserByToken, parseCookieToken } from './auth.ts';
import { applyOpToDoc, type CollabOp } from '../src/lib/docOps.ts';

type Role = 'owner' | 'editor' | 'commenter' | 'viewer';

interface RoomClient {
  ws: WebSocket;
  clientId: string;
  userId: string;
  username: string;
  email: string;
  displayName: string;
  color: string;
  device: string;
  notebookId: string;
  role: Role;
  isAdmin: boolean;
  envAdmin: boolean;
  isGuest: boolean;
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

export function broadcastNotebookOp(notebookId: string, op: CollabOp) {
  broadcastToRoom(notebookId, { type: 'op', op });
}

export function disconnectUserSockets(userId: string, reason = 'Account banned') {
  for (const [nbId, room] of rooms.entries()) {
    let changed = false;
    for (const [cid, client] of room.entries()) {
      if (client.userId === userId) {
        room.delete(cid);
        changed = true;
        try {
          client.ws.close(4003, reason);
        } catch {}
      }
    }
    if (changed) {
      if (room.size === 0) rooms.delete(nbId);
      else {
        broadcastToRoom(nbId, { type: 'presence', presence: getPresenceList(nbId) });
      }
    }
  }
}

export function closeRoomSockets(notebookId: string, reason = 'Sheet deleted') {
  const room = rooms.get(notebookId);
  if (!room) return;
  for (const client of room.values()) {
    try {
      client.ws.close(4004, reason);
    } catch {}
  }
  rooms.delete(notebookId);
}

export function getActiveWsClients(): RoomClient[] {
  const list: RoomClient[] = [];
  for (const room of rooms.values()) {
    for (const client of room.values()) {
      if (client.ws.readyState === WebSocket.OPEN) {
        list.push(client);
      }
    }
  }
  return list;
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
    if (!user || !notebookId || user.isBanned) {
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
    } else if (user.isAdmin || nb.owner_id === user.id) {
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

    if (!user.isGuest) touchUserLastSeen(user.id);

    const clientId = crypto.randomUUID();
    const client: RoomClient = {
      ws,
      clientId,
      userId: user.id,
      username: user.username,
      email: user.email,
      displayName: user.display_name,
      color: user.color,
      device,
      notebookId,
      role,
      isAdmin: Boolean(user.isAdmin),
      envAdmin: Boolean(user.envAdmin),
      isGuest: Boolean(user.isGuest),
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
          if (!client.isGuest) touchUserLastSeen(client.userId);
          const currentRow = db
            .prepare('SELECT content_json FROM notebooks WHERE id = ?')
            .get(notebookId) as { content_json: string } | undefined;
          if (!currentRow) return;
          const prevDoc = JSON.parse(currentRow.content_json);
          const op = msg.op as CollabOp;
          const doc = applyOpToDoc(prevDoc, op);

          doc.updatedAt = Date.now();
          db.prepare('UPDATE notebooks SET title = ?, content_json = ?, updated_at = ? WHERE id = ?').run(
            doc.title || 'Untitled',
            JSON.stringify(doc),
            doc.updatedAt,
            notebookId
          );

          if (msg.opId && client.ws.readyState === WebSocket.OPEN) {
            client.ws.send(JSON.stringify({ type: 'op-ack', opId: msg.opId }));
          }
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
