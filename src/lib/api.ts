import type {
  AdminOverviewResponse,
  CollaboratorAccessEntry,
  CollaboratorRole,
  NotebookDocument,
  NotebookSummary,
  ShareLinkRole,
  UserProfile,
} from '../types/canvas';

const TOKEN_KEY = 'axiomboard_token';
const TOKEN_MAX_AGE_SEC = 60 * 60 * 24 * 90;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function readTokenCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    if (part.slice(0, idx).trim() === TOKEN_KEY) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim()) || null;
      } catch {
        return part.slice(idx + 1).trim() || null;
      }
    }
  }
  return null;
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const fromLs = localStorage.getItem(TOKEN_KEY);
    if (fromLs) return fromLs;
  } catch {}
  const fromCookie = readTokenCookie();
  if (fromCookie) {
    try {
      localStorage.setItem(TOKEN_KEY, fromCookie);
    } catch {}
  }
  return fromCookie;
}

export function setStoredToken(token: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
  if (typeof document !== 'undefined') {
    if (token) {
      document.cookie = `${TOKEN_KEY}=${encodeURIComponent(token)}; Path=/; Max-Age=${TOKEN_MAX_AGE_SEC}; SameSite=Lax`;
    } else {
      document.cookie = `${TOKEN_KEY}=; Path=/; Max-Age=0; SameSite=Lax`;
    }
  }
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua)) return 'Tablet';
  if (/iPhone|Android|Mobile/i.test(ua)) return 'Phone';
  if (/Mac/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'Windows PC';
  return 'Web';
}

async function request<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(path, { ...opts, headers, credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export interface UserNotebookViewState {
  centerX: number;
  centerY: number;
  zoom: number;
  activeLayerId?: string;
  activeTool?: string;
  color?: string;
  size?: number;
  opacity?: number;
  updatedAt?: number;
}

export interface UserWorkspaceState {
  activeNotebookId: string | null;
  notebooks: Record<string, UserNotebookViewState>;
}

export function sendUserStateBeacon(payload: { activeNotebookId?: string; notebookId?: string } & Partial<UserNotebookViewState>) {
  if (typeof navigator === 'undefined' || !navigator.sendBeacon) return;
  const token = getStoredToken();
  if (!token) return;
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  navigator.sendBeacon(`/api/user/state?token=${encodeURIComponent(token)}`, blob);
}

export interface StorageSettingsResponse {
  customStorageDir: string;
  defaultMediaDir: string;
  activeDir: string;
  files: {
    id: string;
    category: string;
    original_filename: string;
    saved_filename: string;
    storage_dir: string;
    mime_type: string;
    size_bytes: number;
    created_at: number;
  }[];
}

export const api = {
  getServerInfo: () =>
    request<{ ok: boolean; lanIps: string[]; port: number; defaultMediaDir: string; dataDir: string }>(
      '/api/server-info'
    ),

  getAuthConfig: () => request<{ signupsDisabled: boolean }>('/api/auth/config'),

  presenceHeartbeat: () => request<{ ok: boolean }>('/api/presence/heartbeat', { method: 'POST' }),

  register: (payload: { username: string; email: string; password: string; displayName?: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ ...payload, device: detectDeviceLabel() }),
    }),

  login: (payload: { identifier: string; password: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ ...payload, device: detectDeviceLabel() }),
    }),

  me: () =>
    request<{ user: UserProfile; sessions: { device: string; created_at: number }[] }>('/api/auth/me'),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  inspectPublicShare: (notebookId?: string, shareCode?: string) => {
    const qs = new URLSearchParams();
    if (notebookId) qs.set('notebook', notebookId);
    if (shareCode) qs.set('code', shareCode);
    return request<{
      notebookId: string;
      title: string;
      ownerName: string;
      shareRole: ShareLinkRole;
    }>(`/api/public/share?${qs.toString()}`);
  },

  joinAsGuest: (payload: { notebookId?: string; shareCode?: string; displayName?: string }) =>
    request<{ token: string; user: UserProfile; notebookId: string; shareRole: ShareLinkRole }>(
      '/api/auth/guest',
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, device: detectDeviceLabel() }),
      }
    ),

  getUserState: () => request<UserWorkspaceState>('/api/user/state'),

  saveUserState: (payload: { activeNotebookId?: string; notebookId?: string } & Partial<UserNotebookViewState>) =>
    request<{ ok: boolean }>('/api/user/state', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getStorageSettings: () => request<StorageSettingsResponse>('/api/settings/storage'),

  updateStorageSettings: (storageDir: string) =>
    request<{ ok: boolean; customStorageDir: string; activeDir: string }>('/api/settings/storage', {
      method: 'PATCH',
      body: JSON.stringify({ storageDir }),
    }),

  getKeybinds: () =>
    request<{ keybinds: Record<string, string> | null }>('/api/settings/keybinds'),

  updateKeybinds: (keybinds: Record<string, string>) =>
    request<{ ok: boolean; keybinds: Record<string, string> }>('/api/settings/keybinds', {
      method: 'PUT',
      body: JSON.stringify({ keybinds }),
    }),

  listNotebooks: () => request<{ notebooks: NotebookSummary[] }>('/api/notebooks'),

  createNotebook: (
    title: string,
    options?: {
      mode?: 'infinite' | 'paged';
      template?: string;
      pageSizePreset?: string;
      pageWidthIn?: number;
      pageHeightIn?: number;
    }
  ) =>
    request<{ notebook: NotebookSummary; document: NotebookDocument }>('/api/notebooks', {
      method: 'POST',
      body: JSON.stringify({ title, ...options }),
    }),

  renameNotebook: (id: string, title: string) =>
    request<{ ok: boolean; id: string; title: string; updatedAt: number }>(`/api/notebooks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }),

  getNotebook: (id: string, opts?: { metaOnly?: boolean }) =>
    request<{
      role: CollaboratorRole;
      shareCode: string;
      shareRole: ShareLinkRole;
      rev?: number;
      document?: NotebookDocument;
    }>(`/api/notebooks/${id}${opts?.metaOnly ? '?metaOnly=1' : ''}`),

  deleteNotebook: (id: string) => request<{ ok: boolean }>(`/api/notebooks/${id}`, { method: 'DELETE' }),

  joinNotebook: (shareCode: string) =>
    request<{ notebookId: string; title: string; role: string }>('/api/notebooks/join', {
      method: 'POST',
      body: JSON.stringify({ shareCode }),
    }),

  updateShareRole: (id: string, shareRole: ShareLinkRole) =>
    request<{ ok: boolean; shareRole: ShareLinkRole }>(`/api/notebooks/${id}/share`, {
      method: 'PATCH',
      body: JSON.stringify({ shareRole }),
    }),

  listCollaborators: (id: string) =>
    request<{ collaborators: CollaboratorAccessEntry[] }>(`/api/notebooks/${id}/collaborators`),

  upsertCollaborator: (id: string, identifier: string, role: 'viewer' | 'commenter' | 'editor') =>
    request<{ collaborator: CollaboratorAccessEntry }>(`/api/notebooks/${id}/collaborators`, {
      method: 'POST',
      body: JSON.stringify({ identifier, role }),
    }),

  removeCollaborator: (id: string, userId: string) =>
    request<{ ok: boolean }>(`/api/notebooks/${id}/collaborators/${userId}`, {
      method: 'DELETE',
    }),

  uploadMedia: (payload: {
    dataUrl: string;
    filename: string;
    notebookId?: string;
    autoInsert?: boolean;
    category?: 'image' | 'video' | 'model' | 'file';
  }) =>
    request<{
      id: string;
      url: string;
      originalFilename: string;
      savedFilename: string;
      storagePath: string;
      mimeType: string;
      category: 'image' | 'video' | 'model' | 'file';
      sizeBytes: number;
    }>('/api/uploads', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveModelFile: (payload: { filename: string; modelData: unknown; notebookId?: string }) =>
    request<{ id: string; url: string; savedFilename: string; storagePath: string }>('/api/models/save', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  fetchDesmos: (url: string, dimension?: '2d' | '3d' | 'scientific') =>
    request<{
      dimension: '2d' | '3d' | 'scientific';
      title: string;
      url: string;
      embedUrl: string;
      extractedExpressions: string[];
      thumbUrl?: string;
      xRange?: [number, number];
      yRange?: [number, number];
    }>('/api/desmos/fetch', {
      method: 'POST',
      body: JSON.stringify({ url, dimension }),
    }),

  recognizeInkToMath: (payload: {
    imageDataUrl?: string;
    strokes: { points: { x: number; y: number }[] }[];
  }) =>
    request<{
      latex: string;
      candidates: { label: string; latex: string; score: number }[];
      provider: string;
      configuredAiProvider: string | null;
    }>('/api/ink-to-math', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // --- Admin Console Endpoints ---

  adminOverview: () => request<AdminOverviewResponse>('/api/admin/overview'),

  adminUpdateSettings: (payload: { signupsDisabled: boolean }) =>
    request<{ ok: boolean; signupsDisabled: boolean }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminUpdateUser: (userId: string, payload: { isAdmin?: boolean; isBanned?: boolean }) =>
    request<{ ok: boolean; isAdmin: boolean; envAdmin: boolean; isBanned: boolean }>(
      `/api/admin/users/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  adminCopyNotebook: (notebookId: string) =>
    request<{ ok: boolean; notebook: NotebookSummary }>(`/api/admin/notebooks/${encodeURIComponent(notebookId)}/copy`, {
      method: 'POST',
    }),

  adminDeleteNotebook: (notebookId: string) =>
    request<{ ok: boolean }>(`/api/admin/notebooks/${encodeURIComponent(notebookId)}`, {
      method: 'DELETE',
    }),
};
