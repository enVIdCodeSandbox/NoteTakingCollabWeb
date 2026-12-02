'use client';

import React, { useState } from 'react';
import { X, FilePlus2, Edit3, Trash2, Check, FolderOpen } from 'lucide-react';
import {
  STANDARD_PAGE_SIZES,
  type CanvasMode,
  type NotebookSummary,
  type PageSizePreset,
  type PaperTemplate,
} from '../types/canvas';

interface DocumentModalProps {
  initialTab?: 'create' | 'manage';
  activeNotebookId: string | null;
  notebooks: NotebookSummary[];
  onSelectNotebook: (id: string) => void;
  onCreateNotebook: (opts: {
    title: string;
    mode: CanvasMode;
    template: PaperTemplate;
    pageSizePreset: PageSizePreset;
    pageWidthIn: number;
    pageHeightIn: number;
  }) => Promise<void>;
  onRenameNotebook: (id: string, title: string) => Promise<void>;
  onDeleteNotebook: (id: string) => Promise<void>;
  onClose: () => void;
}

const TEMPLATES: { id: PaperTemplate; label: string }[] = [
  { id: 'dark-grid', label: 'Dark Engineering Grid' },
  { id: 'dark-dots', label: 'Dark Dot Grid' },
  { id: 'chalkboard', label: 'Green Chalkboard' },
  { id: 'light-grid', label: 'Light Grid' },
  { id: 'light-lined', label: 'Light Lined' },
  { id: 'light-cornell', label: 'Cornell Notes' },
  { id: 'light-blank', label: 'Clean White Sheet' },
  { id: 'dark-blank', label: 'Dark Blank' },
];

export function DocumentModal({
  initialTab = 'create',
  activeNotebookId,
  notebooks,
  onSelectNotebook,
  onCreateNotebook,
  onRenameNotebook,
  onDeleteNotebook,
  onClose,
}: DocumentModalProps) {
  const [tab, setTab] = useState<'create' | 'manage'>(initialTab);

  // Create form state
  const [newTitle, setNewTitle] = useState('New STEM Notebook');
  const [newMode, setNewMode] = useState<CanvasMode>('infinite');
  const [newTemplate, setNewTemplate] = useState<PaperTemplate>('dark-grid');
  const [newSizePreset, setNewSizePreset] = useState<PageSizePreset>('letter');
  const [creating, setCreating] = useState(false);

  // Rename state
  const [editingId, setEditingId] = useState<string | null>(activeNotebookId);
  const activeNb = notebooks.find((n) => n.id === activeNotebookId);
  const [renameDraft, setRenameDraft] = useState(activeNb?.title || '');
  const [errMsg, setErrMsg] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    setErrMsg('');
    try {
      const sz =
        newSizePreset === 'custom'
          ? { widthIn: 8.5, heightIn: 11 }
          : STANDARD_PAGE_SIZES[newSizePreset];
      await onCreateNotebook({
        title: newTitle.trim(),
        mode: newMode,
        template: newTemplate,
        pageSizePreset: newSizePreset,
        pageWidthIn: sz.widthIn,
        pageHeightIn: sz.heightIn,
      });
      onClose();
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to create document');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveRename = async (id: string) => {
    if (!renameDraft.trim()) return;
    setErrMsg('');
    try {
      await onRenameNotebook(id, renameDraft.trim());
      setEditingId(null);
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to rename document');
    }
  };

  return (
    <div className="ab-modal-backdrop" onClick={onClose}>
      <div className="ab-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ab-modal__header">
          <div>
            <h2>Documents &amp; Sheets Manager</h2>
            <p>Create a new sheet/notebook, configure page layout, or rename and organize existing sheets.</p>
          </div>
          <button onClick={onClose} className="ab-btn ab-btn--ghost ab-btn--icon">
            <X size={16} />
          </button>
        </div>

        <div className="ab-modal__body">
          <div className="ab-segmented">
            <button
              type="button"
              onClick={() => setTab('create')}
              className={tab === 'create' ? 'is-active' : ''}
            >
              <FilePlus2 size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
              Create New Sheet
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('manage');
                const cur = notebooks.find((n) => n.id === activeNotebookId);
                if (cur) {
                  setEditingId(cur.id);
                  setRenameDraft(cur.title);
                }
              }}
              className={tab === 'manage' ? 'is-active' : ''}
            >
              <Edit3 size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
              Rename &amp; Manage Sheets ({notebooks.length})
            </button>
          </div>

          {errMsg && <div className="ab-alert ab-alert--err">{errMsg}</div>}

          {tab === 'create' ? (
            <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="ab-label">Document Title</label>
                <input
                  required
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Multivariable Calculus — Lecture 12"
                  className="ab-input"
                />
              </div>

              <div className="ab-grid-2">
                <div>
                  <label className="ab-label">Canvas Layout Mode</label>
                  <select
                    value={newMode}
                    onChange={(e) => setNewMode(e.target.value as CanvasMode)}
                    className="ab-select"
                  >
                    <option value="infinite">Infinite Canvas (Concepts Style)</option>
                    <option value="paged">Paged PDF Sheet (Locked Page Bounds)</option>
                  </select>
                </div>

                <div>
                  <label className="ab-label">Paper Template</label>
                  <select
                    value={newTemplate}
                    onChange={(e) => setNewTemplate(e.target.value as PaperTemplate)}
                    className="ab-select"
                  >
                    {TEMPLATES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {newMode === 'paged' && (
                <div>
                  <label className="ab-label">PDF Page Size</label>
                  <select
                    value={newSizePreset}
                    onChange={(e) => setNewSizePreset(e.target.value as PageSizePreset)}
                    className="ab-select"
                  >
                    {Object.entries(STANDARD_PAGE_SIZES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="ab-row ab-row--between" style={{ paddingTop: 6 }}>
                <button type="button" onClick={onClose} className="ab-btn ab-btn--ghost">
                  Cancel
                </button>
                <button type="submit" disabled={creating} className="ab-btn ab-btn--primary">
                  <FilePlus2 size={14} /> {creating ? 'Creating…' : 'Create Document'}
                </button>
              </div>
            </form>
          ) : (
            <div className="ab-list" style={{ maxHeight: 340, overflowY: 'auto' }}>
              {notebooks.map((nb) => {
                const isEditing = editingId === nb.id;
                const isActive = nb.id === activeNotebookId;
                return (
                  <div
                    key={nb.id}
                    className="ab-list__row"
                    style={{ background: isActive ? 'rgba(56, 189, 248, 0.08)' : undefined }}
                  >
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSaveRename(nb.id);
                        }}
                        className="ab-row"
                        style={{ flex: 1 }}
                      >
                        <input
                          autoFocus
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          className="ab-input"
                          style={{ flex: 1, padding: '5px 8px', fontSize: 12.5 }}
                        />
                        <button type="submit" className="ab-btn ab-btn--primary ab-btn--sm">
                          <Check size={13} /> Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="ab-btn ab-btn--ghost ab-btn--sm"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="ab-row" style={{ gap: 6 }}>
                            <strong className="ab-truncate" style={{ fontSize: 13 }}>
                              {nb.title}
                            </strong>
                            {isActive && <span className="ab-badge ab-badge--sky">Current</span>}
                          </div>
                          <div className="ab-muted" style={{ fontSize: 11 }}>
                            Role: {nb.role} · Updated {new Date(nb.updatedAt).toLocaleDateString()}
                          </div>
                        </div>
                        <div className="ab-row" style={{ gap: 4, flexShrink: 0 }}>
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectNotebook(nb.id);
                                onClose();
                              }}
                              title="Open Sheet"
                              className="ab-btn ab-btn--secondary ab-btn--sm"
                            >
                              <FolderOpen size={12} /> Open
                            </button>
                          )}
                          {nb.role === 'owner' && (
                            <>
                              <button
                                type="button"
                                aria-label={`Rename ${nb.title}`}
                                title="Rename Sheet"
                                onClick={() => {
                                  setEditingId(nb.id);
                                  setRenameDraft(nb.title);
                                }}
                                className="ab-btn ab-btn--secondary ab-btn--icon"
                                style={{ width: 28, height: 28 }}
                              >
                                <Edit3 size={13} />
                              </button>
                              {notebooks.length > 1 && (
                                <button
                                  type="button"
                                  title="Delete Sheet"
                                  onClick={() => onDeleteNotebook(nb.id)}
                                  className="ab-btn ab-btn--danger ab-btn--icon"
                                  style={{ width: 28, height: 28 }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
