import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
export const DEFAULT_MEDIA_DIR = path.resolve(
  process.env.MEDIA_STORAGE_DIR || path.join(DATA_DIR, 'media')
);

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(DEFAULT_MEDIA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'axiomboard.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    color TEXT NOT NULL,
    storage_dir TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    device TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS guest_sessions (
    token TEXT PRIMARY KEY,
    id TEXT NOT NULL,
    notebook_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    color TEXT NOT NULL,
    device TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (notebook_id) REFERENCES notebooks(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notebooks (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    title TEXT NOT NULL,
    share_code TEXT UNIQUE NOT NULL,
    share_role TEXT NOT NULL DEFAULT 'editor',
    content_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notebook_collaborators (
    notebook_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'editor',
    added_at INTEGER NOT NULL,
    PRIMARY KEY (notebook_id, user_id),
    FOREIGN KEY (notebook_id) REFERENCES notebooks(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS media_files (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    notebook_id TEXT,
    category TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    saved_filename TEXT NOT NULL,
    storage_dir TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_workspace_state (
    user_id TEXT PRIMARY KEY,
    active_notebook_id TEXT,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_notebook_state (
    user_id TEXT NOT NULL,
    notebook_id TEXT NOT NULL,
    center_x REAL NOT NULL,
    center_y REAL NOT NULL,
    zoom REAL NOT NULL,
    active_layer_id TEXT,
    active_tool TEXT,
    color TEXT,
    size REAL,
    opacity REAL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, notebook_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (notebook_id) REFERENCES notebooks(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
`);

// Safe migrations if upgrading an existing DB
for (const stmt of [
  'ALTER TABLE users ADD COLUMN storage_dir TEXT',
  'ALTER TABLE users ADD COLUMN keybinds_json TEXT',
  'ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN is_banned INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN last_seen_at INTEGER',
]) {
  try {
    db.exec(stmt);
  } catch {
    // column already exists
  }
}

export function getAdminEmailConfig(): string {
  return (process.env.ADMIN_EMAIL || '').trim();
}

export function getAdminEmails(): string[] {
  return getAdminEmailConfig()
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isEmailEnvAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  if (!clean) return false;
  return getAdminEmails().includes(clean);
}

export function getAppSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setAppSetting(key: string, value: string) {
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, Date.now());
}

export function areSignupsDisabled(): boolean {
  const stored = getAppSetting('signups_disabled');
  if (stored !== null) return stored === '1' || stored === 'true';
  return String(process.env.DISABLE_SIGNUPS || '').toLowerCase() === 'true';
}

export function setSignupsDisabled(disabled: boolean) {
  setAppSetting('signups_disabled', disabled ? '1' : '0');
}

export function touchUserLastSeen(userId: string) {
  if (!userId || userId.startsWith('guest-')) return;
  try {
    db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(Date.now(), userId);
  } catch {}
}

export function getUserKeybinds(userId: string): Record<string, string> | null {
  const row = db.prepare('SELECT keybinds_json FROM users WHERE id = ?').get(userId) as
    | { keybinds_json: string | null }
    | undefined;
  if (!row?.keybinds_json) return null;
  try {
    const parsed = JSON.parse(row.keybinds_json);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveUserKeybinds(userId: string, keybinds: Record<string, string>) {
  db.prepare('UPDATE users SET keybinds_json = ? WHERE id = ?').run(JSON.stringify(keybinds), userId);
}

export interface DbUser {
  id: string;
  username: string;
  email: string;
  display_name: string;
  password_hash: string;
  color: string;
  storage_dir: string | null;
  is_admin?: number;
  is_banned?: number;
  last_seen_at?: number | null;
  created_at: number;
}

export function resolveUserMediaDir(_userId?: string): string {
  // Media storage directory is controlled solely by Docker / server MEDIA_STORAGE_DIR
  fs.mkdirSync(DEFAULT_MEDIA_DIR, { recursive: true });
  return DEFAULT_MEDIA_DIR;
}

export function sanitizeFilename(rawName: string, fallbackExt = 'bin'): string {
  const base = path.basename(rawName || `upload.${fallbackExt}`);
  // Strip control characters and path/Windows forbidden characters while preserving original name
  const cleaned = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return cleaned || `upload.${fallbackExt}`;
}

export function ensureUniqueFilename(dir: string, desiredFilename: string): string {
  const parsed = path.parse(desiredFilename);
  let candidate = desiredFilename;
  let counter = 1;
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${parsed.name} (${counter})${parsed.ext}`;
    counter++;
  }
  return candidate;
}

export interface UserViewStateInput {
  activeNotebookId?: string;
  notebookId?: string;
  centerX?: number;
  centerY?: number;
  zoom?: number;
  activeLayerId?: string;
  activeTool?: string;
  color?: string;
  size?: number;
  opacity?: number;
}

export function saveUserViewState(userId: string, state: UserViewStateInput) {
  const now = Date.now();
  const activeNbId = state.activeNotebookId || state.notebookId;
  if (activeNbId) {
    db.prepare(
      `INSERT INTO user_workspace_state (user_id, active_notebook_id, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET active_notebook_id = excluded.active_notebook_id, updated_at = excluded.updated_at`
    ).run(userId, activeNbId, now);
  }

  if (
    state.notebookId &&
    Number.isFinite(state.centerX) &&
    Number.isFinite(state.centerY) &&
    Number.isFinite(state.zoom)
  ) {
    const nbExists = db.prepare('SELECT id FROM notebooks WHERE id = ?').get(state.notebookId);
    if (!nbExists) return;
    db.prepare(
      `INSERT INTO user_notebook_state (
         user_id, notebook_id, center_x, center_y, zoom, active_layer_id, active_tool, color, size, opacity, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, notebook_id) DO UPDATE SET
         center_x = excluded.center_x,
         center_y = excluded.center_y,
         zoom = excluded.zoom,
         active_layer_id = COALESCE(excluded.active_layer_id, user_notebook_state.active_layer_id),
         active_tool = COALESCE(excluded.active_tool, user_notebook_state.active_tool),
         color = COALESCE(excluded.color, user_notebook_state.color),
         size = COALESCE(excluded.size, user_notebook_state.size),
         opacity = COALESCE(excluded.opacity, user_notebook_state.opacity),
         updated_at = excluded.updated_at`
    ).run(
      userId,
      state.notebookId,
      state.centerX!,
      state.centerY!,
      state.zoom!,
      state.activeLayerId ?? null,
      state.activeTool ?? null,
      state.color ?? null,
      Number.isFinite(state.size) ? state.size! : null,
      Number.isFinite(state.opacity) ? state.opacity! : null,
      now
    );
  }
}

export function getUserViewState(userId: string) {
  const ws = db
    .prepare('SELECT active_notebook_id FROM user_workspace_state WHERE user_id = ?')
    .get(userId) as { active_notebook_id: string | null } | undefined;

  const rows = db
    .prepare(
      `SELECT notebook_id, center_x, center_y, zoom, active_layer_id, active_tool, color, size, opacity, updated_at
       FROM user_notebook_state WHERE user_id = ?`
    )
    .all(userId) as any[];

  const notebooks: Record<
    string,
    {
      centerX: number;
      centerY: number;
      zoom: number;
      activeLayerId?: string;
      activeTool?: string;
      color?: string;
      size?: number;
      opacity?: number;
      updatedAt: number;
    }
  > = {};

  for (const r of rows) {
    notebooks[r.notebook_id] = {
      centerX: r.center_x,
      centerY: r.center_y,
      zoom: r.zoom,
      activeLayerId: r.active_layer_id || undefined,
      activeTool: r.active_tool || undefined,
      color: r.color || undefined,
      size: typeof r.size === 'number' ? r.size : undefined,
      opacity: typeof r.opacity === 'number' ? r.opacity : undefined,
      updatedAt: r.updated_at,
    };
  }

  return {
    activeNotebookId: ws?.active_notebook_id ?? null,
    notebooks,
  };
}

export function createDefaultNotebookContent(id: string, title: string) {
  return {
    id,
    title,
    mode: 'infinite',
    template: 'dark-grid',
    pageSizePreset: 'letter',
    pageWidthIn: 8.5,
    pageHeightIn: 11,
    pageWidth: 816,
    pageHeight: 1056,
    pageCount: 1,
    infinitePages: true,
    seamlessExport: false,
    layers: [
      { id: 'layer-bg', name: 'Background & PDF', visible: true, locked: false, opacity: 1 },
      { id: 'layer-ink', name: 'Ink & Annotations', visible: true, locked: false, opacity: 1 },
      { id: 'layer-stem', name: 'Math & Simulations', visible: true, locked: false, opacity: 1 },
    ],
    strokes: [],
    objects: [
      {
        id: 'welcome-math-1',
        layerId: 'layer-stem',
        type: 'math',
        x: 120,
        y: 80,
        width: 540,
        height: 92,
        latex: String.raw`i\hbar\frac{\partial \Psi(x,t)}{\partial t} = \left[-\frac{\hbar^2}{2m}\frac{\partial^2}{\partial x^2} + V(x)\right]\Psi(x,t)`,
        color: '#e2e8f0',
        fontSize: 22,
        displayMode: true,
        background: 'rgba(15, 23, 42, 0.72)',
      },
    ],
    comments: [],
    updatedAt: Date.now(),
  };
}
