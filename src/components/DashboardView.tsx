'use client';

import React, { useMemo, useState } from 'react';
import {
  Atom,
  Copy,
  Edit3,
  Globe,
  LayoutGrid,
  List as ListIcon,
  Lock,
  LogOut,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  CanvasMode,
  NotebookSummary,
  PageSizePreset,
  PaperTemplate,
  UserProfile,
} from '../types/canvas';

interface DashboardViewProps {
  user: UserProfile;
  notebooks: NotebookSummary[];
  onOpenNotebook: (id: string) => void;
  onQuickCreate: (opts: {
    title: string;
    mode: CanvasMode;
    template: PaperTemplate;
    pageSizePreset?: PageSizePreset;
  }) => Promise<void>;
  onOpenCustomCreate: () => void;
  onRenameNotebook: (id: string, title: string) => Promise<void>;
  onDeleteNotebook: (id: string) => Promise<void>;
  onJoinByCode: (code: string) => Promise<void>;
  onOpenKeybinds: () => void;
  onOpenAdmin?: () => void;
  onLogout: () => void;
  onToast: (msg: string) => void;
}

const TEMPLATE_PRESETS: {
  id: string;
  label: string;
  sub: string;
  title: string;
  mode: CanvasMode;
  template: PaperTemplate;
  pageSizePreset?: PageSizePreset;
}[] = [
  {
    id: 'dark-grid',
    label: 'Blank Dark Grid',
    sub: 'Infinite Canvas',
    title: 'Untitled Sketch',
    mode: 'infinite',
    template: 'dark-grid',
  },
  {
    id: 'letter-pdf',
    label: 'PDF Letter Sheet',
    sub: '8.5 × 11 in Paged',
    title: 'Untitled PDF Sheet',
    mode: 'paged',
    template: 'light-grid',
    pageSizePreset: 'letter',
  },
  {
    id: 'cornell',
    label: 'Cornell Notes',
    sub: 'Structured Lecture',
    title: 'Cornell Lecture Notes',
    mode: 'paged',
    template: 'light-cornell',
    pageSizePreset: 'letter',
  },
  {
    id: 'chalkboard',
    label: 'Chalkboard',
    sub: 'Dark Slate Sketch',
    title: 'Chalkboard Derivations',
    mode: 'infinite',
    template: 'chalkboard',
  },
  {
    id: 'isometric',
    label: 'Isometric 3D',
    sub: 'Engineering Grid',
    title: 'Isometric Sketch',
    mode: 'infinite',
    template: 'isometric',
  },
];

function formatRelativeTime(ts: number): string {
  if (!ts) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function DashboardView({
  user,
  notebooks,
  onOpenNotebook,
  onQuickCreate,
  onOpenCustomCreate,
  onRenameNotebook,
  onDeleteNotebook,
  onJoinByCode,
  onOpenKeybinds,
  onOpenAdmin,
  onLogout,
  onToast,
}: DashboardViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'owned' | 'shared'>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'title'>('recent');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [showJoinBox, setShowJoinBox] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinErr, setJoinErr] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = notebooks.filter((nb) => {
      if (filter === 'owned' && nb.role !== 'owner') return false;
      if (filter === 'shared' && nb.role === 'owner') return false;
      if (!q) return true;
      return (
        nb.title.toLowerCase().includes(q) ||
        (nb.ownerName || '').toLowerCase().includes(q) ||
        nb.role.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) =>
      sortBy === 'title' ? a.title.localeCompare(b.title) : b.updatedAt - a.updatedAt
    );
  }, [notebooks, search, filter, sortBy]);

  const ownedSheets = useMemo(() => filtered.filter((n) => n.role === 'owner'), [filtered]);
  const sharedSheets = useMemo(() => filtered.filter((n) => n.role !== 'owner'), [filtered]);

  const handleCopyShareLink = (e: React.MouseEvent, nb: NotebookSummary) => {
    e.stopPropagation();
    const portPart = window.location.port ? `:${window.location.port}` : '';
    const url = `${window.location.protocol}//${window.location.hostname}${portPart}/sheet/${encodeURIComponent(nb.id)}?code=${nb.shareCode}`;
    navigator.clipboard.writeText(url);
    onToast(`Copied share link for "${nb.title}"`);
  };

  const commitRename = async (nb: NotebookSummary) => {
    const next = renameDraft.trim();
    setRenamingId(null);
    if (!next || next === nb.title) return;
    await onRenameNotebook(nb.id, next);
  };

  const renderCard = (nb: NotebookSummary) => {
    const isOwner = nb.role === 'owner';
    const isRenaming = renamingId === nb.id;
    const tpl = nb.template || 'dark-grid';
    return (
      <div
        key={nb.id}
        role="button"
        tabIndex={0}
        onClick={() => {
          if (!isRenaming) onOpenNotebook(nb.id);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !isRenaming) onOpenNotebook(nb.id);
        }}
        className={`ab-sheet-card ${layout === 'list' ? 'is-list' : ''}`}
      >
        <div className="ab-sheet-card__preview" data-template={tpl}>
          <svg
            viewBox="0 0 180 76"
            className="ab-sheet-card__doodle"
            aria-hidden="true"
          >
            <path
              d="M 18 52 Q 48 16, 82 44 T 156 26"
              fill="none"
              stroke={tpl.startsWith('light') ? '#0284c7' : '#38bdf8'}
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.78"
            />
            <circle
              cx="82"
              cy="44"
              r="3.5"
              fill={tpl.startsWith('light') ? '#7c3aed' : '#a78bfa'}
            />
          </svg>
          <span className="ab-sheet-card__mode-tag">
            {nb.mode === 'paged' ? `Paged · ${nb.pageCount || 1}p` : 'Infinite'}
          </span>
          {nb.shareRole !== 'none' ? (
            <span className="ab-sheet-card__share-icon" title={`Public link: ${nb.shareRole}`}>
              <Globe size={11} />
            </span>
          ) : (
            <span className="ab-sheet-card__share-icon is-private" title="Private">
              <Lock size={11} />
            </span>
          )}
        </div>

        <div className="ab-sheet-card__body">
          <div className="ab-sheet-card__title-row">
            {isRenaming ? (
              <input
                autoFocus
                value={renameDraft}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setRenameDraft(e.target.value)}
                onBlur={() => commitRename(nb)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') commitRename(nb);
                  if (e.key === 'Escape') setRenamingId(null);
                }}
                className="ab-input"
                style={{ padding: '4px 8px', fontSize: 13 }}
              />
            ) : (
              <h3 className="ab-truncate" title={nb.title}>
                {nb.title}
              </h3>
            )}
          </div>

          <div className="ab-sheet-card__meta">
            <span
              className={`ab-badge ${
                isOwner
                  ? ''
                  : nb.role === 'editor'
                    ? 'ab-badge--emerald'
                    : nb.role === 'commenter'
                      ? 'ab-badge--amber'
                      : 'ab-badge--violet'
              }`}
              style={{ fontSize: 10, padding: '1px 7px' }}
            >
              {isOwner ? 'Owner' : `Shared · ${nb.role}`}
            </span>
            <span className="ab-muted ab-truncate" style={{ fontSize: 11 }}>
              {!isOwner && nb.ownerName ? `${nb.ownerName} · ` : ''}
              {formatRelativeTime(nb.updatedAt)}
            </span>
          </div>

          <div className="ab-sheet-card__footer">
            <span className="ab-muted ab-mono" style={{ fontSize: 10.5 }}>
              {nb.strokeCount ?? 0} strokes · {nb.objectCount ?? 0} objs
            </span>
            <div className="ab-row" style={{ gap: 3 }} onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                title="Copy Share Link"
                aria-label={`Copy share link for ${nb.title}`}
                onClick={(e) => handleCopyShareLink(e, nb)}
                className="ab-btn ab-btn--ghost ab-btn--icon"
                style={{ width: 26, height: 26 }}
              >
                <Copy size={12} />
              </button>
              {isOwner && (
                <>
                  <button
                    type="button"
                    title="Rename Sheet"
                    aria-label={`Rename ${nb.title}`}
                    onClick={() => {
                      setRenamingId(nb.id);
                      setRenameDraft(nb.title);
                    }}
                    className="ab-btn ab-btn--ghost ab-btn--icon"
                    style={{ width: 26, height: 26 }}
                  >
                    <Edit3 size={12} />
                  </button>
                  <button
                    type="button"
                    title="Delete Sheet"
                    aria-label={`Delete ${nb.title}`}
                    onClick={() => {
                      if (window.confirm(`Delete "${nb.title}" permanently?`)) {
                        onDeleteNotebook(nb.id);
                      }
                    }}
                    className="ab-btn ab-btn--danger ab-btn--icon"
                    style={{ width: 26, height: 26 }}
                  >
                    <Trash2 size={12} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="ab-dash">
      <header className="ab-dash__header">
        <div className="ab-row" style={{ gap: 10, minWidth: 0 }}>
          <div className="ab-topbar__brand">
            <Atom size={18} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="ab-dash__brand-title">AxiomBoard</div>
            <div className="ab-dash__brand-sub ab-hide-mobile">Sketch &amp; STEM Sheets</div>
          </div>
        </div>

        <div className="ab-dash__search">
          <Search size={15} color="#64748b" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search your sheets or shared docs..."
            aria-label="Search sheets"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="ab-btn ab-btn--ghost ab-btn--icon"
              style={{ width: 22, height: 22 }}
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="ab-row" style={{ gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => {
              setShowJoinBox((v) => !v);
              setJoinErr('');
            }}
            className={`ab-btn ab-btn--sm ${showJoinBox ? 'ab-btn--primary' : 'ab-btn--secondary'}`}
          >
            <Users size={13} /> <span className="ab-hide-mobile">Join Code</span>
          </button>
          <button
            type="button"
            onClick={onOpenKeybinds}
            title="Canvas Settings, Stylus & Keyboard Shortcuts"
            aria-label="Keybinds Settings"
            className="ab-btn ab-btn--secondary ab-btn--sm"
          >
            <Settings size={14} color="#38bdf8" /> <span className="ab-hide-mobile">Settings</span>
          </button>
          {user.isAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              title="Administrator Console"
              aria-label="Administrator Console"
              className="ab-btn ab-btn--soft-indigo ab-btn--sm"
            >
              <ShieldCheck size={14} color="#c4b5fd" /> <span className="ab-hide-mobile">Admin</span>
            </button>
          )}
          <div className="ab-dash__user-pill ab-hide-mobile">
            <span className="ab-dash__user-dot" style={{ backgroundColor: user.color }} />
            <span className="ab-truncate" style={{ maxWidth: 110 }}>{user.displayName}</span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title={`Sign out (${user.displayName})`}
            aria-label="Sign Out"
            className="ab-btn ab-btn--danger ab-btn--icon"
          >
            <LogOut size={15} />
          </button>
        </div>
      </header>

      <div className="ab-dash__content">
        {showJoinBox && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setJoinErr('');
              try {
                await onJoinByCode(joinCode);
                setJoinCode('');
                setShowJoinBox(false);
              } catch (err: any) {
                setJoinErr(err?.message || 'Invalid or disabled share code');
              }
            }}
            className="ab-dash__join-bar"
          >
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Join a Shared Sheet:</span>
            <input
              autoFocus
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Enter 8-character code (e.g. E354AEFA)"
              className="ab-input ab-mono"
              style={{ maxWidth: 260 }}
            />
            <button type="submit" className="ab-btn ab-btn--primary ab-btn--sm">
              Join &amp; Open
            </button>
            {joinErr && <span style={{ color: '#fda4af', fontSize: 12 }}>{joinErr}</span>}
          </form>
        )}

        {/* Google Docs-Style Template Strip */}
        <section className="ab-dash__templates" aria-label="Start a new sheet">
          <div className="ab-dash__section-head">
            <h2>
              <Sparkles size={15} color="#38bdf8" /> Start a new sheet
            </h2>
            <button
              type="button"
              onClick={onOpenCustomCreate}
              className="ab-btn ab-btn--ghost ab-btn--sm"
            >
              <SlidersHorizontal size={13} /> Custom Size &amp; Setup
            </button>
          </div>
          <div className="ab-dash__tpl-row">
            {TEMPLATE_PRESETS.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                disabled={creatingId !== null}
                onClick={async () => {
                  setCreatingId(tpl.id);
                  try {
                    await onQuickCreate({
                      title: tpl.title,
                      mode: tpl.mode,
                      template: tpl.template,
                      pageSizePreset: tpl.pageSizePreset,
                    });
                  } finally {
                    setCreatingId(null);
                  }
                }}
                className="ab-tpl-card"
              >
                <div className="ab-tpl-card__thumb" data-template={tpl.template}>
                  <Plus size={22} className="ab-tpl-card__plus" />
                </div>
                <div className="ab-tpl-card__label">{tpl.label}</div>
                <div className="ab-tpl-card__sub">{tpl.sub}</div>
              </button>
            ))}
          </div>
        </section>

        {/* Filter & Sort Controls */}
        <section className="ab-dash__library">
          <div className="ab-dash__toolbar">
            <div className="ab-chip-list">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`ab-chip ${filter === 'all' ? 'is-active' : ''}`}
              >
                All Sheets ({notebooks.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('owned')}
                className={`ab-chip ${filter === 'owned' ? 'is-active' : ''}`}
              >
                My Sheets ({notebooks.filter((n) => n.role === 'owner').length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('shared')}
                className={`ab-chip ${filter === 'shared' ? 'is-active' : ''}`}
              >
                Shared with Me ({notebooks.filter((n) => n.role !== 'owner').length})
              </button>
            </div>

            <div className="ab-row" style={{ gap: 8 }}>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'recent' | 'title')}
                className="ab-select"
                style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }}
                aria-label="Sort sheets"
              >
                <option value="recent">Last Modified</option>
                <option value="title">Title (A–Z)</option>
              </select>
              <div className="ab-segmented" style={{ width: 'auto' }}>
                <button
                  type="button"
                  onClick={() => setLayout('grid')}
                  className={layout === 'grid' ? 'is-active' : ''}
                  title="Grid View"
                  aria-label="Grid View"
                  style={{ padding: '4px 8px' }}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setLayout('list')}
                  className={layout === 'list' ? 'is-active' : ''}
                  title="List View"
                  aria-label="List View"
                  style={{ padding: '4px 8px' }}
                >
                  <ListIcon size={14} />
                </button>
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="ab-dash__empty">
              <p>No sheets match your filter.</p>
              <button type="button" onClick={onOpenCustomCreate} className="ab-btn ab-btn--primary">
                <Plus size={15} /> Create Your First Sheet
              </button>
            </div>
          ) : filter === 'all' ? (
            <>
              {ownedSheets.length > 0 && (
                <div className="ab-dash__group">
                  <h3 className="ab-dash__group-title">My Sheets</h3>
                  <div className={layout === 'grid' ? 'ab-dash__grid' : 'ab-dash__list'}>
                    {ownedSheets.map(renderCard)}
                  </div>
                </div>
              )}
              {sharedSheets.length > 0 && (
                <div className="ab-dash__group">
                  <h3 className="ab-dash__group-title">
                    <Users size={14} color="#34d399" /> Shared with Me
                  </h3>
                  <div className={layout === 'grid' ? 'ab-dash__grid' : 'ab-dash__list'}>
                    {sharedSheets.map(renderCard)}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className={layout === 'grid' ? 'ab-dash__grid' : 'ab-dash__list'}>
              {filtered.map(renderCard)}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
