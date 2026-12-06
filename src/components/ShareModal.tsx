'use client';

import React, { useEffect, useState } from 'react';
import { X, Copy, Check, Smartphone, Users, Link2, UserPlus, Trash2, Globe, Lock } from 'lucide-react';
import QRCode from 'qrcode';
import { api } from '../lib/api';
import type { CollaboratorAccessEntry, ShareLinkRole } from '../types/canvas';

interface ShareModalProps {
  notebookId: string;
  shareCode: string;
  shareRole: ShareLinkRole;
  isOwner: boolean;
  onShareRoleChanged: (role: ShareLinkRole) => void;
  onJoinedNotebook: (notebookId: string) => void;
  onClose: () => void;
}

export function ShareModal({
  notebookId,
  shareCode,
  shareRole,
  isOwner,
  onShareRoleChanged,
  onJoinedNotebook,
  onClose,
}: ShareModalProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinErr, setJoinErr] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [shareUrl, setShareUrl] = useState('');

  const [collaborators, setCollaborators] = useState<CollaboratorAccessEntry[]>([]);
  const [inviteIdent, setInviteIdent] = useState('');
  const [inviteRole, setInviteRole] = useState<'viewer' | 'commenter' | 'editor'>('editor');
  const [inviteMsg, setInviteMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadCollaborators = () => {
    api
      .listCollaborators(notebookId)
      .then((res) => setCollaborators(res.collaborators))
      .catch(() => {});
  };

  useEffect(() => {
    loadCollaborators();
    api
      .getServerInfo()
      .then((info) => {
        const currentHost = window.location.hostname;
        const host =
          currentHost === 'localhost' || currentHost === '127.0.0.1'
            ? info.lanIps[0] || currentHost
            : currentHost;
        const isIpOrLocal =
          host === 'localhost' ||
          /^(\d{1,3}\.){3}\d{1,3}$/.test(host) ||
          host.includes(':');
        const portPart = isIpOrLocal
          ? `:${window.location.port || String(info.port)}`
          : window.location.port
            ? `:${window.location.port}`
            : '';
        const url = `${window.location.protocol}//${host}${portPart}/sheet/${encodeURIComponent(notebookId)}?code=${shareCode}`;
        setShareUrl(url);
        QRCode.toDataURL(url, { width: 150, margin: 1 }).then(setQrDataUrl).catch(() => {});
      })
      .catch(() => {});
  }, [notebookId, shareCode]);

  const copyShareLink = () => {
    navigator.clipboard.writeText(shareUrl || window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const copyCode = () => {
    navigator.clipboard.writeText(shareCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleLinkRoleChange = async (role: ShareLinkRole) => {
    await api.updateShareRole(notebookId, role);
    onShareRoleChanged(role);
  };

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteMsg(null);
    try {
      await api.upsertCollaborator(notebookId, inviteIdent, inviteRole);
      setInviteIdent('');
      setInviteMsg({ type: 'ok', text: `Access granted (${inviteRole}).` });
      loadCollaborators();
    } catch (err: any) {
      setInviteMsg({ type: 'err', text: err?.message || 'Could not add user' });
    }
  };

  const handleChangeUserRole = async (username: string, role: 'viewer' | 'commenter' | 'editor') => {
    await api.upsertCollaborator(notebookId, username, role);
    loadCollaborators();
  };

  const handleRemoveUser = async (userId: string) => {
    await api.removeCollaborator(notebookId, userId);
    loadCollaborators();
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinErr('');
    try {
      const res = await api.joinNotebook(joinCode);
      onJoinedNotebook(res.notebookId);
      onClose();
    } catch (err: any) {
      setJoinErr(err?.message || 'Could not join notebook');
    }
  };

  return (
    <div className="ab-modal-backdrop">
      <div className="ab-modal">
        <div className="ab-modal__header">
          <div className="ab-row">
            <Users size={18} color="#38bdf8" />
            <h2>Share, Permissions & Multi-Device Sync</h2>
          </div>
          <button onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
            <X size={16} />
          </button>
        </div>

        <div className="ab-modal__body">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="ab-row" style={{ fontSize: 12.5, fontWeight: 600 }}>
              <UserPlus size={15} color="#38bdf8" /> People with Access (Account Required)
            </div>
            {isOwner && (
              <form onSubmit={handleInviteUser} className="ab-row">
                <input
                  required
                  value={inviteIdent}
                  onChange={(e) => setInviteIdent(e.target.value)}
                  placeholder="Add people by username or email..."
                  className="ab-input"
                  style={{ flex: 1 }}
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as any)}
                  className="ab-select"
                  style={{ width: 122 }}
                >
                  <option value="viewer">Viewer</option>
                  <option value="commenter">Commenter</option>
                  <option value="editor">Editor</option>
                </select>
                <button type="submit" className="ab-btn ab-btn--primary">
                  Add
                </button>
              </form>
            )}
            {inviteMsg && (
              <div className={`ab-alert ${inviteMsg.type === 'ok' ? 'ab-alert--ok' : 'ab-alert--err'}`}>
                {inviteMsg.text}
              </div>
            )}

            <div className="ab-list" style={{ maxHeight: 150, overflowY: 'auto' }}>
              {collaborators.length === 0 ? (
                <div className="ab-muted" style={{ padding: 12, textAlign: 'center' }}>
                  No specific people added yet. Invite teammates above or share the link below.
                </div>
              ) : (
                collaborators.map((c) => (
                  <div key={c.userId} className="ab-list__row">
                    <div className="ab-row" style={{ minWidth: 0 }}>
                      <span
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          backgroundColor: c.color,
                          color: '#020617',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        {c.displayName[0]?.toUpperCase()}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="ab-truncate" style={{ fontWeight: 600 }}>{c.displayName}</div>
                        <div className="ab-muted ab-truncate" style={{ fontSize: 10.5 }}>{c.email}</div>
                      </div>
                    </div>
                    <div className="ab-row" style={{ flexShrink: 0 }}>
                      {isOwner ? (
                        <>
                          <select
                            value={c.role}
                            onChange={(e) => handleChangeUserRole(c.username, e.target.value as any)}
                            className="ab-select"
                            style={{ width: 115, padding: '4px 8px', fontSize: 12 }}
                          >
                            <option value="viewer">Viewer</option>
                            <option value="commenter">Commenter</option>
                            <option value="editor">Editor</option>
                          </select>
                          <button
                            onClick={() => handleRemoveUser(c.userId)}
                            className="ab-btn ab-btn--danger ab-btn--icon"
                            style={{ width: 26, height: 26 }}
                            title="Remove access"
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      ) : (
                        <span className="ab-muted" style={{ textTransform: 'capitalize' }}>{c.role}</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="ab-card-box">
            <div className="ab-row ab-row--between ab-row--wrap">
              <div className="ab-row" style={{ fontSize: 12.5, fontWeight: 600 }}>
                {shareRole === 'none' ? <Lock size={15} color="#94a3b8" /> : <Globe size={15} color="#34d399" />}
                General Link Access
              </div>
              {isOwner && (
                <select
                  value={shareRole}
                  onChange={(e) => handleLinkRoleChange(e.target.value as ShareLinkRole)}
                  className="ab-select"
                  style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }}
                >
                  <option value="none">Restricted (Invited people only)</option>
                  <option value="viewer">Anyone with link — Viewer</option>
                  <option value="commenter">Anyone with link — Commenter</option>
                  <option value="editor">Anyone with link — Editor</option>
                </select>
              )}
            </div>

            <div className="ab-row">
              <div className="ab-input ab-mono ab-truncate" style={{ flex: 1, fontSize: 11.5, color: '#7dd3fc' }}>
                {shareUrl}
              </div>
              <button onClick={copyShareLink} className="ab-btn ab-btn--primary">
                {copiedLink ? <Check size={14} /> : <Link2 size={14} />}
                {copiedLink ? 'Copied Link' : 'Copy Link'}
              </button>
            </div>

            <div className="ab-row ab-row--between" style={{ fontSize: 11.5 }}>
              <span className="ab-muted">
                Quick Room Code: <code className="ab-mono" style={{ color: '#7dd3fc' }}>{shareCode}</code>
              </span>
              <button onClick={copyCode} className="ab-btn ab-btn--ghost ab-btn--sm">
                {copiedCode ? <Check size={12} color="#34d399" /> : <Copy size={12} />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
            </div>
          </div>

          <div className="ab-card-box" style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt="Phone Companion QR"
                style={{ width: 92, height: 92, borderRadius: 8, background: '#fff', padding: 4, flexShrink: 0 }}
              />
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div className="ab-row" style={{ fontSize: 12.5, fontWeight: 600 }}>
                <Smartphone size={15} color="#38bdf8" /> Phone Companion Sync
              </div>
              <p className="ab-muted" style={{ margin: 0, lineHeight: 1.45 }}>
                Scan on your phone (same Wi-Fi), sign in, and tap <strong>Camera</strong> to snap photos directly onto this canvas in real time.
              </p>
            </div>
          </div>

          <form onSubmit={handleJoin} style={{ borderTop: '1px solid rgba(148,163,184,0.16)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label className="ab-label" style={{ marginBottom: 0 }}>Join Another Shared Notebook</label>
            <div className="ab-row">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Enter 8-char share code..."
                className="ab-input ab-mono"
                style={{ flex: 1 }}
              />
              <button type="submit" className="ab-btn ab-btn--emerald">
                Join Live
              </button>
            </div>
            {joinErr && <div className="ab-alert ab-alert--err">{joinErr}</div>}
          </form>
        </div>
      </div>
    </div>
  );
}
