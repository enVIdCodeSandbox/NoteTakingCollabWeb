import express from 'express';
import cors from 'cors';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import next from 'next';
import {
  db,
  DEFAULT_MEDIA_DIR,
  DATA_DIR,
  resolveUserMediaDir,
  sanitizeFilename,
  ensureUniqueFilename,
  createDefaultNotebookContent,
  saveUserViewState,
  getUserViewState,
  getUserKeybinds,
  saveUserKeybinds,
  areSignupsDisabled,
  setSignupsDisabled,
  getAdminEmailConfig,
  isEmailEnvAdmin,
  touchUserLastSeen,
  type DbUser,
} from './db.ts';
import {
  adminMiddleware,
  authMiddleware,
  clearAuthCookie,
  createGuestSession,
  createSession,
  hashPassword,
  randomColor,
  setAuthCookie,
  verifyPassword,
  type AuthedRequest,
} from './auth.ts';
import {
  setupWebSocket,
  broadcastObjectInserted,
  broadcastNotebookOp,
  disconnectUserSockets,
  closeRoomSockets,
  getActiveWsClients,
} from './ws.ts';
import { applyOpsToDoc, type CollabOp } from '../src/lib/docOps.ts';
import { recognizeInkStrokesOffline } from '../src/lib/inkToMath.ts';

process.on('unhandledRejection', (reason) => {
  console.error('[server] unhandledRejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[server] uncaughtException:', err);
});

const dev = process.env.NODE_ENV !== 'production';
const PORT = Number(process.env.PORT || 3000);
const EXPLICIT_HOST = process.env.HOSTNAME?.trim() || '';

function getConfiguredVisionProvider(): string | null {
  if (process.env.GEMINI_API_KEY) return 'Gemini Vision OCR';
  if (process.env.OPENAI_API_KEY) return 'OpenAI Vision OCR';
  if (process.env.OLLAMA_URL) return 'Ollama Local Vision OCR';
  if (process.env.MATHPIX_APP_ID && process.env.MATHPIX_APP_KEY) return 'Mathpix OCR';
  return null;
}

async function tryVisionOcr(imageDataUrl: string): Promise<{ latex: string; alternatives: string[]; provider: string } | null> {
  const m = imageDataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  const mimeType = m[1];
  const base64 = m[2];
  const prompt =
    'Transcribe the handwritten mathematical or physics equation in this image into valid LaTeX. Return ONLY strict JSON: {"latex":"...","alternatives":["..."]} with clean KaTeX-compatible LaTeX and no markdown fences.';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  const parseJsonPayload = (raw: string): { latex?: string; alternatives?: string[] } | null => {
    const cleaned = raw.replace(/```json|```/gi, '').trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  };

  try {
    if (process.env.GEMINI_API_KEY) {
      const model = process.env.GEMINI_VISION_MODEL || 'gemini-2.5-flash';
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType, data: base64 } }] }],
            generationConfig: { temperature: 0.1 },
          }),
        }
      );
      if (resp.ok) {
        const data: any = await resp.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = parseJsonPayload(text);
        if (parsed?.latex) {
          return {
            latex: String(parsed.latex).trim(),
            alternatives: Array.isArray(parsed.alternatives) ? parsed.alternatives.map(String) : [],
            provider: `Gemini Vision (${model})`,
          };
        }
      }
    } else if (process.env.OPENAI_API_KEY) {
      const model = process.env.OPENAI_VISION_MODEL || 'gpt-4o-mini';
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.1,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: imageDataUrl } },
              ],
            },
          ],
        }),
      });
      if (resp.ok) {
        const data: any = await resp.json();
        const text = data?.choices?.[0]?.message?.content || '';
        const parsed = parseJsonPayload(text);
        if (parsed?.latex) {
          return {
            latex: String(parsed.latex).trim(),
            alternatives: Array.isArray(parsed.alternatives) ? parsed.alternatives.map(String) : [],
            provider: `OpenAI Vision (${model})`,
          };
        }
      }
    } else if (process.env.OLLAMA_URL) {
      const model = process.env.OLLAMA_VISION_MODEL || 'llama3.2-vision';
      const resp = await fetch(`${process.env.OLLAMA_URL.replace(/\/+$/, '')}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ model, prompt, images: [base64], stream: false }),
      });
      if (resp.ok) {
        const data: any = await resp.json();
        const parsed = parseJsonPayload(data?.response || '');
        if (parsed?.latex) {
          return {
            latex: String(parsed.latex).trim(),
            alternatives: Array.isArray(parsed.alternatives) ? parsed.alternatives.map(String) : [],
            provider: `Ollama Vision (${model})`,
          };
        }
      }
    } else if (process.env.MATHPIX_APP_ID && process.env.MATHPIX_APP_KEY) {
      const resp = await fetch('https://api.mathpix.com/v3/text', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          app_id: process.env.MATHPIX_APP_ID,
          app_key: process.env.MATHPIX_APP_KEY,
        },
        signal: controller.signal,
        body: JSON.stringify({ src: imageDataUrl, formats: ['latex_styled'] }),
      });
      if (resp.ok) {
        const data: any = await resp.json();
        if (data?.latex_styled) {
          return {
            latex: String(data.latex_styled).trim(),
            alternatives: [],
            provider: 'Mathpix OCR',
          };
        }
      }
    }
  } catch (err) {
    console.warn('[ink-to-math] Vision OCR fallback to offline engine:', (err as Error)?.message);
  } finally {
    clearTimeout(timer);
  }
  return null;
}

function getLanAddresses(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

async function bootstrap() {
  const nextApp = next({ dev, hostname: EXPLICIT_HOST || 'localhost', port: PORT });
  const handle = nextApp.getRequestHandler();
  await nextApp.prepare();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '150mb' }));

  // Health & network info (for Phone Companion QR code & Docker info)
  app.get('/api/server-info', (_req, res) => {
    res.json({
      ok: true,
      lanIps: getLanAddresses(),
      port: PORT,
      defaultMediaDir: DEFAULT_MEDIA_DIR,
      dataDir: DATA_DIR,
    });
  });

  // --- Auth Routes ---

  app.get('/api/auth/config', (_req, res) => {
    res.json({ signupsDisabled: areSignupsDisabled() });
  });

  app.post('/api/auth/register', (req, res) => {
    const { username, email, password, displayName, device } = req.body || {};
    if (!username || !email || !password || password.length < 4) {
      res.status(400).json({ error: 'Username, email, and password (min 4 chars) are required' });
      return;
    }

    const cleanUser = String(username).trim().toLowerCase();
    const cleanEmail = String(email).trim().toLowerCase();
    const cleanName = String(displayName || username).trim();
    const envAdmin = isEmailEnvAdmin(cleanEmail);

    if (areSignupsDisabled() && !envAdmin) {
      res.status(403).json({ error: 'New account signups are disabled by the administrator.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
      .get(cleanUser, cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'Username or email already exists' });
      return;
    }

    const userId = crypto.randomUUID();
    const color = randomColor();
    const now = Date.now();
    const passwordHash = hashPassword(password);

    db.prepare(
      'INSERT INTO users (id, username, email, display_name, password_hash, color, storage_dir, is_admin, is_banned, last_seen_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(userId, cleanUser, cleanEmail, cleanName, passwordHash, color, null, envAdmin ? 1 : 0, 0, now, now);

    const nbId = crypto.randomUUID();
    const shareCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const content = createDefaultNotebookContent(nbId, 'Physics & STEM Lecture Notes');
    db.prepare(
      'INSERT INTO notebooks (id, owner_id, title, share_code, share_role, content_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(nbId, userId, content.title, shareCode, 'editor', JSON.stringify(content), now, now);

    const token = createSession(userId, device || 'Web Browser');
    setAuthCookie(res, token);
    res.status(201).json({
      token,
      user: {
        id: userId,
        username: cleanUser,
        email: cleanEmail,
        displayName: cleanName,
        color,
        storageDir: DEFAULT_MEDIA_DIR,
        isAdmin: envAdmin,
        envAdmin,
      },
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password, device } = req.body || {};
    if (!identifier || !password) {
      res.status(400).json({ error: 'Username/email and password are required' });
      return;
    }
    const clean = String(identifier).trim().toLowerCase();
    const user = db
      .prepare('SELECT * FROM users WHERE username = ? OR email = ?')
      .get(clean, clean) as DbUser | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    if (user.is_banned) {
      res.status(403).json({ error: 'This account has been banned by an administrator.' });
      return;
    }

    touchUserLastSeen(user.id);
    const envAdmin = isEmailEnvAdmin(user.email);
    const isAdmin = Boolean(user.is_admin) || envAdmin;
    const token = createSession(user.id, device || 'Web Browser');
    setAuthCookie(res, token);
    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        displayName: user.display_name,
        color: user.color,
        storageDir: DEFAULT_MEDIA_DIR,
        isAdmin,
        envAdmin,
      },
    });
  });

  app.get('/api/auth/me', authMiddleware, (req: AuthedRequest, res) => {
    if (req.user!.isGuest) {
      res.json({ user: { ...req.user, storageDir: null }, sessions: [] });
      return;
    }
    const sessions = db
      .prepare('SELECT device, created_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC')
      .all(req.user!.id, Date.now());
    res.json({ user: { ...req.user, storageDir: DEFAULT_MEDIA_DIR }, sessions });
  });

  app.post('/api/presence/heartbeat', authMiddleware, (_req: AuthedRequest, res) => {
    res.json({ ok: true });
  });

  app.get('/api/public/share', (req, res) => {
    const nbId = typeof req.query.notebook === 'string' ? req.query.notebook.trim() : '';
    const code = typeof req.query.code === 'string' ? req.query.code.trim().toUpperCase() : '';
    if (!nbId && !code) {
      res.status(400).json({ error: 'Notebook ID or share code is required' });
      return;
    }
    const row = (nbId
      ? db
          .prepare(
            `SELECT n.id, n.title, n.share_code, n.share_role, u.display_name as owner_name
             FROM notebooks n JOIN users u ON u.id = n.owner_id WHERE n.id = ?`
          )
          .get(nbId)
      : db
          .prepare(
            `SELECT n.id, n.title, n.share_code, n.share_role, u.display_name as owner_name
             FROM notebooks n JOIN users u ON u.id = n.owner_id WHERE n.share_code = ?`
          )
          .get(code)) as
      | { id: string; title: string; share_code: string; share_role: string; owner_name: string }
      | undefined;

    if (!row || row.share_role === 'none') {
      res.status(403).json({ error: 'Guest access is disabled for this sheet' });
      return;
    }
    if (code && row.share_code !== code) {
      res.status(403).json({ error: 'Invalid share link code' });
      return;
    }
    res.json({
      notebookId: row.id,
      title: row.title,
      ownerName: row.owner_name,
      shareRole: row.share_role,
    });
  });

  app.post('/api/auth/guest', (req, res) => {
    const nbId = typeof req.body?.notebookId === 'string' ? req.body.notebookId.trim() : '';
    const code = typeof req.body?.shareCode === 'string' ? req.body.shareCode.trim().toUpperCase() : '';
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName : 'Guest';
    const device = typeof req.body?.device === 'string' ? req.body.device : 'Web Browser';
    if (!nbId && !code) {
      res.status(400).json({ error: 'Notebook ID or share code is required' });
      return;
    }
    const row = (nbId
      ? db.prepare('SELECT id, share_code, share_role FROM notebooks WHERE id = ?').get(nbId)
      : db.prepare('SELECT id, share_code, share_role FROM notebooks WHERE share_code = ?').get(code)) as
      | { id: string; share_code: string; share_role: string }
      | undefined;

    if (!row || row.share_role === 'none') {
      res.status(403).json({ error: 'Guest access is not enabled for this sheet' });
      return;
    }
    if (code && row.share_code !== code) {
      res.status(403).json({ error: 'Invalid share code' });
      return;
    }

    const session = createGuestSession(row.id, displayName, device);
    setAuthCookie(res, session.token, 60 * 60 * 24 * 7);
    res.json({
      token: session.token,
      notebookId: row.id,
      shareRole: row.share_role,
      user: {
        id: session.user.id,
        username: session.user.username,
        email: session.user.email,
        displayName: session.user.display_name,
        color: session.user.color,
        isGuest: true,
        guestNotebookId: row.id,
      },
    });
  });

  app.post('/api/auth/logout', authMiddleware, (req: AuthedRequest, res) => {
    if (req.token) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(req.token);
      db.prepare('DELETE FROM guest_sessions WHERE token = ?').run(req.token);
    }
    clearAuthCookie(res);
    res.json({ ok: true });
  });

  // --- Per-User Exact Session / Viewport Resume State ---

  app.get('/api/user/state', authMiddleware, (req: AuthedRequest, res) => {
    if (req.user!.isGuest) {
      res.json({ activeNotebookId: req.user!.guestNotebookId || null, notebooks: {} });
      return;
    }
    res.json(getUserViewState(req.user!.id));
  });

  const handleSaveUserState = (req: AuthedRequest, res: express.Response) => {
    if (req.user!.isGuest) {
      res.json({ ok: true });
      return;
    }
    saveUserViewState(req.user!.id, req.body || {});
    res.json({ ok: true });
  };

  app.post('/api/user/state', authMiddleware, handleSaveUserState);
  app.put('/api/user/state', authMiddleware, handleSaveUserState);

  // --- Per-User Customizable Keybinds ---

  app.get('/api/settings/keybinds', authMiddleware, (req: AuthedRequest, res) => {
    res.json({ keybinds: getUserKeybinds(req.user!.id) });
  });

  app.put('/api/settings/keybinds', authMiddleware, (req: AuthedRequest, res) => {
    const incoming = req.body?.keybinds;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      res.status(400).json({ error: 'keybinds object is required' });
      return;
    }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(incoming)) {
      if (typeof v === 'string') clean[k] = v.trim().slice(0, 32);
    }
    saveUserKeybinds(req.user!.id, clean);
    res.json({ ok: true, keybinds: clean });
  });

  // --- Docker-Managed Media Storage Settings (Read-Only) ---

  app.get('/api/settings/storage', authMiddleware, (req: AuthedRequest, res) => {
    const activeDir = resolveUserMediaDir(req.user!.id);
    const files = db
      .prepare(
        `SELECT id, category, original_filename, saved_filename, storage_dir, mime_type, size_bytes, created_at
         FROM media_files WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`
      )
      .all(req.user!.id);

    res.json({
      customStorageDir: '',
      defaultMediaDir: DEFAULT_MEDIA_DIR,
      activeDir,
      dockerManaged: true,
      files,
    });
  });

  app.patch('/api/settings/storage', authMiddleware, (_req: AuthedRequest, res) => {
    res.status(403).json({
      error: 'Media and model storage location is configured via Docker environment (MEDIA_STORAGE_DIR) only.',
    });
  });

  // --- Notebooks Routes ---

  app.get('/api/notebooks', authMiddleware, (req: AuthedRequest, res) => {
    if (req.user!.isGuest) {
      res.json({ notebooks: [] });
      return;
    }
    const userId = req.user!.id;
    const owned = db
      .prepare(
        `SELECT n.id, n.title, n.owner_id, u.display_name as owner_name, 'owner' as role, n.share_code, n.share_role, n.updated_at, n.content_json
         FROM notebooks n
         JOIN users u ON u.id = n.owner_id
         WHERE n.owner_id = ?`
      )
      .all(userId);

    const shared = db
      .prepare(
        `SELECT n.id, n.title, n.owner_id, u.display_name as owner_name, nc.role, n.share_code, n.share_role, n.updated_at, n.content_json
         FROM notebook_collaborators nc
         JOIN notebooks n ON n.id = nc.notebook_id
         JOIN users u ON u.id = n.owner_id
         WHERE nc.user_id = ?`
      )
      .all(userId);

    const all = [...owned, ...shared]
      .map((r: any) => {
        let template: string | undefined;
        let mode: string | undefined;
        let strokeCount = 0;
        let objectCount = 0;
        let pageCount = 1;
        try {
          const parsed = JSON.parse(r.content_json || '{}');
          template = parsed.template;
          mode = parsed.mode;
          strokeCount = Array.isArray(parsed.strokes) ? parsed.strokes.length : 0;
          objectCount = Array.isArray(parsed.objects) ? parsed.objects.length : 0;
          pageCount = typeof parsed.pageCount === 'number' ? parsed.pageCount : 1;
        } catch {}
        return {
          id: r.id,
          title: r.title,
          ownerId: r.owner_id,
          ownerName: r.owner_name,
          role: r.role,
          shareCode: r.share_code,
          shareRole: r.share_role,
          updatedAt: r.updated_at,
          template,
          mode,
          strokeCount,
          objectCount,
          pageCount,
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);

    res.json({ notebooks: all });
  });

  app.post('/api/notebooks', authMiddleware, (req: AuthedRequest, res) => {
    if (req.user!.isGuest) {
      res.status(403).json({ error: 'Guests cannot create notebooks. Please sign in.' });
      return;
    }
    const title = String(req.body?.title || 'Untitled Notebook').trim() || 'Untitled Notebook';
    const id = crypto.randomUUID();
    const shareCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const now = Date.now();
    const content = createDefaultNotebookContent(id, title);
    content.objects = [];
    if (req.body?.mode === 'paged' || req.body?.mode === 'infinite') {
      content.mode = req.body.mode;
    }
    if (typeof req.body?.template === 'string') {
      content.template = req.body.template;
    }
    if (typeof req.body?.pageSizePreset === 'string') {
      content.pageSizePreset = req.body.pageSizePreset;
    }
    if (Number.isFinite(req.body?.pageWidthIn) && Number(req.body.pageWidthIn) >= 2) {
      content.pageWidthIn = Number(req.body.pageWidthIn);
      content.pageWidth = Math.round(content.pageWidthIn * 96);
    }
    if (Number.isFinite(req.body?.pageHeightIn) && Number(req.body.pageHeightIn) >= 2) {
      content.pageHeightIn = Number(req.body.pageHeightIn);
      content.pageHeight = Math.round(content.pageHeightIn * 96);
    }

    db.prepare(
      'INSERT INTO notebooks (id, owner_id, title, share_code, share_role, content_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, req.user!.id, title, shareCode, 'editor', JSON.stringify(content), now, now);

    res.status(201).json({
      notebook: {
        id,
        title,
        ownerId: req.user!.id,
        ownerName: req.user!.displayName,
        role: 'owner',
        shareCode,
        shareRole: 'editor',
        updatedAt: now,
      },
      document: content,
    });
  });

  app.patch('/api/notebooks/:id', authMiddleware, (req: AuthedRequest, res) => {
    const nbId = String(req.params.id);
    const title = String(req.body?.title || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Document title is required' });
      return;
    }
    const nb = db.prepare('SELECT owner_id, content_json FROM notebooks WHERE id = ?').get(nbId) as
      | { owner_id: string; content_json: string }
      | undefined;
    if (!nb) {
      res.status(404).json({ error: 'Notebook not found' });
      return;
    }
    if (nb.owner_id !== req.user!.id && !req.user!.isAdmin) {
      res.status(403).json({ error: 'Only the owner or admin can rename this document' });
      return;
    }
    const now = Date.now();
    const doc = JSON.parse(nb.content_json);
    doc.title = title;
    doc.updatedAt = now;
    db.prepare('UPDATE notebooks SET title = ?, content_json = ?, updated_at = ? WHERE id = ?').run(
      title,
      JSON.stringify(doc),
      now,
      nbId
    );
    res.json({ ok: true, id: nbId, title, updatedAt: now });
  });

  app.get('/api/notebooks/:id', authMiddleware, (req: AuthedRequest, res) => {
    const nbId = String(req.params.id);
    const nb = db.prepare('SELECT * FROM notebooks WHERE id = ?').get(nbId) as any;
    if (!nb) {
      res.status(404).json({ error: 'Notebook not found' });
      return;
    }

    let role: 'owner' | 'editor' | 'commenter' | 'viewer' | null = null;
    if (req.user!.isGuest) {
      if (req.user!.guestNotebookId === nb.id && nb.share_role !== 'none') {
        role = nb.share_role;
      }
    } else if (req.user!.isAdmin || nb.owner_id === req.user!.id) {
      role = 'owner';
    } else {
      const collab = db
        .prepare('SELECT role FROM notebook_collaborators WHERE notebook_id = ? AND user_id = ?')
        .get(nb.id, req.user!.id) as { role: 'editor' | 'viewer' | 'commenter' } | undefined;
      if (collab) role = collab.role;
      else if (nb.share_role !== 'none') role = nb.share_role;
    }

    if (!role) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    res.json({
      role,
      shareCode: req.user!.isGuest ? '' : nb.share_code,
      shareRole: nb.share_role,
      document: JSON.parse(nb.content_json),
    });
  });

  app.delete('/api/notebooks/:id', authMiddleware, (req: AuthedRequest, res) => {
    const nbId = String(req.params.id);
    const nb = db.prepare('SELECT owner_id FROM notebooks WHERE id = ?').get(nbId) as
      | { owner_id: string }
      | undefined;
    if (!nb) {
      res.status(404).json({ error: 'Notebook not found' });
      return;
    }
    if (nb.owner_id !== req.user!.id && !req.user!.isAdmin) {
      res.status(403).json({ error: 'Only the owner or admin can delete this notebook' });
      return;
    }
    closeRoomSockets(nbId, 'Sheet deleted');
    db.prepare('DELETE FROM notebooks WHERE id = ?').run(nbId);
    res.json({ ok: true });
  });

  // HTTP fallback endpoint for queued canvas ops when WebSocket reconnects or flushes before unload
  app.post('/api/notebooks/:id/ops', authMiddleware, (req: AuthedRequest, res) => {
    const nbId = String(req.params.id);
    const rawOps = Array.isArray(req.body?.ops) ? req.body.ops : [];
    const nb = db.prepare('SELECT id, owner_id, share_role, content_json FROM notebooks WHERE id = ?').get(nbId) as
      | { id: string; owner_id: string; share_role: string; content_json: string }
      | undefined;
    if (!nb) {
      res.status(404).json({ error: 'Notebook not found' });
      return;
    }

    let role: 'owner' | 'editor' | 'commenter' | 'viewer' | null = null;
    if (req.user!.isGuest) {
      if (req.user!.guestNotebookId === nb.id && nb.share_role !== 'none') {
        role = nb.share_role as any;
      }
    } else if (req.user!.isAdmin || nb.owner_id === req.user!.id) {
      role = 'owner';
    } else {
      const collab = db
        .prepare('SELECT role FROM notebook_collaborators WHERE notebook_id = ? AND user_id = ?')
        .get(nb.id, req.user!.id) as { role: 'editor' | 'commenter' | 'viewer' } | undefined;
      if (collab) role = collab.role;
      else if (nb.share_role !== 'none') role = nb.share_role as any;
    }

    if (!role || role === 'viewer') {
      res.status(403).json({ error: 'Write access required' });
      return;
    }

    const ops: CollabOp[] = rawOps
      .map((entry: any) => (entry && typeof entry === 'object' && 'op' in entry ? entry.op : entry))
      .filter((op: any) => {
        if (!op || typeof op.kind !== 'string') return false;
        if (role === 'commenter') {
          return op.kind === 'upsert-comment' || op.kind === 'delete-comment';
        }
        return true;
      });

    if (ops.length === 0) {
      res.json({ ok: true, applied: 0 });
      return;
    }

    const updatedAt = Date.now();
    const doc = applyOpsToDoc(JSON.parse(nb.content_json), ops);
    doc.updatedAt = updatedAt;
    db.prepare('UPDATE notebooks SET title = ?, content_json = ?, updated_at = ? WHERE id = ?').run(
      doc.title || 'Untitled',
      JSON.stringify(doc),
      updatedAt,
      nbId
    );
    for (const op of ops) {
      broadcastNotebookOp(nbId, op);
    }
    res.json({ ok: true, applied: ops.length, updatedAt });
  });

  app.post('/api/notebooks/join', authMiddleware, (req: AuthedRequest, res) => {
    const code = String(req.body?.shareCode || '').trim().toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'Share code is required' });
      return;
    }
    const nb = db
      .prepare('SELECT id, title, owner_id, share_role FROM notebooks WHERE share_code = ?')
      .get(code) as { id: string; title: string; owner_id: string; share_role: string } | undefined;

    if (!nb || nb.share_role === 'none') {
      res.status(404).json({ error: 'Invalid or disabled share code' });
      return;
    }

    if (nb.owner_id !== req.user!.id) {
      db.prepare(
        'INSERT OR REPLACE INTO notebook_collaborators (notebook_id, user_id, role, added_at) VALUES (?, ?, ?, ?)'
      ).run(nb.id, req.user!.id, nb.share_role, Date.now());
    }

    res.json({ notebookId: nb.id, title: nb.title, role: nb.owner_id === req.user!.id ? 'owner' : nb.share_role });
  });

  app.patch('/api/notebooks/:id/share', authMiddleware, (req: AuthedRequest, res) => {
    const nbId = String(req.params.id);
    const nb = db.prepare('SELECT owner_id FROM notebooks WHERE id = ?').get(nbId) as
      | { owner_id: string }
      | undefined;
    if (!nb || nb.owner_id !== req.user!.id) {
      res.status(403).json({ error: 'Only the owner can change share settings' });
      return;
    }
    const shareRole = ['none', 'viewer', 'commenter', 'editor'].includes(req.body?.shareRole)
      ? req.body.shareRole
      : 'editor';
    db.prepare('UPDATE notebooks SET share_role = ? WHERE id = ?').run(shareRole, nbId);
    res.json({ ok: true, shareRole });
  });

  // Google-style per-user permissions (View / Comment / Edit)
  app.get('/api/notebooks/:id/collaborators', authMiddleware, (req: AuthedRequest, res) => {
    const nbId = String(req.params.id);
    const nb = db.prepare('SELECT owner_id FROM notebooks WHERE id = ?').get(nbId) as
      | { owner_id: string }
      | undefined;
    if (!nb) {
      res.status(404).json({ error: 'Notebook not found' });
      return;
    }
    const rows = db
      .prepare(
        `SELECT nc.user_id, nc.role, u.username, u.email, u.display_name, u.color
         FROM notebook_collaborators nc
         JOIN users u ON u.id = nc.user_id
         WHERE nc.notebook_id = ?
         ORDER BY nc.added_at DESC`
      )
      .all(nbId) as any[];

    res.json({
      collaborators: rows.map((r) => ({
        userId: r.user_id,
        username: r.username,
        email: r.email,
        displayName: r.display_name,
        color: r.color,
        role: r.role,
      })),
    });
  });

  app.post('/api/notebooks/:id/collaborators', authMiddleware, (req: AuthedRequest, res) => {
    const nbId = String(req.params.id);
    const nb = db.prepare('SELECT owner_id FROM notebooks WHERE id = ?').get(nbId) as
      | { owner_id: string }
      | undefined;
    if (!nb || nb.owner_id !== req.user!.id) {
      res.status(403).json({ error: 'Only the owner can manage people permissions' });
      return;
    }
    const identifier = String(req.body?.identifier || '').trim().toLowerCase();
    const role = ['viewer', 'commenter', 'editor'].includes(req.body?.role) ? req.body.role : 'viewer';
    if (!identifier) {
      res.status(400).json({ error: 'Username or email is required' });
      return;
    }

    const target = db
      .prepare('SELECT id, username, email, display_name, color FROM users WHERE username = ? OR email = ?')
      .get(identifier, identifier) as any;

    if (!target) {
      res.status(404).json({ error: `No account found for "${identifier}". They must create an account first.` });
      return;
    }
    if (target.id === nb.owner_id) {
      res.status(400).json({ error: 'That user is already the owner of this notebook.' });
      return;
    }

    db.prepare(
      'INSERT OR REPLACE INTO notebook_collaborators (notebook_id, user_id, role, added_at) VALUES (?, ?, ?, ?)'
    ).run(nbId, target.id, role, Date.now());

    res.status(201).json({
      collaborator: {
        userId: target.id,
        username: target.username,
        email: target.email,
        displayName: target.display_name,
        color: target.color,
        role,
      },
    });
  });

  app.delete('/api/notebooks/:id/collaborators/:userId', authMiddleware, (req: AuthedRequest, res) => {
    const nbId = String(req.params.id);
    const targetUserId = String(req.params.userId);
    const nb = db.prepare('SELECT owner_id FROM notebooks WHERE id = ?').get(nbId) as
      | { owner_id: string }
      | undefined;
    if (!nb || nb.owner_id !== req.user!.id) {
      res.status(403).json({ error: 'Only the owner can remove collaborators' });
      return;
    }
    db.prepare('DELETE FROM notebook_collaborators WHERE notebook_id = ? AND user_id = ?').run(nbId, targetUserId);
    res.json({ ok: true });
  });

  // --- Original-Filename Media, Video, Model & File Uploads ---

  app.post('/api/uploads', authMiddleware, (req: AuthedRequest, res) => {
    const { dataUrl, filename, notebookId, autoInsert, category: requestedCat } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
      res.status(400).json({ error: 'Valid dataUrl is required' });
      return;
    }

    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      res.status(400).json({ error: 'Invalid base64 data URL' });
      return;
    }

    const mimeType = match[1] || 'application/octet-stream';
    const buffer = Buffer.from(match[2], 'base64');

    const category: 'image' | 'video' | 'model' | 'file' =
      requestedCat ||
      (mimeType.startsWith('image/')
        ? 'image'
        : mimeType.startsWith('video/')
          ? 'video'
          : 'file');

    const fallbackExt = mimeType.split('/')[1]?.split('+')[0]?.replace('jpeg', 'jpg') || 'bin';
    const rawOriginal = String(filename || `${category}-${Date.now()}.${fallbackExt}`);
    const sanitized = sanitizeFilename(rawOriginal, fallbackExt);

    const targetDir = resolveUserMediaDir(req.user!.id);
    const savedFilename = ensureUniqueFilename(targetDir, sanitized);
    const fullPath = path.join(targetDir, savedFilename);
    fs.writeFileSync(fullPath, buffer);

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO media_files (id, user_id, notebook_id, category, original_filename, saved_filename, storage_dir, mime_type, size_bytes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      notebookId || null,
      category,
      rawOriginal,
      savedFilename,
      targetDir,
      mimeType,
      buffer.length,
      Date.now()
    );

    const url = `/api/media/${id}/${encodeURIComponent(savedFilename)}`;

    if (autoInsert && notebookId) {
      const nb = db.prepare('SELECT content_json FROM notebooks WHERE id = ?').get(notebookId) as
        | { content_json: string }
        | undefined;
      if (nb) {
        const doc = JSON.parse(nb.content_json);
        const baseObj = {
          id: `${category}-${crypto.randomUUID().slice(0, 8)}`,
          layerId: doc.layers?.[0]?.id || 'layer-bg',
          x: 120 + Math.round(Math.random() * 60),
          y: 120 + Math.round(Math.random() * 60),
          src: url,
          originalFilename: savedFilename,
          storagePath: fullPath,
          createdBy: req.user!.id,
        };
        const newObj =
          category === 'video'
            ? { ...baseObj, type: 'video', width: 480, height: 300, mimeType }
            : category === 'image'
              ? { ...baseObj, type: 'image', width: 480, height: 360, alt: savedFilename }
              : { ...baseObj, type: 'file', width: 320, height: 84, mimeType, sizeBytes: buffer.length };

        doc.objects = [...(doc.objects || []), newObj];
        doc.updatedAt = Date.now();
        db.prepare('UPDATE notebooks SET content_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(doc),
          doc.updatedAt,
          notebookId
        );
        broadcastObjectInserted(notebookId, newObj);
      }
    }

    res.status(201).json({
      id,
      url,
      originalFilename: rawOriginal,
      savedFilename,
      storagePath: fullPath,
      mimeType,
      category,
      sizeBytes: buffer.length,
    });
  });

  // Save a runnable simulation model file to the user's chosen storage folder with its original filename
  app.post('/api/models/save', authMiddleware, (req: AuthedRequest, res) => {
    const { filename, modelData, notebookId } = req.body || {};
    if (!modelData) {
      res.status(400).json({ error: 'modelData is required' });
      return;
    }
    const rawName = String(filename || 'simulation-model.axiom-model.json');
    const sanitized = sanitizeFilename(rawName.endsWith('.json') ? rawName : `${rawName}.json`, 'json');
    const targetDir = resolveUserMediaDir(req.user!.id);
    const savedFilename = ensureUniqueFilename(targetDir, sanitized);
    const fullPath = path.join(targetDir, savedFilename);
    const content = JSON.stringify(modelData, null, 2);
    fs.writeFileSync(fullPath, content, 'utf-8');

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO media_files (id, user_id, notebook_id, category, original_filename, saved_filename, storage_dir, mime_type, size_bytes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      notebookId || null,
      'model',
      rawName,
      savedFilename,
      targetDir,
      'application/json',
      Buffer.byteLength(content, 'utf-8'),
      Date.now()
    );

    res.status(201).json({
      id,
      url: `/api/media/${id}/${encodeURIComponent(savedFilename)}`,
      savedFilename,
      storagePath: fullPath,
    });
  });

  // Stream saved media/video/model/file with HTTP Range support (for smooth video playback)
  app.get('/api/media/:id/:filename', (req, res) => {
    const row = db
      .prepare('SELECT storage_dir, saved_filename, mime_type FROM media_files WHERE id = ?')
      .get(String(req.params.id)) as { storage_dir: string; saved_filename: string; mime_type: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    const filePath = path.join(row.storage_dir, row.saved_filename);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File missing on disk' });
      return;
    }

    const stat = fs.statSync(filePath);
    const range = req.headers.range;

    const pipeFile = (stream: fs.ReadStream) => {
      stream.on('error', (err) => {
        console.error('[media stream error]', err);
        if (!res.headersSent) res.status(500).end();
        else res.destroy();
      });
      stream.pipe(res);
    };

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = Math.max(0, parseInt(parts[0], 10) || 0);
      const end = parts[1] ? Math.min(stat.size - 1, parseInt(parts[1], 10)) : stat.size - 1;
      if (start >= stat.size || end < start) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': row.mime_type,
      });
      pipeFile(fs.createReadStream(filePath, { start, end }));
    } else {
      res.writeHead(200, {
        'Content-Length': stat.size,
        'Content-Type': row.mime_type,
        'Content-Disposition': `inline; filename="${encodeURIComponent(row.saved_filename)}"`,
      });
      pipeFile(fs.createReadStream(filePath));
    }
  });

  // --- Administrator Console Routes ---

  app.get('/api/admin/overview', adminMiddleware, (_req: AuthedRequest, res) => {
    const now = Date.now();
    const ONLINE_WINDOW_MS = 65_000;
    const wsClients = getActiveWsClients();
    const wsByUser = new Map<
      string,
      {
        devices: Set<string>;
        sheets: Map<string, string>;
        isGuest: boolean;
        displayName: string;
        username: string;
        email: string;
        color: string;
        isAdmin: boolean;
        envAdmin: boolean;
      }
    >();

    const nbTitleRows = db.prepare('SELECT id, title FROM notebooks').all() as { id: string; title: string }[];
    const nbTitleMap = new Map(nbTitleRows.map((r) => [r.id, r.title]));

    for (const c of wsClients) {
      let entry = wsByUser.get(c.userId);
      if (!entry) {
        entry = {
          devices: new Set(),
          sheets: new Map(),
          isGuest: c.isGuest,
          displayName: c.displayName,
          username: c.username,
          email: c.email,
          color: c.color,
          isAdmin: c.isAdmin,
          envAdmin: c.envAdmin,
        };
        wsByUser.set(c.userId, entry);
      }
      if (c.device) entry.devices.add(c.device);
      if (c.notebookId) entry.sheets.set(c.notebookId, nbTitleMap.get(c.notebookId) || 'Untitled Sheet');
    }

    const userRows = db
      .prepare(
        `SELECT u.id, u.username, u.email, u.display_name, u.color, u.is_admin, u.is_banned, u.last_seen_at, u.created_at,
                (SELECT COUNT(*) FROM notebooks n WHERE n.owner_id = u.id) as sheet_count
         FROM users u
         ORDER BY u.created_at DESC`
      )
      .all() as any[];

    const sessionDeviceRows = db
      .prepare('SELECT user_id, device FROM sessions WHERE expires_at > ? ORDER BY created_at DESC')
      .all(now) as { user_id: string; device: string }[];
    const latestDeviceMap = new Map<string, string>();
    for (const s of sessionDeviceRows) {
      if (!latestDeviceMap.has(s.user_id)) latestDeviceMap.set(s.user_id, s.device);
    }

    const onlineUsers: any[] = [];
    const users = userRows.map((u) => {
      const envAdmin = isEmailEnvAdmin(u.email);
      const isAdmin = Boolean(u.is_admin) || envAdmin;
      const isBanned = Boolean(u.is_banned);
      const wsInfo = wsByUser.get(u.id);
      const lastSeenAt = Number(u.last_seen_at || 0);
      const isOnline = !isBanned && (Boolean(wsInfo) || (lastSeenAt > 0 && now - lastSeenAt < ONLINE_WINDOW_MS));

      if (isOnline) {
        const devices = wsInfo ? Array.from(wsInfo.devices) : [latestDeviceMap.get(u.id) || 'Web'];
        const sheets = wsInfo
          ? Array.from(wsInfo.sheets.entries()).map(([notebookId, title]) => ({ notebookId, title }))
          : [];
        onlineUsers.push({
          userId: u.id,
          username: u.username,
          email: u.email,
          displayName: u.display_name,
          color: u.color,
          isAdmin,
          envAdmin,
          isGuest: false,
          devices,
          sheets,
          lastSeenAt: wsInfo ? now : lastSeenAt,
        });
      }

      return {
        id: u.id,
        username: u.username,
        email: u.email,
        displayName: u.display_name,
        color: u.color,
        isAdmin,
        envAdmin,
        isBanned,
        isOnline,
        createdAt: u.created_at,
        lastSeenAt,
        sheetCount: Number(u.sheet_count || 0),
      };
    });

    // Also include active guests connected via WebSocket
    for (const [uid, info] of wsByUser.entries()) {
      if (!info.isGuest) continue;
      onlineUsers.push({
        userId: uid,
        username: 'guest',
        email: '(guest viewer)',
        displayName: info.displayName,
        color: info.color,
        isAdmin: false,
        envAdmin: false,
        isGuest: true,
        devices: Array.from(info.devices),
        sheets: Array.from(info.sheets.entries()).map(([notebookId, title]) => ({ notebookId, title })),
        lastSeenAt: now,
      });
    }

    const nbRows = db
      .prepare(
        `SELECT n.id, n.title, n.owner_id, n.share_code, n.share_role, n.updated_at, n.content_json,
                u.username as owner_username, u.email as owner_email, u.display_name as owner_display_name
         FROM notebooks n
         JOIN users u ON u.id = n.owner_id
         ORDER BY n.updated_at DESC`
      )
      .all() as any[];

    const notebooks = nbRows.map((n) => {
      let strokeCount = 0;
      let objectCount = 0;
      try {
        const parsed = JSON.parse(n.content_json);
        strokeCount = Array.isArray(parsed.strokes) ? parsed.strokes.length : 0;
        objectCount = Array.isArray(parsed.objects) ? parsed.objects.length : 0;
      } catch {}
      return {
        id: n.id,
        title: n.title,
        ownerId: n.owner_id,
        ownerUsername: n.owner_username,
        ownerEmail: n.owner_email,
        ownerDisplayName: n.owner_display_name,
        shareCode: n.share_code,
        shareRole: n.share_role,
        updatedAt: n.updated_at,
        strokeCount,
        objectCount,
      };
    });

    res.json({
      adminEmailConfig: getAdminEmailConfig(),
      signupsDisabled: areSignupsDisabled(),
      defaultMediaDir: DEFAULT_MEDIA_DIR,
      onlineUsers,
      users,
      notebooks,
    });
  });

  app.patch('/api/admin/settings', adminMiddleware, (req: AuthedRequest, res) => {
    if (typeof req.body?.signupsDisabled === 'boolean') {
      setSignupsDisabled(req.body.signupsDisabled);
    }
    res.json({
      ok: true,
      signupsDisabled: areSignupsDisabled(),
    });
  });

  app.patch('/api/admin/users/:id', adminMiddleware, (req: AuthedRequest, res) => {
    const targetId = String(req.params.id);
    const target = db.prepare('SELECT id, email, is_admin, is_banned FROM users WHERE id = ?').get(targetId) as
      | { id: string; email: string; is_admin: number; is_banned: number }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    if (typeof req.body?.isBanned === 'boolean') {
      if (targetId === req.user!.id && req.body.isBanned) {
        res.status(400).json({ error: 'You cannot ban your own administrator account.' });
        return;
      }
      if (isEmailEnvAdmin(target.email) && req.body.isBanned) {
        res.status(400).json({ error: 'Cannot ban an account configured in Docker ADMIN_EMAIL.' });
        return;
      }
      db.prepare('UPDATE users SET is_banned = ? WHERE id = ?').run(req.body.isBanned ? 1 : 0, targetId);
      if (req.body.isBanned) {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
        disconnectUserSockets(targetId, 'Account banned by administrator');
      }
    }

    if (typeof req.body?.isAdmin === 'boolean') {
      if (isEmailEnvAdmin(target.email) && !req.body.isAdmin) {
        res.status(400).json({ error: 'Docker ADMIN_EMAIL privileges cannot be revoked from the UI.' });
        return;
      }
      if (targetId === req.user!.id && !req.body.isAdmin) {
        res.status(400).json({ error: 'You cannot remove your own admin privileges.' });
        return;
      }
      db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(req.body.isAdmin ? 1 : 0, targetId);
    }

    const updated = db.prepare('SELECT is_admin, is_banned FROM users WHERE id = ?').get(targetId) as {
      is_admin: number;
      is_banned: number;
    };
    const envAdmin = isEmailEnvAdmin(target.email);
    res.json({
      ok: true,
      isAdmin: Boolean(updated.is_admin) || envAdmin,
      envAdmin,
      isBanned: Boolean(updated.is_banned),
    });
  });

  app.post('/api/admin/notebooks/:id/copy', adminMiddleware, (req: AuthedRequest, res) => {
    const srcId = String(req.params.id);
    const src = db.prepare('SELECT id, title, content_json FROM notebooks WHERE id = ?').get(srcId) as
      | { id: string; title: string; content_json: string }
      | undefined;
    if (!src) {
      res.status(404).json({ error: 'Source sheet not found' });
      return;
    }

    const newId = crypto.randomUUID();
    const newCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const now = Date.now();
    const copyTitle = `${src.title} (Copy)`;
    let parsedContent: any;
    try {
      parsedContent = JSON.parse(src.content_json);
    } catch {
      parsedContent = createDefaultNotebookContent(newId, copyTitle);
    }
    parsedContent.id = newId;
    parsedContent.title = copyTitle;
    parsedContent.createdAt = now;
    parsedContent.updatedAt = now;

    db.prepare(
      'INSERT INTO notebooks (id, owner_id, title, share_code, share_role, content_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(newId, req.user!.id, copyTitle, newCode, 'editor', JSON.stringify(parsedContent), now, now);

    res.status(201).json({
      ok: true,
      notebook: {
        id: newId,
        title: copyTitle,
        ownerId: req.user!.id,
        ownerName: req.user!.displayName,
        role: 'owner',
        shareCode: newCode,
        shareRole: 'editor',
        updatedAt: now,
      },
    });
  });

  app.delete('/api/admin/notebooks/:id', adminMiddleware, (req: AuthedRequest, res) => {
    const nbId = String(req.params.id);
    const exists = db.prepare('SELECT id FROM notebooks WHERE id = ?').get(nbId);
    if (!exists) {
      res.status(404).json({ error: 'Sheet not found' });
      return;
    }
    closeRoomSockets(nbId, 'Sheet deleted by administrator');
    db.prepare('DELETE FROM notebooks WHERE id = ?').run(nbId);
    res.json({ ok: true });
  });

  // --- Desmos 2D, 3D & Scientific Import Helper ---

  app.post('/api/desmos/fetch', authMiddleware, async (req: AuthedRequest, res) => {
    const rawInput = String(req.body?.url || '').trim();
    const preferredDim =
      req.body?.dimension === '3d'
        ? '3d'
        : req.body?.dimension === 'scientific'
          ? 'scientific'
          : req.body?.dimension === '2d'
            ? '2d'
            : undefined;

    // Allow pasting either a Desmos URL or an <iframe src="..."> snippet
    let candidateUrl = rawInput;
    const iframeMatch = rawInput.match(/src=["']([^"']+)["']/i);
    if (iframeMatch) candidateUrl = iframeMatch[1];

    if (!candidateUrl) {
      const dim: '2d' | '3d' | 'scientific' =
        preferredDim === '3d' || preferredDim === 'scientific' ? preferredDim : '2d';
      const blankUrl =
        dim === '3d'
          ? 'https://www.desmos.com/3d'
          : dim === 'scientific'
            ? 'https://www.desmos.com/scientific'
            : 'https://www.desmos.com/calculator';
      const blankTitle =
        dim === '3d'
          ? 'Desmos 3D Calculator'
          : dim === 'scientific'
            ? 'Desmos Scientific Calculator'
            : 'Desmos 2D Graphing Calculator';
      res.json({
        dimension: dim,
        title: blankTitle,
        url: blankUrl,
        embedUrl: blankUrl,
        extractedExpressions: [],
      });
      return;
    }

    if (!/^https?:\/\//i.test(candidateUrl)) {
      candidateUrl = 'https://' + candidateUrl;
    }

    let parsed: URL;
    try {
      parsed = new URL(candidateUrl);
    } catch {
      res.status(400).json({
        error:
          'Invalid URL. Paste a Desmos 2D, 3D, or Scientific link (e.g. https://www.desmos.com/calculator/..., /3d/..., or /scientific).',
      });
      return;
    }

    const host = parsed.hostname.toLowerCase();
    if (host !== 'desmos.com' && host !== 'www.desmos.com') {
      res.status(400).json({ error: 'Only desmos.com URLs are supported for Desmos import.' });
      return;
    }

    const isSci = parsed.pathname.startsWith('/scientific') || preferredDim === 'scientific';
    const is3d = !isSci && (parsed.pathname.startsWith('/3d') || preferredDim === '3d');
    const dimension: '2d' | '3d' | 'scientific' = isSci ? 'scientific' : is3d ? '3d' : '2d';
    const cleanPath =
      parsed.pathname.replace(/\/+$/, '') ||
      (dimension === 'scientific' ? '/scientific' : dimension === '3d' ? '/3d' : '/calculator');
    const canonicalUrl = `https://www.desmos.com${cleanPath}`;
    // Omit ?embed so the Desmos equation sidebar stays editable and collapsible (<< toggle)
    const embedUrl = canonicalUrl;

    let title =
      dimension === 'scientific'
        ? 'Desmos Scientific Calculator'
        : dimension === '3d'
          ? 'Desmos 3D Graph'
          : 'Desmos 2D Graph';
    const extractedExpressions: string[] = [];
    let thumbUrl: string | undefined;
    let xRange: [number, number] | undefined;
    let yRange: [number, number] | undefined;

    // If URL has a saved graph hash (e.g. /calculator/abc123 or /3d/abc123), fetch its JSON state
    const hasHash = /^\/(calculator|3d)\/[a-zA-Z0-9_-]+$/.test(cleanPath);
    if (hasHash) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const resp = await fetch(canonicalUrl, {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (resp.ok) {
          const ct = resp.headers.get('content-type') || '';
          if (ct.includes('application/json')) {
            const data: any = await resp.json();
            if (data?.title) title = String(data.title);
            if (typeof data?.thumbUrl === 'string' && /^https:\/\//i.test(data.thumbUrl)) {
              try {
                const thumbParsed = new URL(data.thumbUrl);
                const thost = thumbParsed.hostname.toLowerCase();
                if (thost === 'desmos.com' || thost.endsWith('.desmos.com')) {
                  thumbUrl = `/api/desmos/thumb?url=${encodeURIComponent(data.thumbUrl)}`;
                }
              } catch {
                // Ignore invalid thumbUrl
              }
            }
            const vp = data?.state?.graph?.viewport;
            if (
              vp &&
              typeof vp.xmin === 'number' &&
              typeof vp.xmax === 'number' &&
              typeof vp.ymin === 'number' &&
              typeof vp.ymax === 'number'
            ) {
              xRange = [vp.xmin, vp.xmax];
              yRange = [vp.ymin, vp.ymax];
            }
            const list = data?.state?.expressions?.list;
            if (Array.isArray(list)) {
              for (const item of list) {
                if (typeof item?.latex === 'string' && item.latex.trim()) {
                  extractedExpressions.push(item.latex.trim());
                }
              }
            }
          }
        }
      } catch {
        // Fallback gracefully to embed without extracted expressions
      }
    }

    res.json({
      dimension,
      title,
      url: canonicalUrl,
      embedUrl,
      extractedExpressions,
      thumbUrl,
      xRange,
      yRange,
    });
  });

  // Same-origin thumbnail proxy for saved Desmos graphs so canvas/PDF export is never CORS-tainted
  app.get('/api/desmos/thumb', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid thumbnail URL' });
      return;
    }
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== 'https:' || (host !== 'desmos.com' && !host.endsWith('.desmos.com'))) {
      res.status(400).json({ error: 'Only HTTPS desmos.com thumbnail URLs are allowed' });
      return;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const upstream = await fetch(parsed.toString(), { signal: controller.signal });
      clearTimeout(timer);
      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }
      const ct = upstream.headers.get('content-type') || 'image/png';
      if (!ct.startsWith('image/')) {
        res.status(400).end();
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    } catch {
      res.status(502).end();
    }
  });

  // --- Handwritten Ink-to-LaTeX Hybrid Recognition ---
  app.post('/api/ink-to-math', authMiddleware, async (req: AuthedRequest, res) => {
    const { imageDataUrl, strokes } = req.body || {};
    const strokeArr = Array.isArray(strokes) ? strokes : [];
    const offline = recognizeInkStrokesOffline(strokeArr);
    const configuredAiProvider = getConfiguredVisionProvider();

    if (typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/') && configuredAiProvider) {
      const vision = await tryVisionOcr(imageDataUrl);
      if (vision) {
        const mergedCandidates = [
          { label: `${vision.provider} Match`, latex: vision.latex, score: 0.99 },
          ...vision.alternatives.map((alt, idx) => ({
            label: `Vision Alternative ${idx + 1}`,
            latex: alt,
            score: 0.94 - idx * 0.03,
          })),
          ...offline.candidates,
        ];
        const deduped: { label: string; latex: string; score: number }[] = [];
        for (const c of mergedCandidates) {
          if (!c.latex) continue;
          if (!deduped.some((d) => d.latex.replace(/\s+/g, '') === c.latex.replace(/\s+/g, ''))) {
            deduped.push(c);
          }
        }
        res.json({
          latex: vision.latex,
          candidates: deduped.slice(0, 6),
          provider: vision.provider,
          configuredAiProvider,
        });
        return;
      }
    }

    res.json({
      latex: offline.latex,
      candidates: offline.candidates,
      provider: offline.provider,
      configuredAiProvider,
    });
  });

  // Hand off all other requests to Next.js App Router
  app.all('/{*splat}', (req, res, nextFn) => {
    Promise.resolve(handle(req, res)).catch(nextFn);
  });

  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[express] request error:', err);
    if (res.headersSent) return;
    if (req.path.startsWith('/api/')) {
      res.status(500).json({ error: err?.message || 'Internal server error' });
    } else {
      res.status(500).send('Internal server error');
    }
  });

  const server = http.createServer(app);
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  setupWebSocket(server);

  const onListening = () => {
    console.log(`AxiomBoard (Next.js + WebSocket) running on http://localhost:${PORT}`);
    console.log(`SQLite Data Dir: ${DATA_DIR}`);
    console.log(`Default Media Storage Dir: ${DEFAULT_MEDIA_DIR}`);
    const lans = getLanAddresses();
    if (lans.length > 0) {
      console.log(`LAN Access (for Phone Companion): http://${lans[0]}:${PORT}`);
    }
  };

  if (EXPLICIT_HOST) {
    server.listen(PORT, EXPLICIT_HOST, onListening);
  } else {
    // Dual-stack listener accepts both IPv6 ::1 (Windows default localhost) and IPv4 127.0.0.1 / LAN
    const onDualStackError = (err: NodeJS.ErrnoException) => {
      if (err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL' || err.code === 'EINVAL') {
        server.listen(PORT, '0.0.0.0', onListening);
      } else {
        throw err;
      }
    };
    server.once('error', onDualStackError);
    server.listen({ port: PORT, host: '::', ipv6Only: false }, () => {
      server.removeListener('error', onDualStackError);
      onListening();
    });
  }
}

bootstrap().catch((err) => {
  console.error('Failed to start AxiomBoard server:', err);
  process.exit(1);
});
