import { WebSocketServer, WebSocket } from 'ws';
import type { Server as HttpServer } from 'node:http';
import crypto from 'node:crypto';
import { db, saveUserViewState, touchUserLastSeen } from './db.ts';
import { getUserByToken, parseCookieToken } from './auth.ts';
import { type CollabOp } from '../src/lib/docOps.ts';
import {
  applyOpsHot,
  flushNotebookToDisk,
  getHotNotebook,
  replaceDocHot,
} from './docStore.ts';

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

    const hotNb = getHotNotebook(notebookId);
    if (!hotNb) {
      ws.close(4004, 'Notebook not found');
      return;
    }

    let role: Role | null = null;
    if (user.isGuest) {
      if (
        user.guestNotebookId === notebookId &&
        (hotNb.shareRole === 'editor' || hotNb.shareRole === 'commenter' || hotNb.shareRole === 'viewer')
      ) {
        role = hotNb.shareRole;
      }
    } else if (user.isAdmin || hotNb.ownerId === user.id) {
      role = 'owner';
    } else {
      const collab = db
        .prepare('SELECT role FROM notebook_collaborators WHERE notebook_id = ? AND user_id = ?')
        .get(notebookId, user.id) as { role: Role } | undefined;
      if (collab) {
        role = collab.role;
      } else if (hotNb.shareRole === 'editor' || hotNb.shareRole === 'commenter' || hotNb.shareRole === 'viewer') {
        role = hotNb.shareRole;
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
        shareCode: user.isGuest ? '' : hotNb.shareCode,
        shareRole: hotNb.shareRole,
        rev: hotNb.rev,
        document: hotNb.doc,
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

        const isAllowedOp = (op: any) => {
          if (!op || typeof op.kind !== 'string') return false;
          if (client.role === 'commenter') {
            return op.kind === 'upsert-comment' || op.kind === 'delete-comment';
          }
          return true;
        };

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

        if (client.role === 'commenter' && (msg.type === 'sync-doc' || (msg.type === 'op' && !isAllowedOp(msg.op)))) {
          return;
        }

        if (msg.type === 'sync-doc' && msg.document) {
          const updated = replaceDocHot(notebookId, msg.document);
          if (!updated) return;
          broadcastToRoom(
            notebookId,
            {
              type: 'sync-doc',
              clientId,
              rev: updated.rev,
              document: updated.doc,
            },
            clientId
          );
          return;
        }

        if (msg.type === 'ops-batch' && Array.isArray(msg.ops)) {
          if (!client.isGuest) touchUserLastSeen(client.userId);
          const allowedEntries = msg.ops.filter((e: any) => e && isAllowedOp(e.op));
          const opsToApply = allowedEntries.map((e: any) => e.op as CollabOp);
          if (opsToApply.length === 0) return;

          const updated = applyOpsHot(notebookId, opsToApply);
          if (!updated) return;

          const opIds = allowedEntries.map((e: any) => e.opId).filter((id: any) => typeof id === 'string');
          if (opIds.length > 0 && client.ws.readyState === WebSocket.OPEN) {
            client.ws.send(JSON.stringify({ type: 'op-ack', opIds, rev: updated.rev }));
          }
          broadcastToRoom(notebookId, { type: 'ops-batch', clientId, rev: updated.rev, ops: opsToApply }, clientId);
          return;
        }

        if (msg.type === 'op' && msg.op && isAllowedOp(msg.op)) {
          if (!client.isGuest) touchUserLastSeen(client.userId);
          const op = msg.op as CollabOp;
          const updated = applyOpsHot(notebookId, [op]);
          if (!updated) return;

          if (msg.opId && client.ws.readyState === WebSocket.OPEN) {
            client.ws.send(JSON.stringify({ type: 'op-ack', opId: msg.opId, opIds: [msg.opId], rev: updated.rev }));
          }
          broadcastToRoom(notebookId, { type: 'op', clientId, rev: updated.rev, op }, clientId);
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
          flushNotebookToDisk(notebookId, 500);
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
