import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db, type DbUser } from './db.ts';

const USER_COLORS = [
  '#38bdf8',
  '#a78bfa',
  '#f472b6',
  '#34d399',
  '#fbbf24',
  '#fb7185',
  '#22d3ee',
  '#c084fc',
];

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function randomColor(): string {
  return USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)];
}

export function createSession(userId: string, device = 'Web Browser'): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const expiresAt = now + 1000 * 60 * 60 * 24 * 30; // 30 days
  db.prepare(
    'INSERT INTO sessions (token, user_id, device, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(token, userId, device, now, expiresAt);
  return token;
}

const guestSessions = new Map<
  string,
  {
    id: string;
    notebookId: string;
    displayName: string;
    color: string;
    device: string;
    expiresAt: number;
  }
>();

export function createGuestSession(notebookId: string, displayName = 'Guest', device = 'Web Browser'): {
  token: string;
  user: {
    id: string;
    username: string;
    email: string;
    display_name: string;
    color: string;
    storage_dir: null;
    created_at: number;
    device: string;
    isGuest: true;
    guestNotebookId: string;
  };
} {
  const token = `guest_${crypto.randomBytes(24).toString('hex')}`;
  const id = `guest-${crypto.randomBytes(6).toString('hex')}`;
  const color = randomColor();
  const now = Date.now();
  const cleanName = displayName.trim().slice(0, 32) || 'Guest';
  guestSessions.set(token, {
    id,
    notebookId,
    displayName: cleanName,
    color,
    device,
    expiresAt: now + 1000 * 60 * 60 * 24, // 24h
  });
  return {
    token,
    user: {
      id,
      username: 'guest',
      email: '',
      display_name: cleanName,
      color,
      storage_dir: null,
      created_at: now,
      device,
      isGuest: true,
      guestNotebookId: notebookId,
    },
  };
}

export function getUserByToken(
  token: string | undefined
): (Omit<DbUser, 'password_hash'> & { device: string; isGuest?: boolean; guestNotebookId?: string }) | null {
  if (!token) return null;

  if (token.startsWith('guest_')) {
    const g = guestSessions.get(token);
    if (!g) return null;
    if (g.expiresAt < Date.now()) {
      guestSessions.delete(token);
      return null;
    }
    return {
      id: g.id,
      username: 'guest',
      email: '',
      display_name: g.displayName,
      color: g.color,
      storage_dir: null,
      created_at: g.expiresAt - 1000 * 60 * 60 * 24,
      device: g.device,
      isGuest: true,
      guestNotebookId: g.notebookId,
    };
  }

  const row = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.display_name, u.color, u.storage_dir, u.created_at, s.device, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token) as (Omit<DbUser, 'password_hash'> & { device: string; expires_at: number }) | undefined;

  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    display_name: row.display_name,
    color: row.color,
    storage_dir: row.storage_dir,
    created_at: row.created_at,
    device: row.device,
  };
}

export interface AuthedRequest extends Request {
  user?: {
    id: string;
    username: string;
    email: string;
    displayName: string;
    color: string;
    device: string;
    isGuest?: boolean;
    guestNotebookId?: string;
  };
  token?: string;
}

export function authMiddleware(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : (req.query.token as string | undefined);
  const user = getUserByToken(token);
  if (!user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  req.user = {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.display_name,
    color: user.color,
    device: user.device,
    isGuest: user.isGuest,
    guestNotebookId: user.guestNotebookId,
  };
  req.token = token;
  next();
}
