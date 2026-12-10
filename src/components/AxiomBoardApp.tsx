'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Atom,
  Undo2,
  Redo2,
  Camera,
  Share2,
  Download,
  Layers,
  Plus,
  LogOut,
  Wifi,
  WifiOff,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Settings,
  ShieldCheck,
  Edit3,
  MoreVertical,
  LayoutGrid,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type {
  CanvasObject,
  CollaboratorPresence,
  CollaboratorRole,
  EraserMode,
  GraphObject,
  MathObject,
  NotebookDocument,
  NotebookSummary,
  ShareLinkRole,
  SimulationObject,
  Stroke,
  StylusButtonMap,
  ToolType,
  UserProfile,
  Viewport,
} from '../types/canvas';
import { ApiError, api, getStoredToken, sendUserStateBeacon, setStoredToken, type UserNotebookViewState } from '../lib/api';
import { CollabClient } from '../lib/collab';
import { applyOpToDoc, diffDocsToOps, type CollabOp } from '../lib/docOps';
import { renderPdfFileToImages } from '../lib/pdf';
import { clampRectToPagedBounds, getPageNumberAtWorldY, getPageStride, PAGE_OFFSET_Y } from '../lib/renderer';
import { interpretHumanMath } from '../lib/mathInterpreter';
import { detectSketchSource } from '../lib/sketchImporter';
import {
  formatShortcutHint,
  getDefaultKeybinds,
  getDefaultStylusBindings,
  matchKeybind,
  mergeKeybinds,
  mergeStylusBindings,
  type KeybindMap,
} from '../lib/keybinds';
import {
  clusterLatestInkGroup,
  getStrokesBounds,
  recognizeInkStrokesOffline,
  renderStrokesToImageDataUrl,
} from '../lib/inkToMath';
import { AuthModal } from './AuthModal';
import { ToolWheel } from './ToolWheel';
import { LayersPanel } from './LayersPanel';
import { CanvasViewport } from './CanvasViewport';
import { MathEditorModal } from './MathEditorModal';
import { InkToMathModal, type InkRecognitionApiResult } from './InkToMathModal';
import { SketchImportModal } from './SketchImportModal';
import { KeybindsModal } from './KeybindsModal';
import { DocumentModal } from './DocumentModal';
import { SimulationPickerModal } from './SimulationPickerModal';
import { SimulationBuilderModal } from './SimulationBuilderModal';
import { GraphModal } from './GraphModal';
import { ExportModal } from './ExportModal';
import { ShareModal } from './ShareModal';
import { AdminModal } from './AdminModal';
import { CameraCaptureModal } from './CameraCaptureModal';
import { DashboardView } from './DashboardView';
import { captureMultipleDesmosCards } from '../lib/captureDesmos';
import { DEFAULT_CUSTOM_SIM_CODE } from '../simulations/custom';
import { USER_BUILT_SIM_ID } from '../simulations/builder';

export default function AxiomBoardApp({ initialSheetId }: { initialSheetId?: string } = {}) {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [notebooks, setNotebooks] = useState<NotebookSummary[]>([]);
  const [activeNbId, setActiveNbId] = useState<string | null>(() => initialSheetId || null);
  const [doc, setDoc] = useState<NotebookDocument | null>(null);
  const [role, setRole] = useState<CollaboratorRole>('owner');
  const [shareCode, setShareCode] = useState('');
  const [shareRole, setShareRole] = useState<ShareLinkRole>('editor');

  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'disconnected'>('disconnected');
  const [pendingOpsCount, setPendingOpsCount] = useState(0);
  const [peers, setPeers] = useState<CollaboratorPresence[]>([]);
  const [remoteLiveStrokes, setRemoteLiveStrokes] = useState<Record<string, Stroke>>({});

  const [tool, setTool] = useState<ToolType>('fountain');
  const [effectiveTool, setEffectiveTool] = useState<ToolType>('fountain');
  const [eraserMode, setEraserMode] = useState<EraserMode>('partial');
  const [autoFocusMathTrigger, setAutoFocusMathTrigger] = useState<{ id: string; nonce: number } | null>(null);
  const [color, setColor] = useState('#38bdf8');
  const [size, setSize] = useState(4);
  const [opacity, setOpacity] = useState(1);
  const [activeLayerId, setActiveLayerId] = useState('layer-ink');
  const [viewport, setViewport] = useState<Viewport>({ x: 100, y: 80, zoom: 1 });
  const [jumpPageInput, setJumpPageInput] = useState('1');
  const pageInputFocusedRef = useRef(false);

  const [undoStack, setUndoStack] = useState<NotebookDocument[]>([]);
  const [redoStack, setRedoStack] = useState<NotebookDocument[]>([]);

  const [showLayers, setShowLayers] = useState(false);
  const [showMathModal, setShowMathModal] = useState(false);
  const [editingMathObj, setEditingMathObj] = useState<MathObject | null>(null);
  const [showSimPicker, setShowSimPicker] = useState(false);
  const [showSimBuilder, setShowSimBuilder] = useState(false);
  const [editingSimObj, setEditingSimObj] = useState<SimulationObject | null>(null);
  const [showGraphModal, setShowGraphModal] = useState(false);
  const [editingGraphObj, setEditingGraphObj] = useState<GraphObject | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [selectedStrokeIds, setSelectedStrokeIds] = useState<string[]>([]);
  const [showInkModal, setShowInkModal] = useState(false);
  const [inkModalStrokes, setInkModalStrokes] = useState<Stroke[]>([]);
  const [inkPreviewUrl, setInkPreviewUrl] = useState('');
  const [inkLoading, setInkLoading] = useState(false);
  const [inkResult, setInkResult] = useState<InkRecognitionApiResult | null>(null);
  const [showSketchImport, setShowSketchImport] = useState(false);
  const [sketchImportFile, setSketchImportFile] = useState<File | null>(null);
  const [showDocModal, setShowDocModal] = useState<'create' | 'manage' | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [capturingDesmosForExport, setCapturingDesmosForExport] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [viewMode, setViewMode] = useState<'dashboard' | 'editor'>(() => {
    if (initialSheetId) return 'editor';
    if (typeof window === 'undefined') return 'dashboard';
    const p = new URLSearchParams(window.location.search);
    return p.get('notebook') || p.get('code') ? 'editor' : 'dashboard';
  });
  const [publicShareInfo, setPublicShareInfo] = useState<{
    notebookId: string;
    title: string;
    ownerName: string;
    shareRole: ShareLinkRole;
    shareCode?: string;
  } | null>(null);
  const [showKeybinds, setShowKeybinds] = useState(false);
  const [keybinds, setKeybinds] = useState<KeybindMap>(() => {
    if (typeof window === 'undefined') return getDefaultKeybinds();
    try {
      const cached = localStorage.getItem('axiomboard_keybinds');
      return cached ? mergeKeybinds(JSON.parse(cached)) : getDefaultKeybinds();
    } catch {
      return getDefaultKeybinds();
    }
  });
  const [stylusBindings, setStylusBindings] = useState<StylusButtonMap>(() => {
    if (typeof window === 'undefined') return getDefaultStylusBindings();
    try {
      const cached = localStorage.getItem('axiomboard_stylus');
      return cached ? mergeStylusBindings(JSON.parse(cached)) : getDefaultStylusBindings();
    } catch {
      return getDefaultStylusBindings();
    }
  });
  const [doubleClickEquation, setDoubleClickEquation] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const cached = localStorage.getItem('axiomboard_dblclick_equation');
      return cached === null ? true : cached === 'true';
    } catch {
      return true;
    }
  });
  const [fixedPenSize, setFixedPenSize] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('axiomboard_fixed_pen_size') === 'true';
    } catch {
      return false;
    }
  });
  const [middleClickPan, setMiddleClickPan] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('axiomboard_middle_click_pan') === 'true';
    } catch {
      return false;
    }
  });
  const [toast, setToast] = useState('');

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);

  const collabRef = useRef<CollabClient | null>(null);
  const liveSimStates = useRef<Map<string, any>>(new Map());
  const liveGraphTimes = useRef<Map<string, number>>(new Map());
  const savedViewStatesRef = useRef<Record<string, UserNotebookViewState>>({});
  const restoredNbRef = useRef<string | null>(null);
  const wsInitNbRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  }, []);

  const navigateToSheet = useCallback(
    (sheetId: string, code?: string, replace = false) => {
      restoredNbRef.current = null;
      setActiveNbId(sheetId);
      setViewMode('editor');
      const qs = code ? `?code=${encodeURIComponent(code)}` : '';
      const target = `/sheet/${encodeURIComponent(sheetId)}${qs}`;
      if (replace) router.replace(target);
      else router.push(target);
    },
    [router]
  );

  useEffect(() => {
    if (initialSheetId) {
      restoredNbRef.current = null;
      setActiveNbId(initialSheetId);
      setViewMode('editor');
    } else {
      setViewMode((cur) => {
        if (typeof window !== 'undefined') {
          const p = new URLSearchParams(window.location.search);
          if (p.get('notebook') || p.get('code')) return cur;
        }
        return 'dashboard';
      });
    }
  }, [initialSheetId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlNb = params.get('notebook') || undefined;
    const urlCode = params.get('code') || undefined;
    const targetNb = initialSheetId || urlNb;

    // Normalize legacy `/?notebook=<id>&code=<code>` URL to `/sheet/<id>?code=<code>`
    if (!initialSheetId && urlNb) {
      const qs = urlCode ? `?code=${encodeURIComponent(urlCode)}` : '';
      router.replace(`/sheet/${encodeURIComponent(urlNb)}${qs}`);
    }

    if (getStoredToken()) {
      api
        .me()
        .then((res) => {
          setUser(res.user);
          if (res.user.isGuest && res.user.guestNotebookId) {
            setActiveNbId(res.user.guestNotebookId);
            setViewMode('editor');
            if (!initialSheetId) {
              const qs = urlCode ? `?code=${encodeURIComponent(urlCode)}` : '';
              router.replace(`/sheet/${encodeURIComponent(res.user.guestNotebookId)}${qs}`);
            }
          } else if (targetNb || urlCode) {
            if (targetNb) setActiveNbId(targetNb);
            setViewMode('editor');
          }
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) {
            setStoredToken(null);
          }
        })
        .finally(() => setAuthChecked(true));
      return;
    }

    if (targetNb || urlCode) {
      api
        .inspectPublicShare(targetNb, urlCode)
        .then(async (info) => {
          setPublicShareInfo({ ...info, shareCode: urlCode });
          // Automatically enter as guest for public viewing when enabled for everyone
          const guestRes = await api.joinAsGuest({
            notebookId: info.notebookId,
            shareCode: urlCode,
          });
          setStoredToken(guestRes.token);
          setUser(guestRes.user);
          setActiveNbId(guestRes.notebookId);
          setViewMode('editor');
          if (!initialSheetId) {
            const qs = urlCode ? `?code=${encodeURIComponent(urlCode)}` : '';
            router.replace(`/sheet/${encodeURIComponent(guestRes.notebookId)}${qs}`);
          }
        })
        .catch(() => {})
        .finally(() => setAuthChecked(true));
      return;
    }

    setAuthChecked(true);
  }, [initialSheetId, router]);

  const refreshNotebooks = useCallback(
    async (selectId?: string) => {
      const params = new URLSearchParams(window.location.search);
      const urlCode = params.get('code');
      const urlNb = params.get('notebook');
      if (urlCode) {
        await api.joinNotebook(urlCode).catch(() => {});
      }
      const [res, userState] = await Promise.all([
        api.listNotebooks(),
        api.getUserState().catch(() => ({ activeNotebookId: null, notebooks: {} })),
      ]);
      savedViewStatesRef.current = { ...userState.notebooks, ...savedViewStatesRef.current };
      setNotebooks(res.notebooks);

      const savedNbValid =
        userState.activeNotebookId && res.notebooks.some((n) => n.id === userState.activeNotebookId)
          ? userState.activeNotebookId
          : null;
      const targetId = selectId || initialSheetId || urlNb || savedNbValid || res.notebooks[0]?.id || null;
      if (targetId) {
        setActiveNbId(targetId);
      }
      if (!initialSheetId && !selectId && urlCode && !urlNb && targetId) {
        router.replace(`/sheet/${encodeURIComponent(targetId)}?code=${encodeURIComponent(urlCode)}`);
      }
    },
    [initialSheetId, router]
  );

  useEffect(() => {
    if (user && !user.isGuest) {
      refreshNotebooks().catch(console.error);
      api
        .getKeybinds()
        .then((res) => {
          if (res.keybinds) {
            const merged = mergeKeybinds(res.keybinds);
            setKeybinds(merged);
            localStorage.setItem('axiomboard_keybinds', JSON.stringify(merged));
          }
        })
        .catch(() => {});
    }
  }, [user, refreshNotebooks]);

  // Keep user presence active in Admin online list across Dashboard & Editor
  useEffect(() => {
    if (!user || user.isGuest) return;
    api.presenceHeartbeat().catch(() => {});
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        api.presenceHeartbeat().catch(() => {});
      }
    }, 25_000);
    return () => clearInterval(timer);
  }, [user]);

  const handleUpdateKeybinds = useCallback((next: KeybindMap) => {
    setKeybinds(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('axiomboard_keybinds', JSON.stringify(next));
    }
    api.updateKeybinds(next).catch(() => {});
  }, []);

  const applySavedViewForNotebook = useCallback((nbId: string, loadedDoc: NotebookDocument) => {
    if (restoredNbRef.current === nbId) return;
    restoredNbRef.current = nbId;
    const saved = savedViewStatesRef.current[nbId];
    if (saved) {
      const stageW = typeof window !== 'undefined' ? window.innerWidth : 1200;
      const stageH = typeof window !== 'undefined' ? Math.max(300, window.innerHeight - 52) : 748;
      const z = Math.max(0.1, Math.min(30, saved.zoom || 1));
      setViewport({
        x: stageW / 2 - saved.centerX * z,
        y: stageH / 2 - saved.centerY * z,
        zoom: z,
      });
      if (saved.activeLayerId && loadedDoc.layers.some((l) => l.id === saved.activeLayerId)) {
        setActiveLayerId(saved.activeLayerId);
      } else {
        setActiveLayerId(loadedDoc.layers[1]?.id || loadedDoc.layers[0]?.id || 'layer-ink');
      }
      if (saved.activeTool) setTool(saved.activeTool as ToolType);
      if (saved.color) setColor(saved.color);
      if (typeof saved.size === 'number') setSize(saved.size);
      if (typeof saved.opacity === 'number') setOpacity(saved.opacity);
    } else {
      setViewport({ x: 100, y: 80, zoom: 1 });
      setActiveLayerId(loadedDoc.layers[1]?.id || loadedDoc.layers[0]?.id || 'layer-ink');
    }
  }, []);

  useEffect(() => {
    if (!user || !activeNbId) return;
    let cancelled = false;
    wsInitNbRef.current = null;

    const client = new CollabClient(activeNbId, {
      onInit: (initDoc, initRole, initPresence, meta) => {
        if (cancelled) return;
        const firstLoad = wsInitNbRef.current !== activeNbId;
        wsInitNbRef.current = activeNbId;
        if (meta?.shareCode !== undefined) setShareCode(meta.shareCode);
        if (meta?.shareRole !== undefined) setShareRole(meta.shareRole);
        setDoc(initDoc);
        setRole(initRole);
        setPeers(initPresence);
        applySavedViewForNotebook(activeNbId, initDoc);
        if (firstLoad) {
          setUndoStack([]);
          setRedoStack([]);
        }
      },
      onSyncDoc: (nextDoc) => {
        if (!cancelled) setDoc(nextDoc);
      },
      onOp: (op) => {
        if (!cancelled) setDoc((cur) => (cur ? applyOpToDoc(cur, op) : cur));
      },
      onPresence: (p) => {
        if (!cancelled) setPeers(p);
      },
      onCursor: (peer) => {
        if (!cancelled) {
          setPeers((prev) => {
            const exists = prev.some((x) => x.clientId === peer.clientId);
            return exists
              ? prev.map((x) => (x.clientId === peer.clientId ? { ...x, ...peer } : x))
              : [...prev, peer];
          });
        }
      },
      onLiveStroke: (clientId, stroke) => {
        if (!cancelled) {
          setRemoteLiveStrokes((prev) => {
            const next = { ...prev };
            if (!stroke) delete next[clientId];
            else next[clientId] = stroke;
            return next;
          });
        }
      },
      onStatus: (s) => {
        if (!cancelled) setWsStatus(s);
      },
      onPendingChange: (count) => {
        if (!cancelled) setPendingOpsCount(count);
      },
    });

    collabRef.current = client;

    // Only fall back to full HTTP document load if WS doesn't deliver init within 750ms
    const fallbackTimer = window.setTimeout(() => {
      if (cancelled || wsInitNbRef.current === activeNbId) return;
      api
        .getNotebook(activeNbId)
        .then((meta) => {
          if (cancelled || wsInitNbRef.current === activeNbId || !meta.document) return;
          setShareCode(meta.shareCode);
          setShareRole(meta.shareRole);
          setRole(meta.role);
          const reconciled = client.reconcileDoc(meta.document);
          setDoc(reconciled);
          applySavedViewForNotebook(activeNbId, reconciled);
          setUndoStack([]);
          setRedoStack([]);
        })
        .catch((err) => {
          if (!cancelled) showToast(err.message);
        });
    }, 750);

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      client.disconnect();
      collabRef.current = null;
    };
  }, [user, activeNbId, showToast, applySavedViewForNotebook]);

  // Compute device-independent world center for exact cross-device resume
  const buildViewStatePayload = useCallback(() => {
    if (!activeNbId) return null;
    const stageW = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const stageH = typeof window !== 'undefined' ? Math.max(300, window.innerHeight - 52) : 748;
    const z = Math.max(0.1, viewport.zoom || 1);
    const centerX = (stageW / 2 - viewport.x) / z;
    const centerY = (stageH / 2 - viewport.y) / z;
    return {
      activeNotebookId: activeNbId,
      notebookId: activeNbId,
      centerX,
      centerY,
      zoom: z,
      activeLayerId,
      activeTool: tool,
      color,
      size,
      opacity,
    };
  }, [activeNbId, viewport, activeLayerId, tool, color, size, opacity]);

  // Persist view state automatically (debounced) & on page hide / tab close
  useEffect(() => {
    if (!user || !activeNbId || restoredNbRef.current !== activeNbId) return;
    const payload = buildViewStatePayload();
    if (!payload) return;
    savedViewStatesRef.current[activeNbId] = payload;

    const timer = window.setTimeout(() => {
      if (wsStatus === 'connected' && collabRef.current) {
        collabRef.current.sendViewState({
          centerX: payload.centerX,
          centerY: payload.centerY,
          zoom: payload.zoom,
          activeLayerId: payload.activeLayerId,
          activeTool: payload.activeTool as ToolType,
          color: payload.color,
          size: payload.size,
          opacity: payload.opacity,
        });
      } else {
        api.saveUserState(payload).catch(() => {});
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [user, activeNbId, wsStatus, buildViewStatePayload]);

  useEffect(() => {
    if (!user || !activeNbId) return;
    const flushBeacon = () => {
      collabRef.current?.flushPendingWithBeacon();
      if (restoredNbRef.current !== activeNbId) return;
      const payload = buildViewStatePayload();
      if (payload) sendUserStateBeacon(payload);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushBeacon();
    };
    window.addEventListener('pagehide', flushBeacon);
    window.addEventListener('beforeunload', flushBeacon);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushBeacon);
      window.removeEventListener('beforeunload', flushBeacon);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, activeNbId, buildViewStatePayload]);

  const mutateDoc = useCallback((op: CollabOp, recordUndo = true) => {
    setDoc((cur) => {
      if (!cur) return cur;
      if (recordUndo) {
        setUndoStack((s) => [...s.slice(-49), cur]);
        setRedoStack([]);
      }
      return applyOpToDoc(cur, op);
    });
    collabRef.current?.sendOp(op);
  }, []);

  const mutateDocBatch = useCallback((ops: CollabOp[], recordUndo = true) => {
    if (ops.length === 0) return;
    setDoc((cur) => {
      if (!cur) return cur;
      if (recordUndo) {
        setUndoStack((s) => [...s.slice(-49), cur]);
        setRedoStack([]);
      }
      return ops.reduce(applyOpToDoc, cur);
    });
    collabRef.current?.sendOpsBatch(ops);
  }, []);

  const handleConvertStrokesToMath = useCallback(
    async (explicitIds?: string[]) => {
      if (!doc) return;
      let targetStrokes: Stroke[] = [];
      if (explicitIds && explicitIds.length > 0) {
        const idSet = new Set(explicitIds);
        targetStrokes = doc.strokes.filter((s) => idSet.has(s.id));
      } else {
        targetStrokes = clusterLatestInkGroup(doc.strokes, activeLayerId);
      }

      if (targetStrokes.length === 0) {
        setTool('fountain');
        showToast('Write a handwritten equation first, or circle strokes with the Lasso tool.');
        return;
      }

      setSelectedStrokeIds(targetStrokes.map((s) => s.id));
      setInkModalStrokes(targetStrokes);
      setInkPreviewUrl(renderStrokesToImageDataUrl(targetStrokes, 'dark'));

      const offline = recognizeInkStrokesOffline(targetStrokes);
      setInkResult({
        latex: offline.latex,
        candidates: offline.candidates,
        provider: offline.provider,
        configuredAiProvider: null,
      });
      setShowInkModal(true);
      setInkLoading(true);

      try {
        const ocrImageUrl = renderStrokesToImageDataUrl(targetStrokes, 'light');
        const apiRes = await api.recognizeInkToMath({
          imageDataUrl: ocrImageUrl,
          strokes: targetStrokes.map((s) => ({
            points: s.points.map((p) => ({ x: p.x, y: p.y })),
          })),
        });
        setInkResult(apiRes);
      } catch {
        // Keep instant offline recognition result
      } finally {
        setInkLoading(false);
      }
    },
    [doc, activeLayerId, showToast]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0 || !doc) return stack;
      const prev = stack[stack.length - 1];
      setRedoStack((r) => [...r, doc]);
      setDoc(prev);
      const deltaOps = diffDocsToOps(doc, prev);
      if (deltaOps.length > 0) {
        collabRef.current?.sendOpsBatch(deltaOps);
      }
      return stack.slice(0, -1);
    });
  }, [doc]);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0 || !doc) return stack;
      const next = stack[stack.length - 1];
      setUndoStack((u) => [...u, doc]);
      setDoc(next);
      const deltaOps = diffDocsToOps(doc, next);
      if (deltaOps.length > 0) {
        collabRef.current?.sendOpsBatch(deltaOps);
      }
      return stack.slice(0, -1);
    });
  }, [doc]);

  const zoomByFactor = useCallback((factor: number) => {
    const el = canvasWrapRef.current;
    const cx = el ? el.clientWidth / 2 : typeof window !== 'undefined' ? window.innerWidth / 2 : 640;
    const cy = el ? el.clientHeight / 2 : typeof window !== 'undefined' ? window.innerHeight / 2 : 400;
    setViewport((v) => {
      const nextZoom = Math.max(0.1, Math.min(30, v.zoom * factor));
      const ratio = nextZoom / v.zoom;
      return {
        zoom: nextZoom,
        x: cx - (cx - v.x) * ratio,
        y: cy - (cy - v.y) * ratio,
      };
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable ||
        target?.tagName === 'MATH-FIELD' ||
        Boolean(target?.closest?.('math-field, .ab-desmos-inline-wrap'))
      ) {
        return;
      }

      const modalOpen =
        showMathModal ||
        showInkModal ||
        showSketchImport ||
        showDocModal !== null ||
        showKeybinds ||
        showSimPicker ||
        showSimBuilder ||
        showGraphModal ||
        showExport ||
        showShare ||
        showAdmin;
      if (!user || modalOpen) return;

      const actionId = matchKeybind(e, keybinds);
      if (!actionId) return;
      e.preventDefault();

      if (actionId.startsWith('tool.')) {
        setTool(actionId.slice(5) as ToolType);
        return;
      }

      const isEditor = role !== 'viewer' && role !== 'commenter';
      switch (actionId) {
        case 'action.undo':
          if (isEditor) handleUndo();
          break;
        case 'action.redo':
          if (isEditor) handleRedo();
          break;
        case 'action.openMath':
          if (isEditor) insertInlineEquationBox();
          break;
        case 'action.inkToMath':
          if (isEditor) handleConvertStrokesToMath(selectedStrokeIds);
          break;
        case 'action.openGraph':
          if (isEditor) {
            setEditingGraphObj(null);
            setShowGraphModal(true);
          }
          break;
        case 'action.insertDesmos2d':
          if (isEditor) quickInsertDesmos('2d');
          break;
        case 'action.insertDesmos3d':
          if (isEditor) quickInsertDesmos('3d');
          break;
        case 'action.insertDesmosSci':
          if (isEditor) quickInsertDesmos('scientific');
          break;
        case 'action.openSim':
          if (isEditor) setShowSimPicker(true);
          break;
        case 'action.importSketch':
          if (isEditor) {
            setSketchImportFile(null);
            setShowSketchImport(true);
          }
          break;
        case 'action.uploadMedia':
          if (isEditor) fileInputRef.current?.click();
          break;
        case 'action.openExport':
          setShowExport(true);
          break;
        case 'action.openShare':
          setShowShare(true);
          break;
        case 'action.toggleLayers':
          setShowLayers((v) => !v);
          break;
        case 'action.openKeybinds':
          setShowKeybinds(true);
          break;
        case 'action.zoomIn':
          zoomByFactor(1.15);
          break;
        case 'action.zoomOut':
          zoomByFactor(0.85);
          break;
        case 'action.zoomReset':
          setViewport({ x: 100, y: 80, zoom: 1 });
          break;
        case 'action.brushLarger':
          setSize((s) => Math.min(36, s + 2));
          break;
        case 'action.brushSmaller':
          setSize((s) => Math.max(1, s - 2));
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    keybinds,
    handleUndo,
    handleRedo,
    handleConvertStrokesToMath,
    selectedStrokeIds,
    user,
    role,
    showMathModal,
    showInkModal,
    showSketchImport,
    showDocModal,
    showKeybinds,
    showSimPicker,
    showSimBuilder,
    showGraphModal,
    showExport,
    showShare,
    showAdmin,
    zoomByFactor,
  ]);

  useEffect(() => {
    if (!doc || doc.mode !== 'paged' || pageInputFocusedRef.current) return;
    const stageH = canvasWrapRef.current?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight - 56 : 720);
    const centerWorldY = (stageH * 0.4 - viewport.y) / viewport.zoom;
    const curPage = getPageNumberAtWorldY(doc, centerWorldY);
    setJumpPageInput(String(curPage));
  }, [doc, viewport.y, viewport.zoom]);

  const jumpToPage = (pageNum: number) => {
    if (!doc) return;
    const p = Math.max(1, Math.floor(pageNum || 1));
    if (p > doc.pageCount && doc.infinitePages !== false) {
      mutateDoc({ kind: 'update-meta', pageCount: p }, false);
    }
    setJumpPageInput(String(p));
    const targetWorldY = PAGE_OFFSET_Y + (p - 1) * getPageStride(doc);
    const stageW = canvasWrapRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1200);
    setViewport((vp) => ({
      ...vp,
      x: Math.max(40, (stageW - doc.pageWidth * vp.zoom) * 0.5),
      y: 40 - targetWorldY * vp.zoom,
    }));
  };

  const ingestFile = useCallback(
    async (file: File, worldPt?: { x: number; y: number }) => {
      if (!doc || !activeNbId) return;
      const detectedSketch = detectSketchSource(file.name, file.type);
      if (
        detectedSketch === 'svg' ||
        detectedSketch === 'concepts' ||
        detectedSketch === 'freeform' ||
        detectedSketch === 'excalidraw' ||
        detectedSketch === 'xournalpp'
      ) {
        setSketchImportFile(file);
        setShowSketchImport(true);
        return;
      }

      const cx = worldPt ? worldPt.x : (window.innerWidth / 2 - viewport.x) / viewport.zoom - 220;
      const cy = worldPt ? worldPt.y : (window.innerHeight / 2 - viewport.y) / viewport.zoom - 150;

      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        showToast(`Rendering PDF "${file.name}"...`);
        try {
          const pages = await renderPdfFileToImages(file);
          let yOffset = cy;
          for (const pg of pages) {
            const uploaded = await api.uploadMedia({
              dataUrl: pg.dataUrl,
              filename: `${file.name.replace(/\.pdf$/i, '')}_page_${pg.pageNumber}.png`,
              notebookId: activeNbId,
              category: 'image',
            });
            mutateDoc({
              kind: 'upsert-object',
              object: {
                id: `pdf-${Date.now().toString(36)}-${pg.pageNumber}`,
                layerId: doc.layers[0]?.id || activeLayerId,
                type: 'image',
                x: cx,
                y: yOffset,
                width: pg.width,
                height: pg.height,
                src: uploaded.url,
                originalFilename: uploaded.savedFilename,
                storagePath: uploaded.storagePath,
                isPdfPage: true,
                pageNumber: pg.pageNumber,
              },
            });
            yOffset += pg.height + 28;
          }
          showToast(`Imported ${pages.length} PDF page(s) for annotation!`);
        } catch (err: any) {
          showToast(`PDF error: ${err?.message || 'failed'}`);
        }
        return;
      }

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });

      const originalName =
        file.name && file.name !== 'image.png'
          ? file.name
          : `screenshot-${new Date().toISOString().replace(/[:.]/g, '-')}.${file.type.split('/')[1] || 'png'}`;

      showToast(`Saving "${originalName}"...`);
      try {
        const uploaded = await api.uploadMedia({
          dataUrl,
          filename: originalName,
          notebookId: activeNbId,
        });

        if (uploaded.category === 'image') {
          const nat = await new Promise<{ w: number; h: number }>((resolve) => {
            const probe = new Image();
            probe.onload = () => resolve({ w: probe.naturalWidth || 480, h: probe.naturalHeight || 340 });
            probe.onerror = () => resolve({ w: 480, h: 340 });
            probe.src = dataUrl;
          });
          const fit = Math.min(1, 520 / Math.max(1, nat.w), 400 / Math.max(1, nat.h));
          const rawW = Math.max(100, Math.round(nat.w * fit));
          const rawH = Math.max(80, Math.round(nat.h * fit));
          const placed = clampRectToPagedBounds(doc, cx, cy, rawW, rawH);
          const scaleAdj = placed.width / Math.max(1, rawW);
          mutateDoc({
            kind: 'upsert-object',
            object: {
              id: `img-${Date.now().toString(36)}`,
              layerId: activeLayerId,
              type: 'image',
              x: placed.x,
              y: placed.y,
              width: placed.width,
              height: Math.round(rawH * scaleAdj),
              src: uploaded.url,
              originalFilename: uploaded.savedFilename,
              storagePath: uploaded.storagePath,
              alt: uploaded.savedFilename,
            },
          });
        } else if (uploaded.category === 'video') {
          mutateDoc({
            kind: 'upsert-object',
            object: {
              id: `vid-${Date.now().toString(36)}`,
              layerId: activeLayerId,
              type: 'video',
              x: cx,
              y: cy,
              width: 500,
              height: 320,
              src: uploaded.url,
              originalFilename: uploaded.savedFilename,
              storagePath: uploaded.storagePath,
              mimeType: uploaded.mimeType,
            },
          });
        } else {
          mutateDoc({
            kind: 'upsert-object',
            object: {
              id: `file-${Date.now().toString(36)}`,
              layerId: activeLayerId,
              type: 'file',
              x: cx,
              y: cy,
              width: 320,
              height: 82,
              src: uploaded.url,
              originalFilename: uploaded.savedFilename,
              storagePath: uploaded.storagePath,
              mimeType: uploaded.mimeType,
              sizeBytes: uploaded.sizeBytes,
            },
          });
        }
        showToast(`Saved "${uploaded.savedFilename}" to storage`);
      } catch (err: any) {
        showToast(err?.message || 'Upload failed');
      }
    },
    [doc, activeNbId, viewport, activeLayerId, mutateDoc, showToast]
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            ingestFile(file);
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [ingestFile]);

  const handleLogout = async () => {
    const payload = buildViewStatePayload();
    if (payload) {
      await api.saveUserState(payload).catch(() => {});
    }
    await api.logout().catch(() => {});
    savedViewStatesRef.current = {};
    restoredNbRef.current = null;
    setStoredToken(null);
    setUser(null);
    setDoc(null);
  };

  if (!authChecked) {
    return <div className="ab-loading">Connecting to AxiomBoard...</div>;
  }

  if (!user) {
    return (
      <AuthModal
        publicShare={publicShareInfo}
        onAuthenticated={(u, guestNbId) => {
          setUser(u);
          if (u.isGuest && guestNbId) {
            navigateToSheet(guestNbId, undefined, true);
          } else if (initialSheetId) {
            setActiveNbId(initialSheetId);
            setViewMode('editor');
          } else {
            const p = new URLSearchParams(window.location.search);
            const nbParam = p.get('notebook');
            const codeParam = p.get('code') || undefined;
            if (nbParam) {
              navigateToSheet(nbParam, codeParam, true);
            } else {
              setViewMode(codeParam ? 'editor' : 'dashboard');
            }
          }
        }}
      />
    );
  }

  const readOnly = role === 'viewer' || role === 'commenter';
  const canComment = role === 'owner' || role === 'editor' || role === 'commenter';
  const anyModalOpen =
    showMathModal ||
    showInkModal ||
    showSketchImport ||
    showDocModal !== null ||
    showKeybinds ||
    showSimPicker ||
    showSimBuilder ||
    showGraphModal ||
    (showExport && !capturingDesmosForExport) ||
    showShare ||
    showAdmin ||
    showCameraModal;

  const prepareAutoDesmosSnapshots = async (missingIds: string[]): Promise<Record<string, string>> => {
    if (!doc || missingIds.length === 0) return {};
    const origVp = viewport;
    setCapturingDesmosForExport(true);
    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await new Promise((r) => setTimeout(r, 120));
      return await captureMultipleDesmosCards(missingIds, {
        panToCard: async (cardId) => {
          const target = doc.objects.find((o) => o.id === cardId);
          if (!target) return;
          const z = origVp.zoom;
          setViewport({
            zoom: z,
            x: Math.round(window.innerWidth * 0.5 - (target.x + target.width * 0.5) * z),
            y: Math.round(window.innerHeight * 0.52 - (target.y + target.height * 0.5) * z),
          });
          await new Promise((r) => setTimeout(r, 80));
        },
        restoreViewport: async () => {
          setViewport(origVp);
        },
      });
    } finally {
      setViewport(origVp);
      setCapturingDesmosForExport(false);
    }
  };

  const consumeManualDesmosSnapshots = (manualIds: string[]) => {
    if (!doc || manualIds.length === 0) return;
    const ops: CollabOp[] = [];
    for (const id of manualIds) {
      const obj = doc.objects.find((o) => o.id === id);
      if (obj && obj.type === 'desmos' && obj.snapshotDataUrl) {
        const { snapshotDataUrl: _consumed, ...rest } = obj;
        ops.push({ kind: 'upsert-object', object: rest });
      }
    }
    if (ops.length > 0) {
      mutateDocBatch(ops);
    }
  };

  const handleUpdateStylusBindings = (next: StylusButtonMap) => {
    setStylusBindings(next);
    try {
      localStorage.setItem('axiomboard_stylus', JSON.stringify(next));
    } catch {}
  };

  const handleUpdateDoubleClickEquation = (enabled: boolean) => {
    setDoubleClickEquation(enabled);
    try {
      localStorage.setItem('axiomboard_dblclick_equation', String(enabled));
    } catch {}
  };

  const handleToggleFixedPenSize = (fixed: boolean) => {
    setFixedPenSize(fixed);
    try {
      localStorage.setItem('axiomboard_fixed_pen_size', String(fixed));
    } catch {}
  };

  const handleUpdateMiddleClickPan = (enabled: boolean) => {
    setMiddleClickPan(enabled);
    try {
      localStorage.setItem('axiomboard_middle_click_pan', String(enabled));
    } catch {}
  };

  const insertInlineEquationBox = () => {
    if (!doc) return;
    const pos = findNonOverlappingPos(420, 96);
    const id = `math-${Date.now().toString(36)}`;
    mutateDoc({
      kind: 'upsert-object',
      object: {
        id,
        layerId: activeLayerId,
        type: 'math',
        x: pos.x,
        y: pos.y,
        width: 420,
        height: 96,
        latex: '',
        color: '#f1f5f9',
        fontSize: 22,
        displayMode: true,
        background: 'rgba(15, 23, 42, 0.82)',
      },
    });
    setAutoFocusMathTrigger({ id, nonce: Date.now() });
  };

  const quickInsertDesmos = (dimension: '2d' | '3d' | 'scientific') => {
    if (!doc) return;
    const isSci = dimension === 'scientific';
    const w = isSci ? 520 : 640;
    const h = isSci ? 390 : 420;
    const pos = findNonOverlappingPos(w, h);
    const url =
      dimension === '3d'
        ? 'https://www.desmos.com/3d'
        : isSci
          ? 'https://www.desmos.com/scientific'
          : 'https://www.desmos.com/calculator';
    const title =
      dimension === '3d'
        ? 'Desmos 3D Calculator'
        : isSci
          ? 'Desmos Scientific Calculator'
          : 'Desmos 2D Graphing Calculator';
    mutateDoc({
      kind: 'upsert-object',
      object: {
        id: `desmos-${Date.now().toString(36)}`,
        layerId: activeLayerId,
        type: 'desmos',
        dimension,
        title,
        url,
        embedUrl: url,
        x: pos.x,
        y: pos.y,
        width: w,
        height: h,
      },
    });
    showToast(`Inserted live Desmos ${isSci ? 'Scientific' : dimension.toUpperCase()} calculator!`);
  };

  const findNonOverlappingPos = (w: number, h: number) => {
    const baseX = (window.innerWidth / 2 - viewport.x) / viewport.zoom - w / 2;
    const baseY = (window.innerHeight / 2 - viewport.y) / viewport.zoom - h / 2;
    if (!doc) return { x: baseX, y: baseY };
    const clampPos = (cx: number, cy: number) => clampRectToPagedBounds(doc, cx, cy, w, h);
    const offsets = [
      [0, 0],
      [w * 0.6, -h * 0.35],
      [-w * 0.6, -h * 0.35],
      [w * 0.6, h * 0.45],
      [-w * 0.6, h * 0.45],
      [0, h * 0.75],
      [0, -h * 0.75],
      [w * 1.15, 0],
      [-w * 1.15, 0],
    ];
    for (const [ox, oy] of offsets) {
      const candidate = clampPos(baseX + ox, baseY + oy);
      const cx = candidate.x;
      const cy = candidate.y;
      const collides = doc.objects.some((o) => {
        const nearCorner = Math.abs(o.x - cx) < 64 && Math.abs(o.y - cy) < 64;
        const ix = Math.max(0, Math.min(cx + w, o.x + o.width) - Math.max(cx, o.x));
        const iy = Math.max(0, Math.min(cy + h, o.y + o.height) - Math.max(cy, o.y));
        const overlapRatio = (ix * iy) / Math.max(1, w * h);
        return nearCorner || overlapRatio > 0.35;
      });
      if (!collides) return { x: cx, y: cy };
    }
    const n = doc.objects.length % 8;
    const fallback = clampPos(baseX + n * 48, baseY + n * 48);
    return { x: fallback.x, y: fallback.y };
  };

  return (
    <div className="ab-app">
      {!user.isGuest && viewMode === 'dashboard' ? (
        <DashboardView
          user={user}
          notebooks={notebooks}
          onOpenNotebook={(id) => {
            navigateToSheet(id);
          }}
          onQuickCreate={async (opts) => {
            const res = await api.createNotebook(opts.title, opts);
            await refreshNotebooks(res.notebook.id);
            navigateToSheet(res.notebook.id);
            showToast(`Created "${res.notebook.title}"!`);
          }}
          onOpenCustomCreate={() => setShowDocModal('create')}
          onRenameNotebook={async (id, title) => {
            await api.renameNotebook(id, title);
            if (id === activeNbId) {
              mutateDoc({ kind: 'update-meta', title }, false);
            }
            setNotebooks((prev) => prev.map((n) => (n.id === id ? { ...n, title } : n)));
            showToast(`Renamed sheet to "${title}"`);
          }}
          onDeleteNotebook={async (id) => {
            await api.deleteNotebook(id);
            await refreshNotebooks(id === activeNbId ? undefined : activeNbId || undefined);
            showToast('Deleted sheet.');
          }}
          onJoinByCode={async (code) => {
            const res = await api.joinNotebook(code);
            await refreshNotebooks(res.notebookId);
            navigateToSheet(res.notebookId);
            showToast(`Joined "${res.title}"!`);
          }}
          onOpenKeybinds={() => setShowKeybinds(true)}
          onOpenAdmin={user.isAdmin ? () => setShowAdmin(true) : undefined}
          onLogout={handleLogout}
          onToast={showToast}
        />
      ) : (
        <>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="ab-hidden"
            onChange={(e) => {
              if (e.target.files) {
                Array.from(e.target.files).forEach((f) => ingestFile(f));
                e.target.value = '';
              }
            }}
          />
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf"
            className="ab-hidden"
            onChange={(e) => {
              if (e.target.files?.[0]) {
                ingestFile(e.target.files[0]);
                e.target.value = '';
              }
            }}
          />

          <header className="ab-topbar">
            <div className="ab-topbar__left">
              {!user.isGuest ? (
                <button
                  type="button"
                  onClick={() => {
                    refreshNotebooks(activeNbId || undefined).catch(() => {});
                    setViewMode('dashboard');
                    router.push('/');
                  }}
                  title="Back to Sheets Dashboard"
                  aria-label="Back to Sheets Dashboard"
                  className="ab-btn ab-btn--secondary ab-btn--sm"
                  style={{ padding: '4px 8px', gap: 5, flexShrink: 0 }}
                >
                  <LayoutGrid size={14} color="#38bdf8" />
                  <span className="ab-hide-mobile">Sheets</span>
                </button>
              ) : (
                <div className="ab-topbar__brand" title="Guest Viewer">
                  <Atom size={17} />
                </div>
              )}
              {user.isGuest ? (
                <div className="ab-row" style={{ gap: 6, minWidth: 0 }}>
                  <span className="ab-truncate" style={{ fontSize: 13, fontWeight: 700, maxWidth: 180 }}>
                    {doc?.title || 'Shared Sheet'}
                  </span>
                  <span className="ab-badge ab-badge--emerald" style={{ fontSize: 10 }}>
                    Guest ({role})
                  </span>
                </div>
              ) : (
                <>
                  <select
                    aria-label="Select Notebook"
                    value={activeNbId || ''}
                    onChange={(e) => navigateToSheet(e.target.value)}
                    className="ab-topbar__select"
                  >
                    {notebooks.map((nb) => (
                      <option key={nb.id} value={nb.id}>
                        {nb.title}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => setShowDocModal('manage')}
                    title="Rename or Manage Sheets"
                    aria-label="Rename or Manage Sheets"
                    className="ab-btn ab-btn--secondary ab-btn--icon"
                  >
                    <Edit3 size={14} />
                  </button>
                  <button
                    onClick={() => setShowDocModal('create')}
                    title="New Document / Sheet"
                    aria-label="New Notebook"
                    className="ab-btn ab-btn--secondary ab-btn--icon"
                  >
                    <Plus size={15} />
                  </button>
                </>
              )}

          <div className="ab-topbar__divider ab-hide-mobile" />

          <button
            onClick={handleUndo}
            disabled={undoStack.length === 0 || readOnly}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="ab-btn ab-btn--ghost ab-btn--icon"
          >
            <Undo2 size={16} />
          </button>
          <button
            onClick={handleRedo}
            disabled={redoStack.length === 0 || readOnly}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="ab-btn ab-btn--ghost ab-btn--icon"
          >
            <Redo2 size={16} />
          </button>
        </div>

        <div className="ab-topbar__subrow">
          <div className="ab-topbar__center">
            <div className="ab-topbar__pill">
              <button
                onClick={() => zoomByFactor(0.85)}
                className="ab-btn ab-btn--ghost"
                style={{ padding: 2, minHeight: 'auto' }}
                aria-label="Zoom Out"
              >
                <ZoomOut size={14} />
              </button>
              <span className="ab-mono" style={{ width: 40, textAlign: 'center', color: '#e2e8f0' }}>
                {Math.round(viewport.zoom * 100)}%
              </span>
              <button
                onClick={() => zoomByFactor(1.15)}
                className="ab-btn ab-btn--ghost"
                style={{ padding: 2, minHeight: 'auto' }}
                aria-label="Zoom In"
              >
                <ZoomIn size={14} />
              </button>
              <button
                onClick={() => setViewport({ x: 100, y: 80, zoom: 1 })}
                title="Reset View"
                aria-label="Reset View"
                className="ab-btn ab-btn--ghost ab-hide-mobile"
                style={{ padding: 2 }}
              >
                <RotateCcw size={13} />
              </button>

              {doc?.mode === 'paged' && (
                <>
                  <div className="ab-topbar__divider" style={{ height: 14 }} />
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      jumpToPage(Number(jumpPageInput));
                      (document.activeElement as HTMLElement | null)?.blur?.();
                    }}
                    className="ab-topbar__page-jump"
                  >
                    <button
                      type="button"
                      onClick={() => jumpToPage(Math.max(1, (Number(jumpPageInput) || 1) - 1))}
                      className="ab-btn ab-btn--ghost"
                      style={{ padding: 2, minHeight: 'auto' }}
                      aria-label="Previous Page"
                      title="Previous Page"
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <span>Pg</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Go to page number"
                      value={jumpPageInput}
                      onFocus={(e) => {
                        pageInputFocusedRef.current = true;
                        e.currentTarget.select();
                      }}
                      onBlur={() => {
                        pageInputFocusedRef.current = false;
                        const n = Number(jumpPageInput);
                        if (Number.isFinite(n) && n >= 1) {
                          jumpToPage(n);
                        }
                      }}
                      onChange={(e) => setJumpPageInput(e.target.value.replace(/[^\d]/g, ''))}
                      title="Type a page number and press Enter"
                    />
                    <span className="ab-muted ab-hide-mobile">/ {doc.pageCount}</span>
                    <button
                      type="button"
                      onClick={() => jumpToPage((Number(jumpPageInput) || 1) + 1)}
                      className="ab-btn ab-btn--ghost"
                      style={{ padding: 2, minHeight: 'auto' }}
                      aria-label="Next Page"
                      title="Next Page"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </form>
                </>
              )}

              <div className="ab-topbar__divider ab-hide-mobile" style={{ height: 14 }} />
              <span
                className="ab-row"
                style={{ gap: 5 }}
                title={pendingOpsCount > 0 ? `Retaining & syncing ${pendingOpsCount} change(s)` : `${peers.length} online`}
              >
                {wsStatus === 'connected' ? <Wifi size={14} color="#34d399" /> : <WifiOff size={14} color="#fbbf24" />}
                <span className="ab-hide-mobile">
                  {pendingOpsCount > 0 ? `Syncing (${pendingOpsCount})` : `${peers.length} online`}
                </span>
              </span>
            </div>
          </div>

          <div className="ab-topbar__right">
            <button
              onClick={() => setShowCameraModal(true)}
              title="Take Photo or Video (Live Camera / Upload)"
              aria-label="Take Photo or Camera Upload"
              className="ab-btn ab-btn--soft-emerald"
            >
              <Camera size={14} /> <span className="ab-hide-mobile">Camera</span>
            </button>
            <button
              onClick={() => setShowKeybinds(true)}
              title={`Settings & Keyboard Shortcuts${formatShortcutHint(keybinds, 'action.openKeybinds')}`}
              aria-label="Keybinds Settings"
              className="ab-btn ab-btn--secondary ab-btn--sm ab-hide-mobile"
            >
              <Settings size={14} color="#38bdf8" /> <span>Settings</span>
            </button>
            {user.isAdmin && !user.isGuest && (
              <button
                onClick={() => setShowAdmin(true)}
                title="Administrator Console"
                aria-label="Administrator Console"
                className="ab-btn ab-btn--soft-indigo ab-btn--sm ab-hide-mobile"
              >
                <ShieldCheck size={14} color="#c4b5fd" /> <span>Admin</span>
              </button>
            )}
            <button
              onClick={() => setShowLayers((v) => !v)}
              title="Layers & Page Setup"
              aria-label="Layers and Page Setup"
              className={`ab-btn ab-btn--icon ${showLayers ? 'ab-btn--primary' : 'ab-btn--secondary'}`}
            >
              <Layers size={16} />
            </button>
            <button
              onClick={() => setShowShare(true)}
              aria-label="Share Notebook"
              className="ab-btn ab-btn--secondary"
            >
              <Share2 size={14} color="#38bdf8" /> <span className="ab-hide-mobile">Share</span>
            </button>
            <button
              onClick={() => setShowExport(true)}
              aria-label="Export Notebook"
              className="ab-btn ab-btn--primary"
            >
              <Download size={14} /> <span className="ab-hide-mobile">Export</span>
            </button>
            <button
              onClick={handleLogout}
              title={`Sign out (${user.displayName})`}
              aria-label="Sign Out"
              className="ab-btn ab-btn--danger ab-btn--icon ab-hide-mobile"
            >
              <LogOut size={16} />
            </button>
            <div className="ab-mobile-only" style={{ position: 'relative' }}>
              <button
                onClick={() => setShowMobileMenu((v) => !v)}
                aria-label="More Actions"
                title="More Actions"
                className={`ab-btn ab-btn--icon ${showMobileMenu ? 'ab-btn--primary' : 'ab-btn--secondary'}`}
              >
                <MoreVertical size={16} />
              </button>
              {showMobileMenu && (
                <div className="ab-mobile-menu">
                  {doc?.mode === 'paged' && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        jumpToPage(Number(jumpPageInput));
                        setShowMobileMenu(false);
                      }}
                      className="ab-row"
                      style={{ padding: '4px 8px', gap: 6 }}
                    >
                      <span className="ab-muted">Go Pg</span>
                      <input
                        value={jumpPageInput}
                        onChange={(e) => setJumpPageInput(e.target.value)}
                        className="ab-input ab-mono"
                        style={{ width: 58, padding: '4px 6px', fontSize: 13 }}
                      />
                    </form>
                  )}
                  <button
                    onClick={() => {
                      setShowMobileMenu(false);
                      setShowKeybinds(true);
                    }}
                    className="ab-btn ab-btn--ghost"
                    style={{ justifyContent: 'flex-start' }}
                  >
                    <Settings size={14} /> Settings &amp; Keybinds
                  </button>
                  {user.isAdmin && !user.isGuest && (
                    <button
                      onClick={() => {
                        setShowMobileMenu(false);
                        setShowAdmin(true);
                      }}
                      className="ab-btn ab-btn--ghost"
                      style={{ justifyContent: 'flex-start' }}
                    >
                      <ShieldCheck size={14} color="#c4b5fd" /> Admin Console
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setShowMobileMenu(false);
                      handleLogout();
                    }}
                    className="ab-btn ab-btn--danger"
                    style={{ justifyContent: 'flex-start' }}
                  >
                    <LogOut size={14} /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="ab-workspace">
        {doc && (
          <>
            <div className="ab-canvas-wrap" ref={canvasWrapRef}>
              <CanvasViewport
              doc={doc}
              viewport={viewport}
              setViewport={setViewport}
              tool={tool}
              eraserMode={eraserMode}
              stylusBindings={stylusBindings}
              doubleClickEquation={doubleClickEquation}
              middleClickPan={middleClickPan}
              onEffectiveToolChange={setEffectiveTool}
              autoFocusMathTrigger={autoFocusMathTrigger}
              color={color}
              size={size}
              fixedPenSize={fixedPenSize}
              opacity={opacity}
              activeLayerId={activeLayerId}
              readOnly={readOnly}
              canComment={canComment}
              anyModalOpen={anyModalOpen}
              peers={peers}
              remoteLiveStrokes={remoteLiveStrokes}
              liveSimStates={liveSimStates}
              liveGraphTimes={liveGraphTimes}
              onCommitStroke={(stroke) => mutateDoc({ kind: 'add-stroke', stroke })}
              onLiveStroke={(stroke) => collabRef.current?.sendLiveStroke(stroke)}
              onEraseStrokes={(ids) => mutateDoc({ kind: 'delete-strokes', ids })}
              onReplaceStrokesPartial={(deletedIds, addedStrokes) => {
                const ops: CollabOp[] = [];
                if (deletedIds.length > 0) ops.push({ kind: 'delete-strokes', ids: deletedIds });
                if (addedStrokes.length > 0) ops.push({ kind: 'add-strokes', strokes: addedStrokes });
                if (ops.length > 0) mutateDocBatch(ops);
              }}
              selectedStrokeIds={selectedStrokeIds}
              onSelectStrokeIds={setSelectedStrokeIds}
              onMoveStrokes={(ids, dx, dy) => mutateDoc({ kind: 'move-strokes', ids, dx, dy })}
              onConvertStrokesToMath={(ids) => handleConvertStrokesToMath(ids)}
              onUpsertObject={(object) => mutateDoc({ kind: 'upsert-object', object })}
              onDeleteObject={(id) => mutateDoc({ kind: 'delete-objects', ids: [id] })}
              onEditMath={(m) => {
                setEditingMathObj(m);
                setShowMathModal(true);
              }}
              onEditBuilder={(s) => {
                setEditingSimObj(s);
                setShowSimBuilder(true);
              }}
              onEditGraph={(g) => {
                setEditingGraphObj(g);
                setShowGraphModal(true);
              }}
              onGraphFromText={(text, sourceObj) => {
                const parsed = interpretHumanMath(text);
                if (!parsed) {
                  setEditingGraphObj(null);
                  setShowGraphModal(true);
                  return;
                }
                mutateDoc({
                  kind: 'upsert-object',
                  object: {
                    id: `graph-${Date.now().toString(36)}`,
                    layerId: activeLayerId,
                    type: 'graph',
                    x: sourceObj.x + sourceObj.width + 24,
                    y: sourceObj.y,
                    width: 480,
                    height: 320,
                    ...parsed,
                    playing: true,
                    yaw: 0.72,
                    pitch: 0.52,
                  },
                });
                showToast(`Graphed "${parsed.title}" (${parsed.dimension.toUpperCase()})`);
              }}
              onAddCommentAt={(pt) => {
                const text = window.prompt('Add a comment:');
                if (!text?.trim() || !user) return;
                mutateDoc(
                  {
                    kind: 'upsert-comment',
                    comment: {
                      id: `cmt-${Date.now().toString(36)}`,
                      x: pt.x,
                      y: pt.y,
                      authorId: user.id,
                      authorName: user.displayName,
                      authorColor: user.color,
                      text: text.trim(),
                      createdAt: Date.now(),
                      replies: [],
                    },
                  },
                  false
                );
              }}
              onUpsertComment={(comment) => mutateDoc({ kind: 'upsert-comment', comment }, false)}
              onDeleteComment={(id) => mutateDoc({ kind: 'delete-comment', id }, false)}
              onEnsurePageCount={(minPages) => mutateDoc({ kind: 'update-meta', pageCount: minPages }, false)}
              onBlockedOutsidePage={() => showToast('Paged PDF mode: write inside the page border.')}
              onToast={showToast}
              onCursorMove={(pt) => collabRef.current?.sendCursor(pt, tool)}
              onDropFiles={(files, worldPt) => {
                Array.from(files).forEach((f) => ingestFile(f, worldPt));
              }}
              />
            </div>

            <div className="ab-workspace__overlays">
              <ToolWheel
                tool={tool}
                effectiveTool={effectiveTool}
                setTool={setTool}
                eraserMode={eraserMode}
                setEraserMode={setEraserMode}
                color={color}
                setColor={setColor}
                size={size}
                setSize={setSize}
                fixedPenSize={fixedPenSize}
                setFixedPenSize={handleToggleFixedPenSize}
                opacity={opacity}
                setOpacity={setOpacity}
                keybinds={keybinds}
                onOpenMath={insertInlineEquationBox}
                onInkToMath={() => handleConvertStrokesToMath(selectedStrokeIds)}
                onOpenSim={() => setShowSimPicker(true)}
                onOpenGraph={() => {
                  setEditingGraphObj(null);
                  setShowGraphModal(true);
                }}
                onQuickDesmos2d={() => quickInsertDesmos('2d')}
                onQuickDesmos3d={() => quickInsertDesmos('3d')}
                onQuickDesmosSci={() => quickInsertDesmos('scientific')}
                onUploadFileClick={() => fileInputRef.current?.click()}
                onImportSketch={() => {
                  setSketchImportFile(null);
                  setShowSketchImport(true);
                }}
              />

              {showLayers && (
                <LayersPanel
                  layers={doc.layers}
                  activeLayerId={activeLayerId}
                  onSelectLayer={setActiveLayerId}
                  onUpdateLayers={(layers) => mutateDoc({ kind: 'update-meta', layers })}
                  template={doc.template}
                  onChangeTemplate={(template) => mutateDoc({ kind: 'update-meta', template })}
                  mode={doc.mode}
                  onChangeMode={(mode) => mutateDoc({ kind: 'update-meta', mode })}
                  pageSizePreset={doc.pageSizePreset || 'letter'}
                  pageWidthIn={doc.pageWidthIn ?? 8.5}
                  pageHeightIn={doc.pageHeightIn ?? 11}
                  infinitePages={doc.infinitePages !== false}
                  seamlessExport={doc.seamlessExport ?? false}
                  onChangePageSetup={(patch) => mutateDoc({ kind: 'update-meta', ...patch })}
                  pageCount={doc.pageCount}
                  onAddPages={(delta) => mutateDoc({ kind: 'update-meta', pageCount: doc.pageCount + delta })}
                  onImportPdfClick={() => pdfInputRef.current?.click()}
                />
              )}

            </div>
          </>
        )}
      </main>
        </>
      )}

      {toast && <div className="ab-toast">{toast}</div>}

      {showMathModal && doc && (
        <MathEditorModal
          initialLatex={editingMathObj?.latex}
          initialColor={editingMathObj?.color || '#f1f5f9'}
          initialFontSize={editingMathObj?.fontSize || 22}
          onClose={() => {
            setShowMathModal(false);
            setEditingMathObj(null);
          }}
          onSave={(latex, mColor, fontSize) => {
            if (editingMathObj) {
              mutateDoc({
                kind: 'upsert-object',
                object: { ...editingMathObj, latex, color: mColor, fontSize },
              });
            } else {
              const pos = findNonOverlappingPos(460, 96);
              mutateDoc({
                kind: 'upsert-object',
                object: {
                  id: `math-${Date.now().toString(36)}`,
                  layerId: activeLayerId,
                  type: 'math',
                  x: pos.x,
                  y: pos.y,
                  width: 460,
                  height: 96,
                  latex,
                  color: mColor,
                  fontSize,
                  displayMode: true,
                  background: 'rgba(15, 23, 42, 0.78)',
                },
              });
            }
            setShowMathModal(false);
            setEditingMathObj(null);
          }}
        />
      )}

      {showSimPicker && doc && (
        <SimulationPickerModal
          onClose={() => setShowSimPicker(false)}
          onOpenBuilder={() => {
            setShowSimPicker(false);
            setEditingSimObj(null);
            setShowSimBuilder(true);
          }}
          onSelect={(def, defaultParams) => {
            const pos = findNonOverlappingPos(def.defaultWidth, def.defaultHeight);
            const simObj: SimulationObject = {
              id: `sim-${Date.now().toString(36)}`,
              layerId: activeLayerId,
              type: 'simulation',
              simId: def.id,
              title: def.title,
              x: pos.x,
              y: pos.y,
              width: def.defaultWidth,
              height: def.defaultHeight,
              params: defaultParams,
              playing: true,
              speed: 1,
              customCode: def.id === 'custom-sandbox' ? DEFAULT_CUSTOM_SIM_CODE : undefined,
            };
            mutateDoc({ kind: 'upsert-object', object: simObj });
            setShowSimPicker(false);
          }}
        />
      )}

      {showSimBuilder && doc && activeNbId && (
        <SimulationBuilderModal
          notebookId={activeNbId}
          initialTitle={editingSimObj?.title}
          initialConfig={editingSimObj?.builderConfig}
          onClose={() => {
            setShowSimBuilder(false);
            setEditingSimObj(null);
          }}
          onInsert={(title, builderConfig, modelFilename, storagePath) => {
            const defaultParams = Object.fromEntries(
              builderConfig.params.map((p) => [p.key, p.defaultValue])
            );
            if (editingSimObj) {
              liveSimStates.current.delete(editingSimObj.id);
              mutateDoc({
                kind: 'upsert-object',
                object: {
                  ...editingSimObj,
                  title,
                  builderConfig,
                  params: defaultParams,
                  modelFilename: modelFilename || editingSimObj.modelFilename,
                  storagePath: storagePath || editingSimObj.storagePath,
                },
              });
            } else {
              const pos = findNonOverlappingPos(520, 340);
              mutateDoc({
                kind: 'upsert-object',
                object: {
                  id: `sim-${Date.now().toString(36)}`,
                  layerId: activeLayerId,
                  type: 'simulation',
                  simId: USER_BUILT_SIM_ID,
                  title,
                  x: pos.x,
                  y: pos.y,
                  width: 520,
                  height: 340,
                  params: defaultParams,
                  playing: true,
                  speed: 1,
                  builderConfig,
                  modelFilename,
                  storagePath,
                },
              });
            }
            setShowSimBuilder(false);
            setEditingSimObj(null);
          }}
        />
      )}

      {showGraphModal && doc && (
        <GraphModal
          editingGraph={editingGraphObj}
          onClose={() => {
            setShowGraphModal(false);
            setEditingGraphObj(null);
          }}
          onInsertGraph={(graphData) => {
            if (editingGraphObj) {
              mutateDoc({
                kind: 'upsert-object',
                object: { ...editingGraphObj, ...graphData },
              });
            } else {
              const pos = findNonOverlappingPos(480, 320);
              mutateDoc({
                kind: 'upsert-object',
                object: {
                  id: `graph-${Date.now().toString(36)}`,
                  layerId: activeLayerId,
                  type: 'graph',
                  x: pos.x,
                  y: pos.y,
                  width: 480,
                  height: 320,
                  ...graphData,
                  playing: true,
                },
              });
            }
            setShowGraphModal(false);
            setEditingGraphObj(null);
          }}
          onInsertDesmos={(desmosData) => {
            const pos = findNonOverlappingPos(640, 420);
            mutateDoc({
              kind: 'upsert-object',
              object: {
                id: `desmos-${Date.now().toString(36)}`,
                layerId: activeLayerId,
                type: 'desmos',
                x: pos.x,
                y: pos.y,
                width: 640,
                height: 420,
                ...desmosData,
              },
            });
            setShowGraphModal(false);
            setEditingGraphObj(null);
          }}
        />
      )}

      {showExport && doc && (
        <ExportModal
          doc={doc}
          liveSimStates={liveSimStates}
          capturing={capturingDesmosForExport}
          onPrepareAutoSnapshots={prepareAutoDesmosSnapshots}
          onConsumeManualSnapshots={consumeManualDesmosSnapshots}
          onClose={() => setShowExport(false)}
        />
      )}

      {showShare && activeNbId && (
        <ShareModal
          notebookId={activeNbId}
          shareCode={shareCode}
          shareRole={shareRole}
          isOwner={role === 'owner'}
          onShareRoleChanged={setShareRole}
          onJoinedNotebook={(nbId) => refreshNotebooks(nbId)}
          onClose={() => setShowShare(false)}
        />
      )}

      {showAdmin && user.isAdmin && !user.isGuest && (
        <AdminModal
          currentUserId={user.id}
          onOpenSheet={(id) => navigateToSheet(id)}
          onRefreshMySheets={() => refreshNotebooks(activeNbId || undefined)}
          onToast={showToast}
          onClose={() => setShowAdmin(false)}
        />
      )}

      {showInkModal && doc && (
        <InkToMathModal
          strokeCount={inkModalStrokes.length}
          initialResult={inkResult}
          loading={inkLoading}
          previewImageUrl={inkPreviewUrl}
          onClose={() => setShowInkModal(false)}
          onReplaceInk={(latex, mColor, fontSize) => {
            const bounds = getStrokesBounds(inkModalStrokes);
            const mathObj: MathObject = {
              id: `math-${Date.now().toString(36)}`,
              layerId: activeLayerId,
              type: 'math',
              x: bounds.minX - 16,
              y: bounds.minY - 12,
              width: Math.max(400, Math.min(780, Math.round(bounds.width + 90))),
              height: Math.max(92, Math.min(200, Math.round(bounds.height + 42))),
              latex,
              color: mColor,
              fontSize,
              displayMode: true,
              background: 'rgba(15, 23, 42, 0.78)',
            };
            mutateDocBatch([
              { kind: 'delete-strokes', ids: inkModalStrokes.map((s) => s.id) },
              { kind: 'upsert-object', object: mathObj },
            ]);
            setSelectedStrokeIds([]);
            setShowInkModal(false);
            showToast('Converted handwritten ink to LaTeX!');
          }}
          onKeepInkInsertBelow={(latex, mColor, fontSize) => {
            const bounds = getStrokesBounds(inkModalStrokes);
            const mathObj: MathObject = {
              id: `math-${Date.now().toString(36)}`,
              layerId: activeLayerId,
              type: 'math',
              x: bounds.minX - 16,
              y: bounds.maxY + 24,
              width: Math.max(400, Math.min(780, Math.round(bounds.width + 90))),
              height: Math.max(92, Math.min(200, Math.round(bounds.height + 42))),
              latex,
              color: mColor,
              fontSize,
              displayMode: true,
              background: 'rgba(15, 23, 42, 0.78)',
            };
            mutateDoc({ kind: 'upsert-object', object: mathObj });
            setSelectedStrokeIds([]);
            setShowInkModal(false);
            showToast('Placed formatted LaTeX card below ink!');
          }}
        />
      )}

      {showSketchImport && doc && activeNbId && (
        <SketchImportModal
          notebookId={activeNbId}
          activeLayerId={activeLayerId}
          layers={doc.layers}
          activeColor={color}
          worldCenter={{
            x: (window.innerWidth / 2 - viewport.x) / viewport.zoom,
            y: (window.innerHeight / 2 - viewport.y) / viewport.zoom,
          }}
          initialFile={sketchImportFile}
          onClose={() => {
            setShowSketchImport(false);
            setSketchImportFile(null);
          }}
          onImportBatch={(strokes, objects) => {
            const ops: CollabOp[] = [];
            if (strokes.length > 0) ops.push({ kind: 'add-strokes', strokes });
            if (objects.length > 0) ops.push({ kind: 'add-objects', objects });
            if (doc.mode === 'paged' && doc.infinitePages !== false) {
              let maxY = 0;
              for (const s of strokes) {
                for (const p of s.points) if (p.y > maxY) maxY = p.y;
              }
              for (const o of objects) {
                if (o.y + o.height > maxY) maxY = o.y + o.height;
              }
              const neededPages = getPageNumberAtWorldY(doc, maxY);
              if (neededPages > doc.pageCount) {
                ops.push({ kind: 'update-meta', pageCount: neededPages });
              }
            }
            mutateDocBatch(ops);
            showToast(`Imported ${strokes.length} stroke(s) & ${objects.length} item(s)!`);
          }}
        />
      )}

      {showKeybinds && (
        <KeybindsModal
          keybinds={keybinds}
          onChangeKeybinds={handleUpdateKeybinds}
          stylusBindings={stylusBindings}
          onChangeStylusBindings={handleUpdateStylusBindings}
          doubleClickEquation={doubleClickEquation}
          onChangeDoubleClickEquation={handleUpdateDoubleClickEquation}
          middleClickPan={middleClickPan}
          onChangeMiddleClickPan={handleUpdateMiddleClickPan}
          onClose={() => setShowKeybinds(false)}
        />
      )}

      {showDocModal && (
        <DocumentModal
          initialTab={showDocModal}
          activeNotebookId={activeNbId}
          notebooks={notebooks}
          onSelectNotebook={(id) => {
            navigateToSheet(id);
          }}
          onCreateNotebook={async (opts) => {
            const res = await api.createNotebook(opts.title, opts);
            await refreshNotebooks(res.notebook.id);
            navigateToSheet(res.notebook.id);
            showToast(`Created "${res.notebook.title}"!`);
          }}
          onRenameNotebook={async (id, title) => {
            await api.renameNotebook(id, title);
            if (id === activeNbId) {
              mutateDoc({ kind: 'update-meta', title }, false);
            }
            setNotebooks((prev) => prev.map((n) => (n.id === id ? { ...n, title } : n)));
            showToast(`Renamed sheet to "${title}"`);
          }}
          onDeleteNotebook={async (id) => {
            await api.deleteNotebook(id);
            if (id === activeNbId) {
              const remaining = notebooks.find((n) => n.id !== id);
              await refreshNotebooks(remaining?.id);
              if (remaining) navigateToSheet(remaining.id, undefined, true);
              else router.replace('/');
            } else {
              await refreshNotebooks(activeNbId || undefined);
            }
            showToast('Deleted document.');
          }}
          onClose={() => setShowDocModal(null)}
        />
      )}

      {showCameraModal && (
        <CameraCaptureModal
          onCaptureFile={(file) => ingestFile(file)}
          onClose={() => setShowCameraModal(false)}
        />
      )}
    </div>
  );
}
