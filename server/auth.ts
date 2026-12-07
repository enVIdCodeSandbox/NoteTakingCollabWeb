import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db, isEmailEnvAdmin, touchUserLastSeen, type DbUser } from './db.ts';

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

const USER_SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 90; // 90 days
const GUEST_SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
export const AUTH_COOKIE_NAME = 'axiomboard_token';

export function parseCookieToken(cookieHeader: string | undefined): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === AUTH_COOKIE_NAME) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return undefined;
}

export function setAuthCookie(res: Response, token: string, maxAgeSeconds = Math.floor(USER_SESSION_TTL_MS / 1000)) {
  res.setHeader(
    'Set-Cookie',
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax`
  );
}

export function clearAuthCookie(res: Response) {
  res.setHeader('Set-Cookie', `${AUTH_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`);
}

export function createSession(userId: string, device = 'Web Browser'): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const expiresAt = now + USER_SESSION_TTL_MS;
  db.prepare(
    'INSERT INTO sessions (token, user_id, device, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(token, userId, device, now, expiresAt);
  return token;
}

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
  const expiresAt = now + GUEST_SESSION_TTL_MS;
  const cleanName = displayName.trim().slice(0, 32) || 'Guest';
  db.prepare(
    'INSERT INTO guest_sessions (token, id, notebook_id, display_name, color, device, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(token, id, notebookId, cleanName, color, device, now, expiresAt);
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
): (Omit<DbUser, 'password_hash'> & {
  device: string;
  isAdmin?: boolean;
  envAdmin?: boolean;
  isBanned?: boolean;
  isGuest?: boolean;
  guestNotebookId?: string;
}) | null {
  if (!token) return null;

  if (token.startsWith('guest_')) {
    const g = db
      .prepare('SELECT id, notebook_id, display_name, color, device, created_at, expires_at FROM guest_sessions WHERE token = ?')
      .get(token) as
      | {
          id: string;
          notebook_id: string;
          display_name: string;
          color: string;
          device: string;
          created_at: number;
          expires_at: number;
        }
      | undefined;
    if (!g) return null;
    const now = Date.now();
    if (g.expires_at < now) {
      db.prepare('DELETE FROM guest_sessions WHERE token = ?').run(token);
      return null;
    }
    return {
      id: g.id,
      username: 'guest',
      email: '',
      display_name: g.display_name,
      color: g.color,
      storage_dir: null,
      created_at: g.created_at,
      device: g.device,
      isAdmin: false,
      envAdmin: false,
      isBanned: false,
      isGuest: true,
      guestNotebookId: g.notebook_id,
    };
  }

  const row = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.display_name, u.color, u.storage_dir, u.is_admin, u.is_banned, u.last_seen_at, u.created_at, s.device, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token) as
    | (Omit<DbUser, 'password_hash'> & { device: string; expires_at: number })
    | undefined;

  if (!row) return null;
  const now = Date.now();
  if (row.expires_at < now) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  if (row.is_banned) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
    return null;
  }
  // Sliding expiration: extend active sessions automatically
  if (row.expires_at - now < USER_SESSION_TTL_MS - 1000 * 60 * 60 * 24) {
    db.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?').run(now + USER_SESSION_TTL_MS, token);
  }
  const envAdmin = isEmailEnvAdmin(row.email);
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    display_name: row.display_name,
    color: row.color,
    storage_dir: row.storage_dir,
    is_admin: row.is_admin,
    is_banned: row.is_banned,
    created_at: row.created_at,
    device: row.device,
    isAdmin: Boolean(row.is_admin) || envAdmin,
    envAdmin,
    isBanned: false,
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
    isAdmin?: boolean;
    envAdmin?: boolean;
    isGuest?: boolean;
    guestNotebookId?: string;
  };
  token?: string;
}

export function authMiddleware(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token =
    (header?.startsWith('Bearer ') ? header.slice(7) : undefined) ||
    (req.query.token as string | undefined) ||
    parseCookieToken(req.headers.cookie);
  const user = getUserByToken(token);
  if (!user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (!user.isGuest) {
    touchUserLastSeen(user.id);
  }
  req.user = {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.display_name,
    color: user.color,
    device: user.device,
    isAdmin: Boolean(user.isAdmin),
    envAdmin: Boolean(user.envAdmin),
    isGuest: user.isGuest,
    guestNotebookId: user.guestNotebookId,
  };
  req.token = token;
  next();
}

export function adminMiddleware(req: AuthedRequest, res: Response, next: NextFunction) {
  authMiddleware(req, res, () => {
    if (!req.user?.isAdmin || req.user.isGuest) {
      res.status(403).json({ error: 'Administrator access required' });
      return;
    }
    next();
  });
}
