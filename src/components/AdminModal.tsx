'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Copy,
  ExternalLink,
  HardDrive,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
  FileText,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AdminOverviewResponse } from '../types/canvas';

function formatLastSeen(ts: number, isOnline = false): string {
  if (isOnline) return 'Online now';
  if (!ts || ts <= 0) return 'Never logged in';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  let rel = '';
  if (diffSec < 60) rel = `${diffSec}s ago`;
  else if (diffSec < 3600) rel = `${Math.floor(diffSec / 60)}m ago`;
  else if (diffSec < 86400) rel = `${Math.floor(diffSec / 3600)}h ago`;
  else rel = `${Math.floor(diffSec / 86400)}d ago`;
  const abs = new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${rel} (${abs})`;
}

interface AdminModalProps {
  currentUserId: string;
  onOpenSheet: (notebookId: string) => void;
  onRefreshMySheets: () => Promise<void>;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export function AdminModal({
  currentUserId,
  onOpenSheet,
  onRefreshMySheets,
  onToast,
  onClose,
}: AdminModalProps) {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<'online' | 'users' | 'sheets'>('online');
  const [search, setSearch] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setErr('');
    try {
      const res = await api.adminOverview();
      setData(res);
    } catch (e: any) {
      setErr(e?.message || 'Failed to load administrator console');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleToggleSignups = async (disabled: boolean) => {
    setBusyKey('signups');
    try {
      await api.adminUpdateSettings({ signupsDisabled: disabled });
      setData((cur) => (cur ? { ...cur, signupsDisabled: disabled } : cur));
      onToast(disabled ? 'New account signups disabled.' : 'New account signups enabled.');
    } catch (e: any) {
      setErr(e?.message || 'Failed to update signup setting');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleUserFlag = async (userId: string, patch: { isAdmin?: boolean; isBanned?: boolean }) => {
    setBusyKey(`user-${userId}`);
    setErr('');
    try {
      await api.adminUpdateUser(userId, patch);
      await loadOverview();
      if (patch.isBanned !== undefined) {
        onToast(patch.isBanned ? 'User account banned and disconnected.' : 'User account unbanned.');
      } else if (patch.isAdmin !== undefined) {
        onToast(patch.isAdmin ? 'Admin privileges granted.' : 'Admin privileges revoked.');
      }
    } catch (e: any) {
      setErr(e?.message || 'Failed to update user');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopySheet = async (notebookId: string, title: string) => {
    setBusyKey(`copy-${notebookId}`);
    setErr('');
    try {
      const res = await api.adminCopyNotebook(notebookId);
      await Promise.all([loadOverview(), onRefreshMySheets()]);
      onToast(`Copied "${title}" as "${res.notebook.title}"`);
    } catch (e: any) {
      setErr(e?.message || 'Failed to copy sheet');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteSheet = async (notebookId: string, title: string) => {
    if (!window.confirm(`Permanently delete "${title}"? This cannot be undone.`)) return;
    setBusyKey(`del-${notebookId}`);
    setErr('');
    try {
      await api.adminDeleteNotebook(notebookId);
      await Promise.all([loadOverview(), onRefreshMySheets()]);
      onToast(`Deleted "${title}".`);
    } catch (e: any) {
      setErr(e?.message || 'Failed to delete sheet');
    } finally {
      setBusyKey(null);
    }
  };

  const q = search.trim().toLowerCase();

  const filteredOnline = useMemo(() => {
    if (!data) return [];
    if (!q) return data.onlineUsers;
    return data.onlineUsers.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [data, q]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    if (!q) return data.users;
    return data.users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [data, q]);

  const filteredSheets = useMemo(() => {
    if (!data) return [];
    if (!q) return data.notebooks;
    return data.notebooks.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.ownerDisplayName.toLowerCase().includes(q) ||
        n.ownerUsername.toLowerCase().includes(q) ||
        n.ownerEmail.toLowerCase().includes(q)
    );
  }, [data, q]);

  return (
    <div className="ab-modal-backdrop" onClick={onClose}>
      <div className="ab-modal ab-modal--lg" style={{ maxWidth: 880 }} onClick={(e) => e.stopPropagation()}>
        <div className="ab-modal__header">
          <div className="ab-row" style={{ gap: 10 }}>
            <ShieldCheck size={20} color="#a78bfa" />
            <div>
              <h2>Administrator Console</h2>
              <p>Monitor online emails, control signups, manage user bans/admins, and inspect or copy any sheet.</p>
            </div>
          </div>
          <div className="ab-row" style={{ gap: 6 }}>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                loadOverview();
              }}
              className="ab-btn ab-btn--secondary ab-btn--sm"
              title="Refresh Admin Data"
            >
              <RefreshCw size={13} /> Refresh
            </button>
            <button type="button" onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="ab-modal__body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {err && <div className="ab-alert ab-alert--err">{err}</div>}

          {data && (
            <div className="ab-card-box" style={{ borderColor: 'rgba(167, 139, 250, 0.35)' }}>
              <div className="ab-row ab-row--between ab-row--wrap" style={{ gap: 10 }}>
                <label className="ab-row" style={{ gap: 9, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={data.signupsDisabled}
                    disabled={busyKey === 'signups'}
                    onChange={(e) => handleToggleSignups(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: '#fb7185', cursor: 'pointer' }}
                  />
                  <strong style={{ fontSize: 13.5 }}>Disable new account signups</strong>
                </label>
                <span className={`ab-badge ${data.signupsDisabled ? 'ab-badge--amber' : 'ab-badge--emerald'}`}>
                  {data.signupsDisabled ? 'Signups Blocked' : 'Signups Open'}
                </span>
              </div>

              <div className="ab-row ab-row--between ab-row--wrap" style={{ gap: 10, marginTop: 8, fontSize: 11.5 }}>
                <span className="ab-muted">
                  Docker <code className="ab-mono">ADMIN_EMAIL</code>:{' '}
                  <code className="ab-mono" style={{ color: '#c4b5fd' }}>
                    {data.adminEmailConfig || '(not set)'}
                  </code>
                </span>
                <span className="ab-row ab-muted" style={{ gap: 5 }}>
                  <HardDrive size={12} color="#38bdf8" /> Docker Storage (<code className="ab-mono">MEDIA_STORAGE_DIR</code>
                  ):{' '}
                  <code className="ab-mono" style={{ color: '#6ee7b7' }}>
                    {data.defaultMediaDir}
                  </code>
                </span>
              </div>
            </div>
          )}

          <div className="ab-row ab-row--between ab-row--wrap" style={{ gap: 10 }}>
            <div className="ab-segmented" style={{ flex: '1 1 360px' }}>
              <button
                type="button"
                className={tab === 'online' ? 'is-active' : ''}
                onClick={() => setTab('online')}
              >
                Online ({data?.onlineUsers.length ?? 0})
              </button>
              <button
                type="button"
                className={tab === 'users' ? 'is-active' : ''}
                onClick={() => setTab('users')}
              >
                Users ({data?.users.length ?? 0})
              </button>
              <button
                type="button"
                className={tab === 'sheets' ? 'is-active' : ''}
                onClick={() => setTab('sheets')}
              >
                All Sheets ({data?.notebooks.length ?? 0})
              </button>
            </div>

            <div className="ab-keybinds-search" style={{ flex: '0 1 260px' }}>
              <Search size={14} color="#94a3b8" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by email, name, sheet..."
                aria-label="Filter admin items"
              />
            </div>
          </div>

          {loading && !data ? (
            <div className="ab-muted" style={{ padding: 24, textAlign: 'center' }}>
              Loading administrator console...
            </div>
          ) : tab === 'online' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
              {filteredOnline.length === 0 ? (
                <div className="ab-muted" style={{ padding: 20, textAlign: 'center' }}>
                  No online users match your filter.
                </div>
              ) : (
                filteredOnline.map((u) => (
                  <div
                    key={u.userId}
                    className="ab-card-box"
                    style={{ padding: '10px 12px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="ab-row" style={{ gap: 7, flexWrap: 'wrap' }}>
                        <span className="ab-dash__user-dot" style={{ backgroundColor: u.color }} />
                        <strong style={{ fontSize: 13 }}>{u.displayName}</strong>
                        <span className="ab-muted ab-mono" style={{ fontSize: 11 }}>
                          @{u.username}
                        </span>
                        <span style={{ color: '#7dd3fc', fontSize: 12 }} className="ab-mono">
                          {u.email}
                        </span>
                        {u.isAdmin && <span className="ab-badge ab-badge--violet">Admin</span>}
                        {u.isGuest && <span className="ab-badge ab-badge--emerald">Guest</span>}
                      </div>
                      <div className="ab-muted" style={{ fontSize: 11, marginTop: 4 }}>
                        Devices: {u.devices.join(', ') || 'Web'}
                        {u.sheets.length > 0 && (
                          <>
                            {' · '}Open:{' '}
                            {u.sheets.map((s, idx) => (
                              <React.Fragment key={s.notebookId}>
                                {idx > 0 ? ', ' : ''}
                                <button
                                  type="button"
                                  onClick={() => {
                                    onOpenSheet(s.notebookId);
                                    onClose();
                                  }}
                                  style={{ color: '#38bdf8', textDecoration: 'underline', fontSize: 11 }}
                                >
                                  {s.title}
                                </button>
                              </React.Fragment>
                            ))}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : tab === 'users' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
              {filteredUsers.length === 0 ? (
                <div className="ab-muted" style={{ padding: 20, textAlign: 'center' }}>
                  No user accounts found.
                </div>
              ) : (
                filteredUsers.map((u) => {
                  const isSelf = u.id === currentUserId;
                  const busy = busyKey === `user-${u.id}`;
                  return (
                    <div
                      key={u.id}
                      className="ab-card-box"
                      style={{
                        padding: '10px 12px',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                        borderColor: u.isBanned ? 'rgba(244, 63, 94, 0.4)' : undefined,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className="ab-row" style={{ gap: 7, flexWrap: 'wrap' }}>
                          <span className="ab-dash__user-dot" style={{ backgroundColor: u.color }} />
                          <strong style={{ fontSize: 13 }}>{u.displayName}</strong>
                          <span className="ab-muted ab-mono" style={{ fontSize: 11 }}>
                            @{u.username}
                          </span>
                          <span style={{ color: '#7dd3fc', fontSize: 12 }} className="ab-mono">
                            {u.email}
                          </span>
                          {u.isOnline && <span className="ab-badge ab-badge--emerald">Online</span>}
                          {u.isAdmin && (
                            <span className="ab-badge ab-badge--violet">
                              {u.envAdmin ? 'Env Admin' : 'Admin'}
                            </span>
                          )}
                          {u.isBanned && <span className="ab-badge ab-badge--amber">Banned</span>}
                        </div>
                        <div className="ab-muted" style={{ fontSize: 11, marginTop: 3 }}>
                          {u.sheetCount} sheet(s) · Last online:{' '}
                          <span style={{ color: u.isOnline ? '#6ee7b7' : '#cbd5e1' }}>
                            {formatLastSeen(u.lastSeenAt, u.isOnline)}
                          </span>
                        </div>
                      </div>

                      <div className="ab-row" style={{ gap: 6 }}>
                        <button
                          type="button"
                          disabled={busy || isSelf || u.envAdmin}
                          onClick={() => handleToggleUserFlag(u.id, { isAdmin: !u.isAdmin })}
                          title={
                            u.envAdmin
                              ? 'Configured via Docker ADMIN_EMAIL'
                              : u.isAdmin
                                ? 'Remove Admin Role'
                                : 'Promote to Admin'
                          }
                          className={`ab-btn ab-btn--sm ${u.isAdmin ? 'ab-btn--secondary' : 'ab-btn--soft-indigo'}`}
                        >
                          {u.isAdmin ? <ShieldAlert size={13} /> : <UserCheck size={13} />}
                          {u.isAdmin ? 'Revoke Admin' : 'Make Admin'}
                        </button>
                        <button
                          type="button"
                          disabled={busy || isSelf || u.envAdmin}
                          onClick={() => handleToggleUserFlag(u.id, { isBanned: !u.isBanned })}
                          className={`ab-btn ab-btn--sm ${u.isBanned ? 'ab-btn--soft-emerald' : 'ab-btn--danger'}`}
                        >
                          {u.isBanned ? <CheckCircle2 size={13} /> : <Ban size={13} />}
                          {u.isBanned ? 'Unban' : 'Ban Account'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
              {filteredSheets.length === 0 ? (
                <div className="ab-muted" style={{ padding: 20, textAlign: 'center' }}>
                  No user sheets found.
                </div>
              ) : (
                filteredSheets.map((s) => (
                  <div
                    key={s.id}
                    className="ab-card-box"
                    style={{
                      padding: '10px 12px',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="ab-row" style={{ gap: 7, flexWrap: 'wrap' }}>
                        <FileText size={14} color="#38bdf8" />
                        <strong style={{ fontSize: 13 }}>{s.title}</strong>
                        <span className="ab-muted" style={{ fontSize: 11.5 }}>
                          Owner: {s.ownerDisplayName} (<span className="ab-mono" style={{ color: '#7dd3fc' }}>{s.ownerEmail}</span>)
                        </span>
                      </div>
                      <div className="ab-muted ab-mono" style={{ fontSize: 10.5, marginTop: 3 }}>
                        {s.strokeCount} strokes · {s.objectCount} objs · Code {s.shareCode} ({s.shareRole})
                      </div>
                    </div>

                    <div className="ab-row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenSheet(s.id);
                          onClose();
                        }}
                        className="ab-btn ab-btn--primary ab-btn--sm"
                      >
                        <ExternalLink size={12} /> Open
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `copy-${s.id}`}
                        onClick={() => handleCopySheet(s.id, s.title)}
                        className="ab-btn ab-btn--secondary ab-btn--sm"
                      >
                        <Copy size={12} /> Copy
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `del-${s.id}`}
                        onClick={() => handleDeleteSheet(s.id, s.title)}
                        className="ab-btn ab-btn--danger ab-btn--sm"
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <div className="ab-modal__footer ab-modal__footer--between">
          <span className="ab-muted" style={{ fontSize: 11 }}>
            Admin operations apply live across connected sessions.
          </span>
          <button type="button" onClick={onClose} className="ab-btn ab-btn--primary">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
