'use client';

import React, { useState } from 'react';
import { Atom, Smartphone, Laptop, Lock, Mail, User as UserIcon } from 'lucide-react';
import { api, setStoredToken } from '../lib/api';
import type { UserProfile } from '../types/canvas';

interface AuthModalProps {
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthModal({ onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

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
          </div>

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
        </div>
      </div>
    </div>
  );
}
