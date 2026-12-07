'use client';

import React, { useEffect, useState } from 'react';
import { Atom, Smartphone, Laptop, Lock, Mail, User as UserIcon, Eye } from 'lucide-react';
import { api, setStoredToken } from '../lib/api';
import type { ShareLinkRole, UserProfile } from '../types/canvas';

interface PublicShareInfo {
  notebookId: string;
  title: string;
  ownerName: string;
  shareRole: ShareLinkRole;
  shareCode?: string;
}

interface AuthModalProps {
  publicShare?: PublicShareInfo | null;
  onAuthenticated: (user: UserProfile, guestNotebookId?: string) => void;
}

export function AuthModal({ publicShare, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestCode, setGuestCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [signupsDisabled, setSignupsDisabled] = useState(false);

  useEffect(() => {
    api
      .getAuthConfig()
      .then((cfg) => {
        if (cfg.signupsDisabled) {
          setSignupsDisabled(true);
          setMode('login');
        }
      })
      .catch(() => {});
  }, []);

  const handleGuestJoin = async (nbId?: string, code?: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await api.joinAsGuest({
        notebookId: nbId,
        shareCode: code,
        displayName: guestName.trim() || 'Guest',
      });
      setStoredToken(res.token);
      onAuthenticated(res.user, res.notebookId);
    } catch (err: any) {
      setError(err?.message || 'Guest access unavailable for this sheet');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.login({ identifier, password });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await api.register({
          username,
          email,
          password,
          displayName: displayName || username,
        });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ab-modal-backdrop">
      <div className="ab-modal ab-modal--sm">
        <div className="ab-modal__header" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <div className="ab-row" style={{ gap: 12 }}>
            <div className="ab-topbar__brand" style={{ width: 42, height: 42 }}>
              <Atom size={22} />
            </div>
            <div>
              <h1>AxiomBoard</h1>
              <p>Real-Time STEM Canvas & Teaching Studio</p>
            </div>
          </div>
          <div className="ab-card-box" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: '8px 12px', marginTop: 10, fontSize: 11.5 }}>
            <span className="ab-row" style={{ gap: 5 }}>
              <Smartphone size={14} color="#38bdf8" /> Snap on Phone
            </span>
            <span className="ab-muted">→</span>
            <span className="ab-row" style={{ gap: 5 }}>
              <Laptop size={14} color="#34d399" /> Annotate Live on PC
            </span>
          </div>
        </div>

        <div className="ab-modal__body">
          <div className="ab-segmented">
            <button
              type="button"
              className={mode === 'login' ? 'is-active' : ''}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Sign In
            </button>
            {!signupsDisabled && (
              <button
                type="button"
                className={mode === 'register' ? 'is-active' : ''}
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
              >
                Create Account
              </button>
            )}
          </div>

          {signupsDisabled && (
            <div className="ab-alert ab-alert--info" style={{ fontSize: 12 }}>
              New account signups are currently disabled by the administrator.
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {mode === 'login' ? (
              <div>
                <label className="ab-label">Username or Email</label>
                <div style={{ position: 'relative' }}>
                  <UserIcon size={15} color="#64748b" style={{ position: 'absolute', left: 11, top: 10 }} />
                  <input
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="prof_euler or euler@uni.edu"
                    className="ab-input"
                    style={{ paddingLeft: 34 }}
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="ab-grid-2">
                  <div>
                    <label className="ab-label">Username</label>
                    <input
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="prof_euler"
                      className="ab-input"
                    />
                  </div>
                  <div>
                    <label className="ab-label">Display Name</label>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Dr. Euler"
                      className="ab-input"
                    />
                  </div>
                </div>
                <div>
                  <label className="ab-label">Email</label>
                  <div style={{ position: 'relative' }}>
                    <Mail size={15} color="#64748b" style={{ position: 'absolute', left: 11, top: 10 }} />
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="euler@university.edu"
                      className="ab-input"
                      style={{ paddingLeft: 34 }}
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="ab-label">Password</label>
              <div style={{ position: 'relative' }}>
                <Lock size={15} color="#64748b" style={{ position: 'absolute', left: 11, top: 10 }} />
                <input
                  required
                  type="password"
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="ab-input"
                  style={{ paddingLeft: 34 }}
                />
              </div>
            </div>

            {error && <div className="ab-alert ab-alert--err">{error}</div>}

            <button type="submit" disabled={loading} className="ab-btn ab-btn--primary ab-btn--full">
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign In & Sync Devices' : 'Create Account'}
            </button>
          </form>

          {publicShare ? (
            <div className="ab-card-box" style={{ marginTop: 6, borderColor: 'rgba(16, 185, 129, 0.45)' }}>
              <div className="ab-row ab-row--between">
                <strong style={{ fontSize: 12.5, color: '#6ee7b7' }}>
                  Public Sheet: {publicShare.title}
                </strong>
                <span className="ab-badge ab-badge--emerald">{publicShare.shareRole}</span>
              </div>
              <span className="ab-muted" style={{ fontSize: 11.5 }}>
                Shared by {publicShare.ownerName}. No account required to open as guest.
              </span>
              <div className="ab-row" style={{ gap: 6, marginTop: 4 }}>
                <input
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Guest display name (optional)"
                  className="ab-input"
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleGuestJoin(publicShare.notebookId, publicShare.shareCode)}
                  className="ab-btn ab-btn--emerald"
                >
                  <Eye size={14} /> Join as Guest
                </button>
              </div>
            </div>
          ) : (
            <div className="ab-card-box" style={{ marginTop: 4, padding: '10px 12px' }}>
              <span className="ab-muted" style={{ fontSize: 11.5 }}>
                Have a public share code? View without an account:
              </span>
              <div className="ab-row" style={{ gap: 6 }}>
                <input
                  value={guestCode}
                  onChange={(e) => setGuestCode(e.target.value.toUpperCase())}
                  placeholder="Share code (e.g. E354AEFA)"
                  className="ab-input ab-mono"
                  style={{ flex: 1, fontSize: 12 }}
                />
                <button
                  type="button"
                  disabled={loading || !guestCode.trim()}
                  onClick={() => handleGuestJoin(undefined, guestCode)}
                  className="ab-btn ab-btn--soft-emerald ab-btn--sm"
                >
                  <Eye size={13} /> Guest View
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
