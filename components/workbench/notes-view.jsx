'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Folder,
  FolderPlus,
  NotebookText,
  Search,
  Plus,
  Trash2,
  RotateCcw,
  Pin,
  Globe2,
  History,
  Link2,
  Paperclip,
  Presentation,
  Download,
  Maximize2,
  Minimize2,
  Pencil,
  Columns2,
  Eye,
  LayoutTemplate,
  ChevronDown,
  X,
  Upload,
  Image as ImageIcon,
  Loader2,
  AlertTriangle,
  Check,
  Inbox,
  Library,
  ExternalLink,
  Sparkles,
  Save,
  FileUp,
  Copy,
  Command,
  FolderOpen,
  Lock,
  PanelLeftOpen,
  ListChecks,
  ListTree,
  Hash,
  MoreHorizontal,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import NotesExplorerRail from './notes-explorer-rail.jsx';
import NoteTabsBar from './note-tabs-bar.jsx';
import NotesHomeView from './notes-home-view.jsx';
import ResizeHandle from './resize-handle.jsx';
import NoteHistoryDialog from './note-history-dialog.jsx';
import NoteSlidesModal from './note-slides-modal.jsx';
import NoteEditorToolbar from './note-editor-toolbar.jsx';
import CodeMirrorMarkdown from '@/components/codemirror-markdown.jsx';
import MarkdownPreview from '@/components/markdown-preview.jsx';
import {
  Button,
  IconButton,
  Input,
  Badge,
  Segmented,
  Select,
  Modal,
  Drawer,
  ConfirmDialog,
  EmptyState,
  Field,
  Label,
  Spinner,
} from '@/components/ui/index.js';
import { api, relativeTime, formatDate, compareLexAsc, buildTree } from '@/lib/api.js';
import { NOTE_TEMPLATES, renderTemplate } from '@/lib/note-templates.js';
import { extractToc } from '@/lib/markdown-render.js';
import { FOLDER_COLORS } from '@/lib/themes.js';
import { cn } from '@/lib/utils.js';

const EMPTY_LIST_IDS = [];
const KIND_LABELS = { all: '全部笔记', draft: '草稿箱', trash: '回收站' };

function editorDocument(data) {
  return { ...data.note, content: data.content ?? '', revision: data.revision };
}

function storageGetJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function collectFolderIds(folders, rootId) {
  const ids = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id);
        changed = true;
      }
    }
  }
  return ids;
}

function folderPathOf(folders, id) {
  if (!id) return '草稿箱';
  const parts = [];
  const seen = new Set();
  let cur = id;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const f = folders.find((x) => x.id === cur);
    if (!f) break;
    parts.unshift(f.name);
    cur = f.parentId;
  }
  return parts.join(' / ') || '草稿箱';
}

function formatClock(date) {
  if (!date) return '';
  const d = date instanceof Date ? date : new Date(date);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

async function convertImageToWebp(file, quality = 0.82) {
  if (typeof document === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/webp', quality));
    if (!blob) return file;
    const base = (file.name || 'pasted').replace(/\.[^.]+$/, '');
    return new File([blob], `${base}.webp`, { type: 'image/webp' });
  } catch {
    return file;
  }
}

export default function NotesView() {
  const {
    notes,
    folders,
    nav,
    refresh,
    applyNoteSave,
    navigate,
    toast,
    config,
    themeFamily,
    language,
    loading: shellLoading,
    storeVersion,
    liveSyncStatus,
    externalSync,
    tasks,
  } = useWorkbench();

  const notesById = useMemo(() => new Map((notes || []).map((n) => [n.id, n])), [notes]);
  const configRef = useRef(config);
  configRef.current = config;

  /* ------------------------------ UI state ------------------------------ */
  const [openTabs, setOpenTabs] = useState(() => {
    const raw = storageGetJson('orbit:openTabs', []);
    return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string').slice(-8) : [];
  });
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const v = localStorage.getItem('orbit:activeNoteTab') || 'home';
      return v === 'list' ? 'home' : v;
    } catch {
      return 'home';
    }
  });
  const [filter, setFilter] = useState(() => {
    const f = storageGetJson('orbit:notesFilter', { kind: 'all' });
    return f && ['all', 'folder', 'draft', 'trash', 'home'].includes(f.kind) ? f : { kind: 'all' };
  });
  const [expandedIds, setExpandedIds] = useState(() => new Set(storageGetJson('orbit:expandedNoteFolders', [])));
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState('updated');
  const [searchIds, setSearchIds] = useState(null);
  const [searching, setSearching] = useState(false);
  const [viewMode, setViewMode] = useState(() => {
    try {
      const v = localStorage.getItem('orbit:noteViewMode');
      return ['edit', 'split', 'preview'].includes(v) ? v : 'edit';
    } catch {
      return 'edit';
    }
  });
  const [zen, setZen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [slidesOpen, setSlidesOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(() => {
    try {
      return localStorage.getItem('favhub:notes-rail-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [railWidth, setRailWidth] = useState(284);
  const [railOpenMobile, setRailOpenMobile] = useState(false);
  const [lineNumbers, setLineNumbers] = useState(() => {
    try {
      return localStorage.getItem('favhub:note-line-numbers') !== '0';
    } catch {
      return true;
    }
  });
  const [outlineOpen, setOutlineOpen] = useState(() => {
    try {
      return localStorage.getItem('orbit:note-outline-open') === '1';
    } catch {
      return false;
    }
  });
  const [sidePanelTab, setSidePanelTab] = useState(() => {
    try {
      return localStorage.getItem('orbit:note-side-tab') === 'backlinks' ? 'backlinks' : 'outline';
    } catch {
      return 'outline';
    }
  });
  const [activeHeadingId, setActiveHeadingId] = useState('');
  const [cursorState, setCursorState] = useState({ line: 1, col: 1, selectionChars: 0, activeFormats: {} });
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isScrollable, setIsScrollable] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef(null);
  const outlineNavRef = useRef(null);
  const outlineRef = useRef([]);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [tagsField, setTagsField] = useState('');
  const [backlinkCount, setBacklinkCount] = useState(0);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [fileDragOver, setFileDragOver] = useState(false);
  const fileDragDepthRef = useRef(0);

  /* ------------------------------ doc state ------------------------------ */
  const [doc, setDoc] = useState(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState('');
  const [loadKey, setLoadKey] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [externalSyncAt, setExternalSyncAt] = useState(null);
  const [externalConflict, setExternalConflict] = useState(null);
  const [tagInput, setTagInput] = useState('');
  const docRef = useRef(null);
  const dirtyRef = useRef(false);
  const dismissedConflictRevRef = useRef('');
  const lastNotifiedExtRevRef = useRef('');
  const writes = useRef(new Map());
  const editSeqRef = useRef(0);
  const loadSeqRef = useRef(0);
  const autosaveTimerRef = useRef(null);
  const saveNoteRef = useRef(null);
  const cacheRef = useRef(new Map());
  const prefetchTimersRef = useRef(new Map());
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const editorRef = useRef(null);
  const previewRef = useRef(null);
  const titleInputRef = useRef(null);
  const templateMenuRef = useRef(null);
  const scrollLockRef = useRef({ until: 0, source: '' });
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const openNoteTabRef = useRef(null);
  const preferredViewModeRef = useRef(viewMode);
  const pendingInsertRef = useRef(null);

  /* ----------------------------- dialog state ---------------------------- */
  const [folderDialog, setFolderDialog] = useState(null);
  const [folderDialogBusy, setFolderDialogBusy] = useState(false);
  const [deleteFolderTarget, setDeleteFolderTarget] = useState(null);
  const [deleteFolderBusy, setDeleteFolderBusy] = useState(false);
  const [deleteNoteTarget, setDeleteNoteTarget] = useState(null);
  const [deleteNoteBusy, setDeleteNoteBusy] = useState(false);
  const [permanentTarget, setPermanentTarget] = useState(null);
  const [permanentBusy, setPermanentBusy] = useState(false);
  const [emptyTrashOpen, setEmptyTrashOpen] = useState(false);
  const [emptyTrashBusy, setEmptyTrashBusy] = useState(false);
  const [emptyDraftsOpen, setEmptyDraftsOpen] = useState(false);
  const [emptyDraftsBusy, setEmptyDraftsBusy] = useState(false);

  const [backlinks, setBacklinks] = useState({ items: [], loading: false, loadedForId: null });
  const [assetsState, setAssetsState] = useState({ open: false, items: [], loading: false, uploading: false, error: '' });
  const assetsInputRef = useRef(null);

  const activeNoteId = activeTab !== 'home' ? activeTab : null;
  const activeMeta = activeNoteId ? notesById.get(activeNoteId) : null;
  const searchResults = useMemo(() => {
    if (!query.trim() || searchIds === null) return null;
    return searchIds.map((id) => notesById.get(id)).filter(Boolean);
  }, [query, searchIds, notesById]);

  /* --------------------------- persistence ------------------------------- */
  useEffect(() => {
    try {
      localStorage.setItem('orbit:openTabs', JSON.stringify(openTabs.slice(-8)));
    } catch {
      /* ignore */
    }
  }, [openTabs]);
  useEffect(() => {
    try {
      localStorage.setItem('orbit:activeNoteTab', activeTab);
    } catch {
      /* ignore */
    }
  }, [activeTab]);
  useEffect(() => {
    try {
      localStorage.setItem('orbit:expandedNoteFolders', JSON.stringify([...expandedIds]));
    } catch {
      /* ignore */
    }
  }, [expandedIds]);
  useEffect(() => {
    const meta = notesById.get(activeTabRef.current);
    if (meta?.folderIndex) return; // MOC auto-preview never overwrites the user's preferred mode
    preferredViewModeRef.current = viewMode;
    try {
      localStorage.setItem('orbit:noteViewMode', viewMode);
    } catch {
      /* ignore */
    }
  }, [viewMode, notesById]);
  useEffect(() => {
    try {
      localStorage.setItem('favhub:notes-rail-collapsed', railCollapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [railCollapsed]);
  useEffect(() => {
    if (!railOpenMobile) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setRailOpenMobile(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [railOpenMobile]);
  useEffect(() => {
    try {
      localStorage.setItem('favhub:note-line-numbers', lineNumbers ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [lineNumbers]);
  useEffect(() => {
    setTagsField((doc?.tags || []).join(', '));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.id, (doc?.tags || []).join(',')]);
  useEffect(() => {
    if (!activeNoteId) {
      setBacklinkCount(0);
      return undefined;
    }
    // When the backlinks side panel is open, its own loader fetches /backlinks and updates backlinkCount.
    if (outlineOpen && sidePanelTab === 'backlinks') return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await api.get(`/api/notes/${activeNoteId}/backlinks`);
        if (!cancelled) setBacklinkCount(res.data?.total || 0);
      } catch {
        if (!cancelled) setBacklinkCount(0);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeNoteId, storeVersion, outlineOpen, sidePanelTab]);
  useEffect(() => {
    try {
      localStorage.setItem('orbit:notesFilter', JSON.stringify(filter));
    } catch {
      /* ignore */
    }
  }, [filter]);

  /* ------------------------- prune invalid tabs -------------------------- */
  useEffect(() => {
    const valid = openTabs.filter((id) => notesById.has(id));
    if (valid.length !== openTabs.length) {
      setOpenTabs(valid);
      return;
    }
    if (activeTab !== 'home') {
      if (!notesById.has(activeTab)) {
        setActiveTab(valid[valid.length - 1] || 'home');
      } else if (!openTabs.includes(activeTab)) {
        setOpenTabs([...openTabs, activeTab].slice(-8));
      }
    }
  }, [notesById, openTabs, activeTab]);

  // Reset a dangling folder filter
  useEffect(() => {
    if (filter.kind === 'folder' && !folders.some((f) => f.id === filter.folderId)) {
      setFilter({ kind: 'all' });
    }
  }, [folders, filter]);

  /* ---------------------------- note loading ----------------------------- */
  useEffect(() => {
    setSaving(writes.current.has(activeNoteId));
    setExternalConflict(null);
    setExternalSyncAt(null);
    dismissedConflictRevRef.current = '';
    lastNotifiedExtRevRef.current = '';
    if (!activeNoteId) {
      docRef.current = null;
      dirtyRef.current = false;
      setDirty(false);
      setDoc(null);
      setDocLoading(false);
      setDocError('');
      return undefined;
    }
    if (docRef.current?.id === activeNoteId) return undefined;
    let cancelled = false;
    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    const cached = !writes.current.has(activeNoteId) && cacheRef.current.get(activeNoteId);
    dirtyRef.current = false;
    setDirty(false);
    docRef.current = cached || null;
    setDoc(cached || null);
    setDocLoading(!cached);
    setDocError('');
    (async () => {
      try {
        await writes.current.get(activeNoteId)?.promise;
        const res = await api.get(`/api/notes/${activeNoteId}`);
        if (cancelled || seq !== loadSeqRef.current) return;
        if (dirtyRef.current || writes.current.has(activeNoteId)) return;
        const next = editorDocument(res.data);
        cacheRef.current.set(activeNoteId, next);
        docRef.current = next;
        setDoc(next);
        setLastSavedAt(null);
      } catch (err) {
        if (!cancelled && !dirtyRef.current) {
          setDoc(null);
          docRef.current = null;
          setDocError(err?.message || '无法读取这篇笔记');
        }
      } finally {
        if (!cancelled) setDocLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeNoteId, loadKey]);

  // Invalidate cached documents for all tabs whenever the watcher reports an external disk change.
  useEffect(() => {
    if (!externalSync?.seq) return;
    for (const id of Array.from(cacheRef.current.keys())) {
      if (!writes.current.has(id)) cacheRef.current.delete(id);
    }
  }, [externalSync?.seq]);

  const syncActiveNoteFromDisk = useCallback(
    async ({ notify = true } = {}) => {
      if (!activeNoteId || writes.current.has(activeNoteId)) return;
      const current = docRef.current;
      if (!current || current.id !== activeNoteId) return;
      try {
        const res = await api.get(`/api/notes/${activeNoteId}`);
        if (writes.current.has(activeNoteId) || docRef.current?.id !== activeNoteId) return;
        const next = editorDocument(res.data);
        cacheRef.current.set(activeNoteId, next);
        if (!next.revision || next.revision === docRef.current?.revision) {
          setExternalConflict((prev) => (prev ? null : prev));
          return;
        }
        if (!dirtyRef.current) {
          docRef.current = next;
          setDoc(next);
          setTagsField((next.tags || []).join(', '));
          setExternalConflict(null);
          const syncedAt = new Date();
          setLastSavedAt(syncedAt);
          setExternalSyncAt(syncedAt);
          if (notify && lastNotifiedExtRevRef.current !== next.revision) {
            lastNotifiedExtRevRef.current = next.revision;
            toast.message(`检测到外部修改，已自动同步「${next.title || '未命名笔记'}」`);
          }
        } else if (dismissedConflictRevRef.current !== next.revision) {
          setExternalConflict({ doc: next, detectedAt: new Date() });
        }
      } catch {
        /* ignore transient network/read errors */
      }
    },
    [activeNoteId, toast],
  );

  // Absorb external / AI updates into an idle editor, or alert non-blockingly when local draft is dirty.
  useEffect(() => {
    if (!activeNoteId) return undefined;
    if (!externalSync?.seq && !storeVersion) return undefined;
    const delay = externalSync?.seq ? 120 : 320;
    const timer = setTimeout(() => {
      syncActiveNoteFromDisk({ notify: !!externalSync?.seq });
    }, delay);
    return () => clearTimeout(timer);
  }, [activeNoteId, externalSync?.seq, storeVersion, syncActiveNoteFromDisk]);

  // Also check disk freshness when the user switches back from an external editor (VS Code / Obsidian).
  useEffect(() => {
    if (typeof window === 'undefined' || !activeNoteId) return undefined;
    const onVisibilitySync = () => {
      syncActiveNoteFromDisk({ notify: true });
    };
    window.addEventListener('orbit:visibility-sync', onVisibilitySync);
    return () => window.removeEventListener('orbit:visibility-sync', onVisibilitySync);
  }, [activeNoteId, syncActiveNoteFromDisk]);

  const acceptExternalRevision = useCallback(() => {
    const ext = externalConflict?.doc;
    if (!ext) return;
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    dirtyRef.current = false;
    setDirty(false);
    docRef.current = ext;
    setDoc(ext);
    setTagsField((ext.tags || []).join(', '));
    cacheRef.current.set(ext.id, ext);
    setExternalConflict(null);
    dismissedConflictRevRef.current = '';
    const syncedAt = new Date();
    setLastSavedAt(syncedAt);
    setExternalSyncAt(syncedAt);
    toast.success('已加载磁盘最新版本');
  }, [externalConflict, toast]);

  /* ----------------------------- nav params ------------------------------ */
  const navNonce = nav?._nonce;
  useEffect(() => {
    if (!navNonce) return;
    const n = nav || {};
    if (n.search !== undefined) {
      setQuery(String(n.search || ''));
      return;
    }
    if (n.folderId && folders.some((f) => f.id === n.folderId)) {
      const folder = folders.find((f) => f.id === n.folderId);
      const chain = [];
      let cur = folder.id;
      const seen = new Set();
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        chain.push(cur);
        cur = folders.find((f) => f.id === cur)?.parentId || null;
      }
      setExpandedIds((prev) => new Set([...prev, ...chain]));
      setQuery('');
      if (folder.indexNoteId) openNoteTabRef.current?.(folder.indexNoteId);
      return;
    }
    if (n.noteId) {
      openNoteTabRef.current?.(n.noteId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navNonce]);

  /* ----------------------------- autosave -------------------------------- */
  const markDirty = useCallback(() => {
    editSeqRef.current += 1;
    dirtyRef.current = true;
    setDirty(true);
    const delay = Number(configRef.current?.notes?.autosaveDelayMs ?? 1800);
    if (!delay) return;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      autosaveTimerRef.current = null;
      saveNoteRef.current?.('auto');
    }, delay);
  }, []);

  const patchDoc = useCallback((patch) => {
    const cur = docRef.current;
    if (!cur) return;
    const next = { ...cur, ...patch };
    docRef.current = next;
    setDoc(next);
  }, []);

  const patchDocAndDirty = useCallback(
    (patch) => {
      patchDoc(patch);
      markDirty();
    },
    [markDirty, patchDoc],
  );

  const saveNote = useCallback(
    async (mode = 'auto') => {
      const d = docRef.current;
      if (!d || !d.id) return { ok: false };
      if (mode === 'auto' && !dirtyRef.current) return { ok: true };
      if (mode === 'manual' && !dirtyRef.current) {
        toast.message('已是最新版本');
        return { ok: true };
      }
      const seq = editSeqRef.current;
      const pending = writes.current.get(d.id);
      if (pending?.seq === seq) return { ok: false, skipped: true };
      setSaving(true);
      const payload = {
        revision: d.revision,
        title: d.title,
        content: d.content,
        tags: d.tags || [],
        keywords: d.keywords,
        series: d.series || '',
        seriesOrder: d.seriesOrder ?? null,
        pinned: !!d.pinned,
        isPublic: !!d.isPublic,
        folderId: d.folderId || null,
      };
      // Serialize saves per tab, including the final edits made while switching tabs.
      const promise = (async () => {
        const previous = await pending?.promise.catch(() => null);
        if (previous?.data) payload.revision = previous.data.revision;
        const id = previous?.data?.note.id || d.id;
        if (id !== d.id) {
          payload.isPublic = false;
          payload.folderId = null;
          payload.title = previous.data.note.title;
        }
        const res = await api.put(`/api/notes/${id}`, payload, { throwOnError: false });
        if (res.error && !res.data?.conflict) throw new Error(res.error);
        return { ok: true, data: res.data };
      })();
      writes.current.set(d.id, { seq, promise });
      try {
        const res = await promise;
        const saved = res.data?.note;
        const stillSame = docRef.current?.id === d.id;
        if (saved.id !== d.id) {
          cacheRef.current.delete(d.id);
          if (res.data.conflict) {
            toast.warning('原文件已变化，本次编辑已另存为私密草稿', {
              duration: 15000,
              action: { label: '打开副本', onClick: () => navigate('notes', { noteId: saved.id }) },
            });
          }
          await refresh({ silent: false });
          if (docRef.current?.id === d.id && editSeqRef.current === seq) {
            dirtyRef.current = false;
            setDirty(false);
            setActiveTab(saved.id);
          } else if (docRef.current?.id === d.id && writes.current.get(d.id)?.promise === promise) {
            saveNoteRef.current?.('auto');
          }
          return res;
        }
        if (stillSame) {
          if (editSeqRef.current === seq) {
            const merged = editorDocument(res.data);
            docRef.current = merged;
            setDoc(merged);
            dirtyRef.current = false;
            setDirty(false);
            setExternalConflict(null);
            setExternalSyncAt(null);
            cacheRef.current.set(d.id, merged);
          } else {
            // Newer edits arrived while the request was in flight; keep them and save again.
            const keep = docRef.current;
            const next = {
              ...keep,
              revision: res.data.revision,
              updatedAt: saved?.updatedAt || keep.updatedAt,
              bundleDir: saved?.bundleDir || keep.bundleDir,
              excerpt: saved?.excerpt || keep.excerpt,
              keywords: saved?.keywords || keep.keywords,
            };
            docRef.current = next;
            setDoc(next);
            dirtyRef.current = true;
          }
        }
        setLastSavedAt(new Date());
        if (res.data?.renamedFrom && res.data?.renamedTo) {
          toast.success(`已将「${res.data.renamedFrom}」重命名为「${res.data.renamedTo}」，全库双链已同步`);
        } else if (mode === 'manual') {
          toast.success('已保存');
        }
        applyNoteSave(res.data);
        return { ok: true, data: res.data };
      } catch (err) {
        toast.error(err?.message || '保存失败');
        return { ok: false, error: err };
      } finally {
        if (writes.current.get(d.id)?.promise === promise) {
          writes.current.delete(d.id);
          if (docRef.current?.id === d.id) setSaving(false);
        }
      }
    },
    [refresh, applyNoteSave, toast, navigate],
  );
  saveNoteRef.current = saveNote;

  // Flush pending saves when the view unmounts (e.g. switching to another module).
  useEffect(() => {
    const guard = (event) => {
      if (!dirtyRef.current && !writes.current.size) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', guard);
    return () => {
      window.removeEventListener('beforeunload', guard);
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      for (const timer of prefetchTimersRef.current.values()) clearTimeout(timer);
      prefetchTimersRef.current.clear();
      if (dirtyRef.current) saveNoteRef.current?.('auto');
    };
  }, []);

  // Cmd/Ctrl+S dispatched from the shell
  useEffect(() => {
    const onSave = () => saveNoteRef.current?.('manual');
    window.addEventListener('orbit:save-note', onSave);
    return () => window.removeEventListener('orbit:save-note', onSave);
  }, []);

  /* ------------------------------ zen mode ------------------------------- */
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    document.documentElement.classList.toggle('orbit-zen', zen);
    return () => document.documentElement.classList.remove('orbit-zen');
  }, [zen]);
  useEffect(() => {
    if (!zen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setZen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zen]);

  useEffect(() => {
    setScrollProgress(0);
    setIsScrollable(false);
    setActiveHeadingId('');
    setMoreMenuOpen(false);
    setCursorState({ line: 1, col: 1, selectionChars: 0, activeFormats: {} });
  }, [activeNoteId]);

  useEffect(() => {
    if (!moreMenuOpen) return undefined;
    const onDown = (e) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) setMoreMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [moreMenuOpen]);

  // Close the template menu on outside click
  useEffect(() => {
    if (!templateOpen) return undefined;
    const onDown = (e) => {
      if (templateMenuRef.current && !templateMenuRef.current.contains(e.target)) setTemplateOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [templateOpen]);

  /* ------------------------------ callbacks ------------------------------ */
  const tabNavSeqRef = useRef(0);
  const openNoteTab = useCallback(
    (id) => {
      if (!id) return;
      tabNavSeqRef.current += 1;
      if (dirtyRef.current && docRef.current && docRef.current.id !== id) saveNoteRef.current?.('auto');
      const currentMeta = notesById.get(activeTabRef.current);
      const targetMeta = notesById.get(id);
      // MOC opens in pure preview; switching back restores the user's preferred mode.
      if (targetMeta?.folderIndex) {
        if (!currentMeta?.folderIndex) preferredViewModeRef.current = viewModeRef.current;
        setViewMode('preview');
      } else if (currentMeta?.folderIndex && viewModeRef.current === 'preview') {
        setViewMode(preferredViewModeRef.current || 'split');
      }
      setOpenTabs((prev) => {
        if (prev.includes(id)) return prev;
        return [...prev, id].slice(-8);
      });
      setActiveTab(id);
    },
    [notesById],
  );
  openNoteTabRef.current = openNoteTab;

  const closeTab = useCallback(
    (id) => {
      if (dirtyRef.current && docRef.current?.id === id) saveNoteRef.current?.('auto');
      setOpenTabs((prev) => {
        const next = prev.filter((x) => x !== id);
        if (activeTabRef.current === id) {
          setActiveTab(next[next.length - 1] || 'home');
        }
        return next;
      });
    },
    [],
  );

  const closeOthers = useCallback((keepId) => {
    if (dirtyRef.current && docRef.current && docRef.current.id !== keepId) saveNoteRef.current?.('auto');
    setOpenTabs((prev) => (prev.includes(keepId) ? [keepId] : prev));
    setActiveTab(keepId);
  }, []);

  const closeAll = useCallback(() => {
    if (dirtyRef.current && docRef.current) saveNoteRef.current?.('auto');
    setOpenTabs([]);
    setActiveTab('home');
    setFilter({ kind: 'all' });
  }, []);

  const goHome = useCallback(() => {
    if (dirtyRef.current && docRef.current) saveNoteRef.current?.('auto');
    setActiveTab('home');
  }, []);

  const toggleZen = useCallback(() => setZen((v) => !v), []);

  const prefetchNote = useCallback((id) => {
    if (!id || cacheRef.current.has(id)) return;
    if (prefetchTimersRef.current.has(id)) return;
    const timer = setTimeout(async () => {
      prefetchTimersRef.current.delete(id);
      if (cacheRef.current.has(id)) return;
      try {
        const res = await api.get(`/api/notes/${id}`);
        if (res.data?.note) {
          cacheRef.current.set(id, editorDocument(res.data));
          if (cacheRef.current.size > 60) {
            const oldest = cacheRef.current.keys().next().value;
            cacheRef.current.delete(oldest);
          }
        }
      } catch {
        /* ignore */
      }
    }, 65);
    prefetchTimersRef.current.set(id, timer);
  }, []);

  const createNoteIn = useCallback(
    async (folderId = null, templateId = null) => {
      try {
        const template = templateId ? NOTE_TEMPLATES.find((t) => t.id === templateId) : null;
        const content = template ? renderTemplate(template, { title: '未命名笔记' }) : '';
        const res = await api.post('/api/notes', {
          title: '未命名笔记',
          folderId: folderId || null,
          content,
          tags: template?.tags || [],
        });
        const note = res.data?.note;
        if (!note) return;
        await refresh({ silent: true });
        openNoteTab(note.id);
      } catch (err) {
        toast.error(err?.message || '新建笔记失败');
      }
    },
    [openNoteTab, refresh, toast],
  );

  const openDaily = useCallback(async () => {
    try {
      if (dirtyRef.current && docRef.current) saveNoteRef.current?.('auto');
      const res = await api.post('/api/notes/daily', {});
      await refresh({ silent: true });
      openNoteTab(res.data.note.id);
      toast.success(res.data.created ? '已创建今日日记' : '已打开今日日记');
    } catch (err) {
      toast.error(err?.message || '打开今日日记失败');
    }
  }, [openNoteTab, refresh, toast]);

  const openMocFolder = useCallback(
    async (folder) => {
      if (!folder) return;
      const seq = tabNavSeqRef.current;
      try {
        const res = await api.post(`/api/note-folders/${folder.id}/index`, {});
        const note = res.data?.note;
        const created = res.data?.created;
        await refresh({ silent: true });
        if (note && tabNavSeqRef.current === seq) openNoteTab(note.id);
        if (created) toast.success(`已为「${folder.name}」创建目录主页`);
      } catch (err) {
        toast.error(err?.message || '打开目录主页失败');
      }
    },
    [openNoteTab, refresh, toast],
  );

  const expandFolderChain = useCallback(
    (folderId) => {
      if (!folderId) return;
      const chain = [];
      let cur = folderId;
      const seen = new Set();
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        chain.push(cur);
        cur = folders.find((f) => f.id === cur)?.parentId || null;
      }
      setExpandedIds((prev) => new Set([...prev, ...chain]));
    },
    [folders],
  );
  const onExpandFolders = useCallback((ids) => {
    if (!ids?.length) return;
    setExpandedIds((prev) => new Set([...prev, ...ids]));
  }, []);
  const toggleRail = useCallback(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
      setRailOpenMobile((v) => !v);
    } else {
      setRailCollapsed((v) => !v);
    }
  }, []);
  const handleCollapseRail = useCallback(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) setRailOpenMobile(false);
    else setRailCollapsed(true);
  }, []);
  const handleOpenNote = useCallback(
    (id) => {
      setRailOpenMobile(false);
      openNoteTab(id);
    },
    [openNoteTab],
  );
  const handleOpenMoc = useCallback(
    (folder) => {
      setRailOpenMobile(false);
      openMocFolder(folder);
    },
    [openMocFolder],
  );
  const handleHomeFolder = useCallback(
    (f) => {
      if (!f) return;
      if (f.kind === 'home' || f.kind === 'all') {
        goHome();
        return;
      }
      if (f.kind === 'folder') {
        const folder = folders.find((x) => x.id === f.folderId);
        if (folder) handleOpenMoc(folder);
      }
    },
    [folders, goHome, handleOpenMoc],
  );
  const renameNoteById = useCallback(
    async (noteId, title) => {
      const clean = String(title || '').trim() || '未命名笔记';
      try {
        const res = await api.put(`/api/notes/${noteId}`, {
          title: clean, revision: docRef.current?.id === noteId ? docRef.current.revision : undefined,
        });
        const savedTitle = res.data?.note?.title || clean;
        await refresh({ silent: true });
        if (docRef.current?.id === noteId) patchDoc({ title: savedTitle, revision: res.data.revision });
        toast.success('笔记已重命名，全库双链已同步');
      } catch (err) {
        toast.error(err?.message || '重命名失败');
      }
    },
    [patchDoc, refresh, toast],
  );
  const togglePinById = useCallback(
    async (note) => {
      if (!note?.id) return;
      const next = !note.pinned;
      try {
        const res = await api.put(`/api/notes/${note.id}`, {
          pinned: next, revision: docRef.current?.id === note.id ? docRef.current.revision : undefined,
        });
        await refresh({ silent: true });
        if (docRef.current?.id === note.id) patchDoc({ pinned: next, revision: res.data.revision });
        toast.success(next ? '已置顶' : '已取消置顶');
      } catch (err) {
        toast.error(err?.message || '置顶操作失败');
      }
    },
    [patchDoc, refresh, toast],
  );
  const exportNoteById = useCallback((noteId) => {
    if (!noteId) return;
    const a = document.createElement('a');
    a.href = `/api/notes/${noteId}/export`;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, []);
  const exportNoteZipById = useCallback((noteId) => {
    if (!noteId) return;
    const a = document.createElement('a');
    a.href = `/api/notes/${noteId}/export-zip`;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, []);

  const toggleFolder = useCallback((id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const expandAll = useCallback(() => setExpandedIds(new Set(folders.map((f) => f.id))), [folders]);
  const collapseAll = useCallback(() => setExpandedIds(new Set()), []);

  const moveNoteTo = useCallback(
    async (noteId, folderId) => {
      try {
        const res = await api.put(`/api/notes/${noteId}`, {
          folderId: folderId || '__draft__', revision: docRef.current?.id === noteId ? docRef.current.revision : undefined,
        });
        await refresh({ silent: true });
        if (docRef.current?.id === noteId) {
          patchDoc({ folderId: folderId || null, revision: res.data.revision });
        }
        toast.success(folderId ? '已移动到目录' : '已移入草稿箱');
      } catch (err) {
        toast.error(err?.message || '移动笔记失败');
      }
    },
    [patchDoc, refresh, toast],
  );

  const restoreTrashed = useCallback(
    async (noteId) => {
      try {
        await api.post(`/api/notes/${noteId}/restore`, {});
        await refresh({ silent: true });
        toast.success('已从回收站还原');
      } catch (err) {
        toast.error(err?.message || '还原失败');
      }
    },
    [refresh, toast],
  );

  const trashNote = useCallback(
    async (noteId) => {
      if (docRef.current?.id === noteId && autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      try {
        await api.del(`/api/notes/${noteId}`);
        cacheRef.current.delete(noteId);
        if (docRef.current?.id === noteId) {
          dirtyRef.current = false;
          setDirty(false);
          setExternalConflict(null);
          docRef.current = null;
          setDoc(null);
        }
        setOpenTabs((prev) => prev.filter((x) => x !== noteId));
        if (activeTabRef.current === noteId) setActiveTab('home');
        await refresh({ silent: true });
        toast.success('已移入回收站', {
          action: { label: '撤销', onClick: () => restoreTrashed(noteId) },
        });
      } catch (err) {
        toast.error(err?.message || '移入回收站失败');
      }
    },
    [refresh, restoreTrashed, toast],
  );

  const permanentlyDelete = useCallback(
    async (noteId) => {
      try {
        await api.del(`/api/notes/${noteId}?permanent=1`);
        setOpenTabs((prev) => prev.filter((x) => x !== noteId));
        if (activeTabRef.current === noteId) setActiveTab('home');
        await refresh({ silent: true });
        toast.success('已永久删除');
      } catch (err) {
        toast.error(err?.message || '永久删除失败');
      }
    },
    [refresh, toast],
  );

  /* --------------------------- search debounce --------------------------- */
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSearchIds(null);
      setSearching(false);
      return undefined;
    }
    setSearching(true);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await api.get(`/api/notes?q=${encodeURIComponent(q)}&limit=200`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setSearchIds((res.data?.notes || []).map((n) => n.id));
      } catch {
        if (!controller.signal.aborted) setSearchIds([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 180);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, storeVersion]);

  /* ---------------------------- list derivation -------------------------- */
  const baseList = useMemo(() => {
    if (filter.kind === 'trash') return (notes || []).filter((n) => n.trashedAt);
    let list = (notes || []).filter((n) => !n.trashedAt && !n.folderIndex);
    if (filter.kind === 'draft') list = list.filter((n) => !n.folderId);
    if (filter.kind === 'folder') {
      const ids = collectFolderIds(folders, filter.folderId);
      list = list.filter((n) => n.folderId && ids.has(n.folderId));
    }
    return list;
  }, [notes, folders, filter]);

  const baseSet = useMemo(() => new Set(baseList.map((n) => n.id)), [baseList]);

  const filteredNotes = useMemo(() => {
    const q = query.trim();
    let list;
    if (q) {
      if (searchIds === null) return EMPTY_LIST_IDS;
      list = searchIds.map((id) => notesById.get(id)).filter((n) => n && baseSet.has(n.id));
      return list;
    }
    list = [...baseList];
    if (filter.kind !== 'trash') {
      list.sort((a, b) => {
        if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
        if (sortBy === 'title') return compareLexAsc(a.title, b.title);
        if (sortBy === 'created') return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
        return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
      });
    } else {
      list.sort((a, b) => (Date.parse(b.trashedAt) || 0) - (Date.parse(a.trashedAt) || 0));
    }
    return list;
  }, [query, searchIds, baseList, baseSet, notesById, sortBy, filter.kind]);

  const selectedFolder = filter.kind === 'folder' ? folders.find((f) => f.id === filter.folderId) : null;
  const filterTitle = filter.kind === 'folder' ? selectedFolder?.name || '目录' : KIND_LABELS[filter.kind] || '笔记';
  const trashCount = useMemo(() => (notes || []).filter((n) => n.trashedAt).length, [notes]);
  const draftCount = useMemo(
    () => (notes || []).filter((n) => !n.trashedAt && !n.folderIndex && !n.folderId).length,
    [notes],
  );
  const noteTitles = useMemo(
    () => (notes || []).filter((n) => !n.trashedAt && !n.folderIndex).map((n) => n.title),
    [notes],
  );

  const folderOptions = useMemo(() => {
    const tree = buildTree(folders, { idKey: 'id', parentKey: 'parentId', nameKey: 'name' });
    const out = [];
    const walk = (nodes, depth) => {
      for (const n of nodes) {
        out.push({ id: n.id, label: folderPathOf(folders, n.id), depth });
        walk(n.children || [], depth + 1);
      }
    };
    walk(tree, 0);
    return out;
  }, [folders]);

  /* ------------------------------ editor ops ----------------------------- */
  const handleContentChange = useCallback(
    (content) => {
      patchDoc({ content });
      markDirty();
    },
    [markDirty, patchDoc],
  );

  const syncHeadingForLine = useCallback((lineNumber) => {
    const items = outlineRef.current;
    if (!items.length || !lineNumber) return;
    let matched = items[0].id;
    for (const h of items) {
      if ((h.line || 1) <= lineNumber) matched = h.id;
      else break;
    }
    setActiveHeadingId((prev) => (prev === matched ? prev : matched));
  }, []);

  const handleCursorChange = useCallback(
    (info) => {
      setCursorState(info);
      if (info?.line) syncHeadingForLine(info.line);
    },
    [syncHeadingForLine],
  );

  const handleEditorScroll = useCallback((ratio) => {
    if (viewModeRef.current !== 'split') return;
    const now = Date.now();
    if (now < scrollLockRef.current.until && scrollLockRef.current.source === 'preview') return;
    scrollLockRef.current = { until: now + 80, source: 'editor' };
    previewRef.current?.scrollToRatio(ratio);
  }, []);

  const handleEditorScrollInfo = useCallback(
    ({ ratio, topLine, scrollable }) => {
      if (Date.now() < scrollLockRef.current.until && scrollLockRef.current.source === 'preview') return;
      setScrollProgress(Math.max(0, Math.min(1, ratio || 0)));
      setIsScrollable(!!scrollable);
      if (topLine) syncHeadingForLine(topLine);
    },
    [syncHeadingForLine],
  );

  const handlePreviewScroll = useCallback((ratio) => {
    if (viewModeRef.current !== 'split') return;
    const now = Date.now();
    if (now < scrollLockRef.current.until && scrollLockRef.current.source === 'editor') return;
    scrollLockRef.current = { until: now + 80, source: 'preview' };
    editorRef.current?.scrollToRatio(ratio);
  }, []);

  const handlePreviewScrollInfo = useCallback(({ ratio, activeHeadingId: headingId, scrollable }) => {
    if (Date.now() < scrollLockRef.current.until && scrollLockRef.current.source === 'editor') return;
    setScrollProgress(Math.max(0, Math.min(1, ratio || 0)));
    setIsScrollable(!!scrollable);
    if (headingId) setActiveHeadingId((prev) => (prev === headingId ? prev : headingId));
  }, []);

  const handlePasteImages = useCallback(
    async (files) => {
      const note = docRef.current;
      if (!note || !files?.length) return;
      setUploadingFiles(true);
      let uploaded = 0;
      try {
        for (const file of files) {
          let upload = file;
          if (String(file.type || '').startsWith('image/') && file.size > 300 * 1024 && file.type !== 'image/webp') {
            upload = await convertImageToWebp(file);
          }
          const fd = new FormData();
          fd.append('file', upload, upload.name || 'pasted.webp');
          const res = await api.post(`/api/notes/${note.id}/assets`, fd);
          const asset = res.data?.asset;
          if (!asset) continue;
          const isImage = /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(asset.filename || '') || String(upload.type || '').startsWith('image/');
          const md = isImage ? `\n![${asset.filename}](${asset.url})\n` : `\n[${asset.filename}](${asset.url})\n`;
          if (editorRef.current && viewModeRef.current !== 'preview') editorRef.current.insert(md);
          else {
            patchDoc({ content: `${docRef.current?.content || ''}${md}` });
            markDirty();
          }
          uploaded += 1;
        }
        if (uploaded) toast.success(`已上传 ${uploaded} 个附件到 ./assets/ 并插入正文`);
      } catch (err) {
        toast.error(err?.message || '附件上传失败');
      } finally {
        setUploadingFiles(false);
      }
    },
    [markDirty, patchDoc, toast],
  );

  const handleSlashAction = useCallback(
    (action) => {
      if (action === 'asset') openAssetsDrawerRef.current?.();
      else if (action === 'preview') setViewMode((v) => (v === 'preview' ? 'edit' : 'preview'));
    },
    [],
  );

  const handleWikilink = useCallback(
    (title) => {
      const target = (notes || []).find(
        (n) => !n.trashedAt && String(n.title).toLowerCase() === String(title).toLowerCase(),
      );
      if (target) openNoteTab(target.id);
      else
        toast.message(`未找到笔记「${title}」`, {
          description: '可以新建一篇同名笔记，或检查标题是否已被重命名。',
        });
    },
    [notes, openNoteTab, toast],
  );

  const handleFolderChip = useCallback(
    (folderId) => {
      const f = folders.find((x) => x.id === folderId);
      if (f) openMocFolder(f);
    },
    [folders, openMocFolder],
  );

  /* ------------------------------ backlinks ------------------------------ */
  const loadBacklinks = useCallback(
    async (id = docRef.current?.id) => {
      if (!id) return;
      setBacklinks((prev) => ({ ...prev, loading: true, loadedForId: id }));
      try {
        const res = await api.get(`/api/notes/${id}/backlinks`);
        const items = res.data?.backlinks || [];
        setBacklinks({ items, loading: false, loadedForId: id });
        setBacklinkCount(res.data?.total ?? items.length);
      } catch (err) {
        setBacklinks({ items: [], loading: false, loadedForId: id });
        toast.error(err?.message || '读取反链失败');
      }
    },
    [toast],
  );

  const openBacklinks = useCallback(() => {
    const id = docRef.current?.id;
    if (!id) return;
    if (outlineOpen && sidePanelTab === 'backlinks') {
      setOutlineOpen(false);
      return;
    }
    setSidePanelTab('backlinks');
    setOutlineOpen(true);
  }, [outlineOpen, sidePanelTab]);

  const toggleOutlinePanel = useCallback(() => {
    if (outlineOpen && sidePanelTab === 'outline') {
      setOutlineOpen(false);
    } else {
      setSidePanelTab('outline');
      setOutlineOpen(true);
    }
  }, [outlineOpen, sidePanelTab]);

  useEffect(() => {
    if (outlineOpen && sidePanelTab === 'backlinks' && activeNoteId) {
      loadBacklinks(activeNoteId);
    }
  }, [outlineOpen, sidePanelTab, activeNoteId, storeVersion, loadBacklinks]);

  /* ------------------------------- assets -------------------------------- */
  const loadAssets = useCallback(async () => {
    const id = docRef.current?.id;
    if (!id) return;
    setAssetsState((s) => ({ ...s, open: true, loading: true, error: '' }));
    try {
      const res = await api.get(`/api/notes/${id}/assets`);
      setAssetsState({ open: true, items: res.data?.assets || [], loading: false, uploading: false, error: '' });
    } catch (err) {
      setAssetsState({ open: true, items: [], loading: false, uploading: false, error: err?.message || '读取附件失败' });
    }
  }, []);

  const openAssetsDrawer = useCallback(() => {
    loadAssets();
  }, [loadAssets]);
  const openAssetsDrawerRef = useRef(null);
  openAssetsDrawerRef.current = openAssetsDrawer;

  const uploadAssets = useCallback(
    async (fileList) => {
      const note = docRef.current;
      if (!note || !fileList?.length) return;
      setAssetsState((s) => ({ ...s, uploading: true }));
      try {
        const added = [];
        for (const file of fileList) {
          let upload = file;
          if (String(file.type).startsWith('image/') && file.size > 300 * 1024 && file.type !== 'image/webp') {
            upload = await convertImageToWebp(file);
          }
          const fd = new FormData();
          fd.append('file', upload, upload.name || 'asset');
          const res = await api.post(`/api/notes/${note.id}/assets`, fd);
          if (res.data?.asset) added.push(res.data.asset);
        }
        const res = await api.get(`/api/notes/${note.id}/assets`);
        setAssetsState((s) => ({ ...s, items: res.data?.assets || [], uploading: false }));
        if (added.length) toast.success(`已上传 ${added.length} 个附件`);
      } catch (err) {
        setAssetsState((s) => ({ ...s, uploading: false }));
        toast.error(err?.message || '上传附件失败');
      }
    },
    [toast],
  );

  const insertAsset = useCallback(
    (asset) => {
      const name = asset.filename || asset.name;
      const isImage = /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(name);
      const md = isImage ? `\n![${name}](${asset.url})\n` : `\n[${name}](${asset.url})\n`;
      if (editorRef.current && viewModeRef.current !== 'preview') editorRef.current.insert(md);
      else {
        patchDoc({ content: `${docRef.current?.content || ''}${md}` });
        markDirty();
      }
      toast.success('已插入正文');
    },
    [markDirty, patchDoc, toast],
  );

  const insertAssetForNote = useCallback(
    (note, asset) => {
      if (!note || !asset) return;
      const name = asset.filename || asset.name;
      const isImage = /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(name);
      const md = isImage ? `\n![${name}](${asset.url})\n` : `\n[${name}](${asset.url})\n`;
      if (docRef.current?.id === note.id) {
        insertAsset(asset);
        return;
      }
      pendingInsertRef.current = { noteId: note.id, md };
      handleOpenNote(note.id);
      toast.message('正在打开笔记并插入附件…');
    },
    [handleOpenNote, insertAsset, toast],
  );

  // Finish a pending attachment insertion once the target note is loaded.
  useEffect(() => {
    const pending = pendingInsertRef.current;
    if (!pending || !doc || doc.id !== pending.noteId || !activeNoteId) return undefined;
    const timer = setTimeout(() => {
      const current = pendingInsertRef.current;
      if (!current || current.noteId !== pending.noteId) return;
      if (editorRef.current && viewModeRef.current !== 'preview') {
        editorRef.current.insert(current.md);
      } else {
        const base = docRef.current?.content || '';
        patchDoc({ content: `${base}${current.md}` });
        markDirty();
      }
      pendingInsertRef.current = null;
    }, 260);
    return () => clearTimeout(timer);
  }, [activeNoteId, doc, markDirty, patchDoc]);

  const deleteAssetItem = useCallback(
    async (asset) => {
      const id = docRef.current?.id;
      if (!id) return;
      try {
        await api.del(`/api/notes/${id}/assets`, { filename: asset.filename });
        const res = await api.get(`/api/notes/${id}/assets`);
        setAssetsState((s) => ({ ...s, items: res.data?.assets || [] }));
        toast.success('附件已删除');
      } catch (err) {
        toast.error(err?.message || '删除附件失败');
      }
    },
    [toast],
  );

  /* ----------------------------- templates ------------------------------- */
  const applyTemplate = useCallback(
    (template) => {
      const cur = docRef.current;
      if (!cur) return;
      const rendered = renderTemplate(template, { title: cur.title || '未命名笔记' });
      const hasContent = String(cur.content || '').trim().length > 0;
      const nextContent = hasContent ? `${cur.content.replace(/\s+$/, '')}\n\n---\n\n${rendered}` : rendered;
      const nextTags = Array.from(new Set([...(cur.tags || []), ...(template.tags || [])]));
      patchDoc({ content: nextContent, tags: nextTags });
      markDirty();
      setTemplateOpen(false);
      setViewMode((v) => (v === 'preview' ? 'split' : v));
      toast.success(`已${hasContent ? '追加' : '应用'}「${template.name}」模板`);
    },
    [markDirty, patchDoc, toast],
  );

  /* --------------------------- metadata editing -------------------------- */
  const addTag = useCallback(() => {
    const raw = tagInput.trim().replace(/^#/, '');
    if (!raw || !docRef.current) return;
    const existing = docRef.current.tags || [];
    if (existing.some((t) => String(t).toLowerCase() === raw.toLowerCase())) {
      setTagInput('');
      return;
    }
    patchDocAndDirty({ tags: [...existing, raw] });
    setTagInput('');
  }, [patchDocAndDirty, tagInput]);

  const removeTag = useCallback(
    (tag) => {
      patchDocAndDirty({ tags: (docRef.current?.tags || []).filter((t) => t !== tag) });
    },
    [patchDocAndDirty],
  );

  const exportActiveNote = useCallback(() => {
    const d = docRef.current;
    if (!d) return;
    const a = document.createElement('a');
    a.href = `/api/notes/${d.id}/export`;
    a.download = `${d.title || 'note'}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, []);

  const handleRestored = useCallback(async () => {
    const id = docRef.current?.id;
    setHistoryOpen(false);
    if (!id) return;
    try {
      const res = await api.get(`/api/notes/${id}`);
      const next = editorDocument(res.data);
      cacheRef.current.set(id, next);
      docRef.current = next;
      setDoc(next);
      dirtyRef.current = false;
      setDirty(false);
      await refresh({ silent: true });
      toast.success('已恢复所选历史版本');
    } catch (err) {
      toast.error(err?.message || '恢复后重新载入失败');
    }
  }, [refresh, toast]);

  const retryLoad = useCallback(() => {
    cacheRef.current.delete(activeNoteId);
    setDoc(null);
    docRef.current = null;
    setDocError('');
    setLoadKey((k) => k + 1);
  }, [activeNoteId]);

  // Focus the title of a freshly created note for immediate renaming.
  useEffect(() => {
    if (!doc || doc.id !== activeNoteId) return;
    if (doc.title === '未命名笔记' && !String(doc.content || '').trim()) {
      const t = setTimeout(() => {
        const cur = docRef.current;
        if (!cur || cur.id !== activeNoteId || cur.title !== '未命名笔记' || String(cur.content || '').trim()) {
          return;
        }
        const active = document.activeElement;
        if (active && active !== document.body && active !== titleInputRef.current && active.closest?.('.cm-editor')) {
          return;
        }
        titleInputRef.current?.focus();
        titleInputRef.current?.select?.();
      }, 120);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [doc?.id, activeNoteId]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ------------------------------ folder ops ----------------------------- */
  const openFolderDialog = useCallback((mode, parentId = null, folder = null) => {
    setFolderDialog({
      mode,
      parentId: mode === 'edit' ? folder?.parentId || null : parentId || null,
      folderId: folder?.id || null,
      name: folder?.name || '',
      color: folder?.color || '',
    });
  }, []);

  const submitFolderDialog = useCallback(async () => {
    if (!folderDialog) return;
    const name = String(folderDialog.name || '').trim();
    if (!name) {
      toast.error('请输入目录名称');
      return;
    }
    setFolderDialogBusy(true);
    try {
      if (folderDialog.mode === 'create') {
        const res = await api.post('/api/note-folders', {
          name,
          parentId: folderDialog.parentId,
          color: folderDialog.color || '',
        });
        const folder = res.data?.folder;
        await refresh({ silent: true });
        if (folderDialog.parentId) {
          setExpandedIds((prev) => new Set(prev).add(folderDialog.parentId));
        }
        toast.success(`已创建目录「${folder?.name || name}」`);
      } else {
        await api.put(`/api/note-folders/${folderDialog.folderId}`, {
          name,
          color: folderDialog.color || '',
          parentId: folderDialog.parentId || null,
        });
        await refresh({ silent: true });
        if (folderDialog.parentId) setExpandedIds((prev) => new Set(prev).add(folderDialog.parentId));
        toast.success('目录已更新');
      }
      setFolderDialog(null);
    } catch (err) {
      toast.error(err?.message || '保存目录失败');
    } finally {
      setFolderDialogBusy(false);
    }
  }, [folderDialog, refresh, toast]);

  const confirmDeleteFolder = useCallback(async () => {
    const folder = deleteFolderTarget;
    if (!folder) return;
    setDeleteFolderBusy(true);
    try {
      await api.del(`/api/note-folders/${folder.id}`, {});
      if (filter.kind === 'folder' && filter.folderId === folder.id) setFilter({ kind: 'all' });
      setExpandedIds((prev) => {
        const next = new Set(prev);
        next.delete(folder.id);
        return next;
      });
      await refresh({ silent: true });
      toast.success(`已删除目录「${folder.name}」，其中笔记已移入草稿箱`);
      setDeleteFolderTarget(null);
    } catch (err) {
      toast.error(err?.message || '删除目录失败');
    } finally {
      setDeleteFolderBusy(false);
    }
  }, [deleteFolderTarget, filter, refresh, toast]);

  const confirmDeleteNote = useCallback(async () => {
    const target = deleteNoteTarget;
    if (!target) return;
    setDeleteNoteBusy(true);
    try {
      await trashNote(target.id);
      setDeleteNoteTarget(null);
    } finally {
      setDeleteNoteBusy(false);
    }
  }, [deleteNoteTarget, trashNote]);

  const confirmPermanent = useCallback(async () => {
    const target = permanentTarget;
    if (!target) return;
    setPermanentBusy(true);
    try {
      await permanentlyDelete(target.id);
      setPermanentTarget(null);
    } finally {
      setPermanentBusy(false);
    }
  }, [permanentTarget, permanentlyDelete]);

  const confirmEmptyTrash = useCallback(async () => {
    setEmptyTrashBusy(true);
    try {
      const res = await api.del('/api/notes/trash', {});
      await refresh({ silent: true });
      toast.success(`已清空回收站（${res.data?.removed ?? 0} 篇）`);
      setEmptyTrashOpen(false);
    } catch (err) {
      toast.error(err?.message || '清空回收站失败');
    } finally {
      setEmptyTrashBusy(false);
    }
  }, [refresh, toast]);

  const confirmEmptyDrafts = useCallback(async () => {
    setEmptyDraftsBusy(true);
    if (docRef.current && !docRef.current.folderId && !docRef.current.folderIndex && autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    try {
      const res = await api.del('/api/notes/drafts', {});
      const movedIds = new Set(res.data?.ids || []);
      for (const id of movedIds) cacheRef.current.delete(id);
      if (docRef.current?.id && movedIds.has(docRef.current.id)) {
        dirtyRef.current = false;
        setDirty(false);
        setExternalConflict(null);
        docRef.current = null;
        setDoc(null);
      }
      if (movedIds.size > 0) {
        setOpenTabs((prev) => prev.filter((x) => !movedIds.has(x)));
        if (movedIds.has(activeTabRef.current)) setActiveTab('home');
      }
      await refresh({ silent: true });
      toast.success(`已清空草稿箱，${res.data?.moved ?? 0} 篇笔记已移入回收站`);
      setEmptyDraftsOpen(false);
    } catch (err) {
      toast.error(err?.message || '清空草稿箱失败');
    } finally {
      setEmptyDraftsBusy(false);
    }
  }, [refresh, toast]);

  /* ------------------------------- render -------------------------------- */
  const listHeaderTitle = filterTitle;
  const activeDoc = doc && doc.id === activeNoteId ? doc : null;

  const outline = useMemo(() => {
    if (!doc || doc.id !== activeNoteId) return [];
    try {
      return extractToc(doc.content || '', { maxDepth: 6 });
    } catch {
      return [];
    }
  }, [doc, activeNoteId]);
  outlineRef.current = outline;

  const activeHeading = useMemo(() => {
    if (!outline.length) return null;
    return outline.find((h) => h.id === activeHeadingId) || outline[0];
  }, [outline, activeHeadingId]);

  useEffect(() => {
    if (!outlineOpen || sidePanelTab !== 'outline' || !activeHeadingId) return;
    const nav = outlineNavRef.current;
    if (!nav) return;
    const btn = nav.querySelector('[data-active-heading="true"]');
    btn?.scrollIntoView?.({ block: 'nearest' });
  }, [activeHeadingId, outlineOpen, sidePanelTab]);

  const seriesOptions = useMemo(
    () => Array.from(new Set((notes || []).map((n) => n.series).filter(Boolean))).sort((a, b) => compareLexAsc(a, b)),
    [notes],
  );

  const commitTagsField = useCallback(() => {
    const cur = docRef.current;
    if (!cur) return;
    const tags = Array.from(
      new Set(
        String(tagsField || '')
          .split(/[,，]/)
          .map((t) => t.trim().replace(/^#/, ''))
          .filter(Boolean),
      ),
    );
    if (JSON.stringify(tags) !== JSON.stringify(cur.tags || [])) {
      patchDocAndDirty({ tags });
    } else {
      setTagsField((cur.tags || []).join(', '));
    }
  }, [patchDocAndDirty, tagsField]);

  const togglePreviewTask = useCallback(
    (index, checked) => {
      const cur = docRef.current;
      if (!cur) return;
      const lines = String(cur.content || '').split('\n');
      let count = -1;
      for (let i = 0; i < lines.length; i += 1) {
        if (/^\s*[-*+]\s+\[[ xX]\]\s/.test(lines[i])) {
          count += 1;
          if (count === index) {
            lines[i] = checked ? lines[i].replace('[ ]', '[x]') : lines[i].replace(/\[[xX]\]/, '[ ]');
            break;
          }
        }
      }
      patchDoc({ content: lines.join('\n') });
      markDirty();
    },
    [markDirty, patchDoc],
  );

  useEffect(() => {
    try {
      localStorage.setItem('orbit:note-outline-open', outlineOpen ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [outlineOpen]);

  useEffect(() => {
    try {
      localStorage.setItem('orbit:note-side-tab', sidePanelTab);
    } catch {
      /* ignore */
    }
  }, [sidePanelTab]);

  const jumpToHeading = useCallback((heading) => {
    if (!heading) return;
    const id = typeof heading === 'string' ? heading : heading.id;
    const line = typeof heading === 'object' ? heading.line : null;
    setActiveHeadingId(id || '');

    if (viewModeRef.current !== 'preview' && line) {
      editorRef.current?.scrollToLine?.(line);
    }
    if (viewModeRef.current !== 'edit' && id) {
      const container = previewRef.current?.getContainer?.();
      let el = null;
      try {
        el = container?.querySelector(`#${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id}`);
      } catch {
        el = null;
      }
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const applyMarkdown = useCallback(
    (kind, payload = {}) => {
      const view = editorRef.current?.getView?.();
      const cur = docRef.current;
      if (!cur) return;
      const state = view?.state;
      const inEditor = !!(view && state && viewModeRef.current !== 'preview');

      const appendBlock = (text) => {
        if (inEditor) {
          const sel = view.state.selection.main;
          const before = view.state.sliceDoc(Math.max(0, sel.from - 1), sel.from);
          const prefix = sel.from > 0 && before !== '\n' ? '\n\n' : '';
          const insert = `${prefix}${text}\n`;
          view.dispatch({
            changes: { from: sel.from, to: sel.to, insert },
            selection: { anchor: sel.from + insert.length },
            scrollIntoView: true,
          });
          view.focus();
        } else {
          const base = String(docRef.current?.content || '').replace(/\s+$/, '');
          patchDoc({ content: base ? `${base}\n\n${text}\n` : `${text}\n` });
          markDirty();
          if (viewModeRef.current === 'preview') setViewMode('split');
          toast.message('已追加到文末（预览模式下）');
        }
      };

      const wrapSelection = (before, after, placeholder) => {
        if (!inEditor) {
          toast.message('请切换到编辑或分屏模式后使用行内格式');
          return;
        }
        const sel = view.state.selection.main;
        const { from, to } = sel;
        const selected = view.state.sliceDoc(from, to);
        const prev = from >= before.length ? view.state.sliceDoc(from - before.length, from) : '';
        const next = view.state.sliceDoc(to, to + after.length);
        if (prev === before && next === after) {
          view.dispatch({
            changes: [
              { from: from - before.length, to: from, insert: '' },
              { from: to, to: to + after.length, insert: '' },
            ],
            selection: { anchor: from - before.length, head: to - before.length },
          });
          view.focus();
          return;
        }
        const text = selected || placeholder;
        view.dispatch({
          changes: { from, to, insert: `${before}${text}${after}` },
          selection: { anchor: from + before.length, head: from + before.length + text.length },
          scrollIntoView: true,
        });
        view.focus();
      };

      const prefixLines = (prefix, transform, numbered = false) => {
        if (!inEditor) {
          toast.message('请切换到编辑或分屏模式后使用格式工具');
          return;
        }
        const sel = view.state.selection.main;
        const first = view.state.doc.lineAt(sel.from);
        const last = view.state.doc.lineAt(sel.to);
        const changes = [];
        let idx = 0;
        for (let n = first.number; n <= last.number; n += 1) {
          const line = view.state.doc.line(n);
          const bare = transform ? transform(line.text) : line.text;
          changes.push({ from: line.from, to: line.to, insert: `${numbered ? `${idx + 1}. ` : prefix}${bare}` });
          idx += 1;
        }
        view.dispatch({ changes, scrollIntoView: true });
        view.focus();
      };

      const setHeading = (level) => {
        if (!inEditor) {
          toast.message('请切换到编辑或分屏模式后使用标题');
          return;
        }
        const sel = view.state.selection.main;
        const first = view.state.doc.lineAt(sel.from);
        const last = view.state.doc.lineAt(sel.to);
        const prefix = `${'#'.repeat(level)} `;
        const changes = [];
        for (let n = first.number; n <= last.number; n += 1) {
          const line = view.state.doc.line(n);
          const bare = line.text.replace(/^#{1,6}\s+/, '');
          changes.push({ from: line.from, to: line.to, insert: `${prefix}${bare}` });
        }
        view.dispatch({ changes, scrollIntoView: true });
        view.focus();
      };

      const replaceSelectionBlock = (make) => {
        if (!inEditor) {
          appendBlock(make('').trim());
          return;
        }
        const sel = view.state.selection.main;
        const selected = view.state.sliceDoc(sel.from, sel.to);
        const block = make(selected);
        const cursorStart = block.indexOf(selected || '\u0000');
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: block },
          selection: {
            anchor: sel.from + 3,
            head: sel.from + 3 + (selected || (block.length > 6 ? block.length - 6 : 0)),
          },
          scrollIntoView: true,
        });
        void cursorStart;
        view.focus();
      };

      switch (kind) {
        case 'h1':
          setHeading(1);
          break;
        case 'h2':
          setHeading(2);
          break;
        case 'h3':
          setHeading(3);
          break;
        case 'bold':
          wrapSelection('**', '**', '粗体文本');
          break;
        case 'italic':
          wrapSelection('*', '*', '斜体文本');
          break;
        case 'strike':
          wrapSelection('~~', '~~', '删除线文本');
          break;
        case 'highlight':
          wrapSelection('==', '==', '重点高亮');
          break;
        case 'inlineCode':
          wrapSelection('`', '`', 'code');
          break;
        case 'codeBlock':
          replaceSelectionBlock((selected) => `\`\`\`\n${selected || '// code here'}\n\`\`\``);
          break;
        case 'math':
          replaceSelectionBlock((selected) => `$$\n${selected || 'E = mc^2'}\n$$`);
          break;
        case 'mermaid':
          appendBlock('```mermaid\nflowchart LR\n  A[开始] --> B{判断}\n  B -->|是| C[执行]\n  B -->|否| D[结束]\n```');
          break;
        case 'quote':
          prefixLines('> ', (t) => t.replace(/^>\s?/, ''));
          break;
        case 'ul':
          prefixLines('- ', (t) => t.replace(/^([-*+]|\d+\.)\s+/, ''));
          break;
        case 'ol':
          prefixLines('', (t) => t.replace(/^([-*+]|\d+\.)\s+/, ''), true);
          break;
        case 'todo':
          prefixLines('- [ ] ', (t) => t.replace(/^[-*+]\s+\[[ xX]\]\s+/, ''));
          break;
        case 'hr':
          appendBlock('---');
          break;
        case 'table': {
          const rows = Math.max(1, Number(payload.rows) || 3);
          const cols = Math.max(1, Number(payload.cols) || 3);
          const header = `| ${Array.from({ length: cols }, (_, i) => `列 ${i + 1}`).join(' | ')} |`;
          const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`;
          const body = Array.from({ length: Math.max(0, rows - 1) }, () => `| ${Array.from({ length: cols }, () => ' ').join(' | ')} |`);
          appendBlock([header, sep, ...body].join('\n'));
          break;
        }
        case 'callout': {
          const type = String(payload.type || 'note').toUpperCase();
          const folded = payload.folded ? '-' : '';
          appendBlock(`> [!${type}]${folded} 标题\n> 内容`);
          break;
        }
        case 'bookmark': {
          const title = String(payload.title || '链接').replace(/[\]]/g, '\\]');
          appendBlock(`[${title}](${payload.url || ''})`);
          break;
        }
        default:
          break;
      }
    },
    [markDirty, patchDoc, toast],
  );

  const handleSeriesChange = useCallback(
    (e) => {
      const value = e.target.value;
      const cur = docRef.current;
      if (!cur) return;
      const patch = { series: value };
      if (value && seriesOptions.includes(value) && cur.series !== value) {
        const max = (notes || [])
          .filter((n) => n.series === value && n.id !== cur.id)
          .reduce((m, n) => Math.max(m, n.seriesOrder || 0), 0);
        patch.seriesOrder = max + 1;
      }
      patchDocAndDirty(patch);
    },
    [notes, patchDocAndDirty, seriesOptions],
  );

  const renderEditor = () => {
    if (!activeDoc) {
      return (
        <div className="flex h-full min-h-0 items-center justify-center p-6">
          <div className="w-full max-w-md">
            {docError ? (
              <div className="orbit-card p-6 text-center">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-destructive/12 text-destructive">
                  <AlertTriangle size={18} />
                </div>
                <h3 className="text-sm font-semibold">无法打开这篇笔记</h3>
                <p className="mt-1.5 text-md leading-relaxed text-muted-foreground">{docError}</p>
                <div className="mt-4 flex justify-center gap-2">
                  <Button variant="primary" size="sm" onClick={retryLoad}>
                    <RotateCcw size={13} /> 重试
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => closeTab(activeNoteId)}>
                    关闭标签
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 px-2">
                <div className="orbit-skeleton h-8 w-3/4" />
                <div className="orbit-skeleton h-4 w-1/2" />
                <div className="orbit-skeleton h-4 w-full" />
                <div className="orbit-skeleton h-4 w-11/12" />
                <div className="orbit-skeleton h-4 w-4/5" />
                <div className="flex items-center gap-2 pt-2 text-xs text-muted-foreground">
                  <Spinner size={13} /> 正在打开笔记…
                </div>
              </div>
            )}
          </div>
        </div>
      );
    }

    const folderLabel = folderPathOf(folders, activeDoc.folderId);
    const content = activeDoc.content || '';
    const charCount = content.length;
    const lineCount = content ? content.split('\n').length : 0;
    const minutes = Math.max(1, Math.round(charCount / 400));
    const linkedTaskCount =
      (tasks || []).filter((t) => (t.linkedNoteIds || []).includes(activeDoc.id)).length +
      (activeDoc.linkedTaskIds || []).filter(
        (id) => !(tasks || []).some((t) => t.id === id && (t.linkedNoteIds || []).includes(activeDoc.id)),
      ).length;
    const keywords = Array.isArray(activeDoc.keywords) ? activeDoc.keywords.slice(0, 10) : [];
    const trashed = !!activeMeta?.trashedAt;
    const tagList = Array.isArray(activeDoc.tags) ? activeDoc.tags : [];
    const metaCount = tagList.length + (activeDoc.series ? 1 : 0) + (activeDoc.folderId ? 1 : 0);
    const metaSummary = [
      `目录：${folderLabel}`,
      tagList.length ? `标签：${tagList.map((t) => `#${t}`).join(' ')}` : '',
      activeDoc.series ? `系列：${activeDoc.series}${activeDoc.seriesOrder ? ` #${activeDoc.seriesOrder}` : ''}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const savedTimeLabel = lastSavedAt
      ? `${String(lastSavedAt.getHours()).padStart(2, '0')}:${String(lastSavedAt.getMinutes()).padStart(2, '0')}`
      : '';
    const externalTimeLabel = externalSyncAt
      ? `${String(externalSyncAt.getHours()).padStart(2, '0')}:${String(externalSyncAt.getMinutes()).padStart(2, '0')}`
      : '';

    return (
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
        {activeDoc.folderIndex ? (
          <div className="flex h-7 shrink-0 items-center gap-1.5 border-b border-brand/20 bg-brand/5 px-3 text-xs text-brand">
            <NotebookText size={12} strokeWidth={1.75} /> 目录主页（MOC）· 自动维护
            <span className="text-brand/60">锚点外的内容可自由编辑</span>
          </div>
        ) : null}
        {trashed ? (
          <div className="flex h-8 shrink-0 items-center gap-2 border-b border-destructive/25 bg-destructive/10 px-3 text-xs text-destructive">
            <AlertTriangle size={13} /> 这篇笔记位于回收站
            <span className="flex-1" />
            <Button variant="secondary" size="xs" onClick={() => restoreTrashed(activeDoc.id)}>
              <RotateCcw size={11} /> 还原到原分类
            </Button>
            <Button variant="destructive" size="xs" onClick={() => setPermanentTarget(activeMeta)}>
              <Trash2 size={11} /> 彻底物理删除
            </Button>
          </div>
        ) : null}
        {externalConflict ? (
          <div
            role="status"
            data-testid="external-conflict-banner"
            className="flex shrink-0 flex-wrap items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-600 dark:text-amber-300"
          >
            <AlertTriangle size={13} className="shrink-0" />
            <span>检测到磁盘文件已被外部工具修改，当前编辑器有未保存草稿</span>
            <span className="flex-1" />
            <Button variant="secondary" size="xs" onClick={acceptExternalRevision}>
              <RotateCcw size={11} /> 加载外部最新
            </Button>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => {
                setExternalConflict(null);
                saveNoteRef.current?.('manual');
              }}
            >
              <Save size={11} /> 保留草稿并另存副本
            </Button>
            <button
              type="button"
              onClick={() => {
                dismissedConflictRevRef.current = externalConflict.doc?.revision || '';
                setExternalConflict(null);
              }}
              className="rounded px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              忽略
            </button>
          </div>
        ) : null}

        <div className={cn('flex min-h-0 flex-1 flex-col', zen && 'w-full')}>
          {!zen ? (
            <div className="shrink-0 border-b border-border">
              <div className="px-3 py-2 sm:px-4">
                <div className="flex flex-wrap items-center gap-2">
                  {railCollapsed ? (
                    <button
                      type="button"
                      onClick={toggleRail}
                      title="展开目录栏"
                      aria-label="展开目录栏"
                      className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:flex"
                    >
                      <PanelLeftOpen size={14} strokeWidth={1.75} />
                    </button>
                  ) : null}
                  <input
                    ref={titleInputRef}
                    value={activeDoc.title}
                    onChange={(e) => patchDocAndDirty({ title: e.target.value })}
                    onBlur={() => {
                      if (dirtyRef.current) saveNoteRef.current?.('auto');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (dirtyRef.current) saveNoteRef.current?.('auto');
                        editorRef.current?.focus();
                      }
                    }}
                    placeholder="笔记标题"
                    aria-label="笔记标题"
                    spellCheck={false}
                    className="h-8 min-w-[138px] flex-1 bg-transparent text-xl font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground"
                  />
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  <Button
                    size="xs"
                    variant={detailsOpen ? 'secondary' : 'ghost'}
                    aria-expanded={detailsOpen}
                    onClick={() => setDetailsOpen((v) => !v)}
                    title={metaSummary || '目录、标签、系列与关键词'}
                    className="gap-1"
                  >
                    <span>属性</span>
                    {!detailsOpen && metaCount > 0 ? (
                      <span className="rounded bg-brand/12 px-1 py-px font-mono text-[10px] tabular-nums text-brand">
                        {metaCount}
                      </span>
                    ) : null}
                    <ChevronDown size={12} className={cn('transition-transform', detailsOpen && 'rotate-180')} />
                  </Button>
                  <button
                    type="button"
                    onClick={() => patchDocAndDirty({ isPublic: !activeDoc.isPublic })}
                    title={activeDoc.isPublic ? '已公开到数字花园 · 点击设为私密' : '私密 · 点击设为公开'}
                    aria-label="切换公开状态"
                    className={cn(
                      'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors',
                      activeDoc.isPublic
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/15'
                        : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {activeDoc.isPublic ? <Globe2 size={12} strokeWidth={1.75} /> : <Lock size={12} strokeWidth={1.75} />}
                    <span className="hidden sm:inline">{activeDoc.isPublic ? '公开' : '私密'}</span>
                  </button>
                  {activeDoc.pinned ? (
                    <IconButton
                      size="icon-sm"
                      title="已置顶 · 点击取消置顶"
                      aria-label="取消置顶"
                      onClick={() => patchDocAndDirty({ pinned: false })}
                      className="text-amber-400 hover:bg-amber-500/10"
                    >
                      <Pin size={14} strokeWidth={1.75} className="fill-current" />
                    </IconButton>
                  ) : null}
                  <Button
                    variant={dirty ? 'primary' : 'ghost'}
                    size="sm"
                    onClick={() => saveNoteRef.current?.('manual')}
                    disabled={saving}
                    title="保存 (⌘S)"
                  >
                    {saving ? <Loader2 size={12} className="animate-spin-slow" /> : <Save size={12} strokeWidth={1.75} />}
                    <span className="hidden md:inline">{saving ? '保存中…' : '保存'}</span>
                  </Button>
                  <div ref={moreMenuRef} className="relative">
                    <IconButton
                      size="icon-sm"
                      title="更多操作（置顶、附件、演示、历史、删除）"
                      aria-label="更多操作"
                      aria-expanded={moreMenuOpen}
                      aria-haspopup="menu"
                      onClick={() => setMoreMenuOpen((v) => !v)}
                      className={moreMenuOpen ? 'bg-accent text-foreground' : ''}
                    >
                      <MoreHorizontal size={15} strokeWidth={1.8} />
                    </IconButton>
                    {moreMenuOpen ? (
                      <div
                        role="menu"
                        aria-label="笔记更多操作"
                        className="animate-pop absolute right-0 top-full z-50 mt-1.5 w-48 rounded-xl border border-border bg-popover p-1 shadow-xl"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            patchDocAndDirty({ pinned: !activeDoc.pinned });
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent"
                        >
                          <Pin size={13} strokeWidth={1.75} className={activeDoc.pinned ? 'fill-current text-amber-400' : 'text-muted-foreground'} />
                          <span>{activeDoc.pinned ? '取消置顶' : '置顶这篇笔记'}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            openAssetsDrawer();
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent"
                        >
                          <Paperclip size={13} strokeWidth={1.75} className="text-muted-foreground" />
                          <span>附件管理（./assets）</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            setSlidesOpen(true);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent"
                        >
                          <Presentation size={13} strokeWidth={1.75} className="text-muted-foreground" />
                          <span>幻灯片全屏演示</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            setHistoryOpen(true);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent"
                        >
                          <History size={13} strokeWidth={1.75} className="text-muted-foreground" />
                          <span>版本历史</span>
                        </button>
                        {!activeDoc.folderIndex ? (
                          <>
                            <div className="my-1 h-px bg-border/80" />
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMoreMenuOpen(false);
                                setDeleteNoteTarget({ id: activeDoc.id, title: activeDoc.title });
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-destructive transition-colors hover:bg-destructive/10"
                            >
                              <Trash2 size={13} strokeWidth={1.75} />
                              <span>移入回收站</span>
                            </button>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>

              {detailsOpen && <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                <label className="inline-flex h-6 items-center gap-1.5 rounded-md border border-input bg-background/50 px-1.5 text-xs text-muted-foreground transition-colors hover:border-brand/40">
                  <Folder size={11} strokeWidth={1.75} className="shrink-0" />
                  <select
                    aria-label="所属目录"
                    value={activeDoc.folderId || ''}
                    onChange={(e) => patchDocAndDirty({ folderId: e.target.value || null })}
                    className="max-w-[200px] cursor-pointer truncate bg-transparent text-xs text-foreground outline-none"
                  >
                    <option value="">草稿箱</option>
                    {folderOptions.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  value={tagsField}
                  onChange={(e) => setTagsField(e.target.value)}
                  onBlur={commitTagsField}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitTagsField();
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="标签（逗号分隔）"
                  aria-label="标签"
                  className="h-7 min-w-[140px] flex-1 rounded-md border border-input bg-background/50 px-2 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-brand/60"
                />
                <input
                  list="orbit-series-list"
                  value={activeDoc.series || ''}
                  onChange={handleSeriesChange}
                  onBlur={() => {
                    if (dirtyRef.current) saveNoteRef.current?.('auto');
                  }}
                  placeholder="所属系列…"
                  aria-label="所属系列"
                  className="h-6 w-[128px] rounded-md border border-input bg-background/50 px-2 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-brand/60"
                />
                <datalist id="orbit-series-list">
                  {seriesOptions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
                {activeDoc.series ? (
                  <input
                    type="number"
                    min={1}
                    value={activeDoc.seriesOrder ?? ''}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      patchDocAndDirty({ seriesOrder: Number.isInteger(n) && n > 0 ? n : null });
                    }}
                    placeholder="#"
                    aria-label="系列序号"
                    title="本章在系列中的序号"
                    className="h-6 w-14 rounded-md border border-input bg-background/50 px-1.5 text-center font-mono text-xs tabular-nums text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-brand/60"
                  />
                ) : null}
              </div>}

              {detailsOpen && keywords.length ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-xs uppercase tracking-[0.14em] text-muted-foreground">关键词</span>
                  {keywords.map((kw) => (
                    <span
                      key={kw}
                      className="rounded border border-border/70 bg-muted/50 px-1.5 py-px font-mono text-xs text-muted-foreground"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              ) : null}
              </div>
            </div>
          ) : null}

          {/* Markdown toolbar: stays visible in both normal & full-width Zen mode */}
          <div className="shrink-0">
            <NoteEditorToolbar
              viewMode={viewMode}
              onChangeViewMode={setViewMode}
              zen={zen}
              onToggleZen={toggleZen}
              lineNumbers={lineNumbers}
              onToggleLineNumbers={() => setLineNumbers((v) => !v)}
              onFind={() => editorRef.current?.openSearch?.()}
              onOpenOutline={toggleOutlinePanel}
              outlineOpen={outlineOpen && sidePanelTab === 'outline'}
              outlineCount={outline.length}
              activeFormats={viewMode !== 'preview' ? cursorState.activeFormats : {}}
              onFormat={applyMarkdown}
              onInsertTable={(rows, cols) => applyMarkdown('table', { rows, cols })}
              onInsertCallout={(type, folded) => applyMarkdown('callout', { type, folded })}
              onInsertBookmark={(title, url) => applyMarkdown('bookmark', { title, url })}
              onApplyTemplate={applyTemplate}
              onUploadImage={handlePasteImages}
              onUploadAttachment={handlePasteImages}
              onOpenAssets={openAssetsDrawer}
              onExportMd={exportActiveNote}
              onExportZip={() => exportNoteZipById(activeDoc.id)}
              uploading={uploadingFiles}
            />
            {/* Hairline reading/writing scroll progress indicator */}
            <div className="h-[2px] w-full overflow-hidden bg-transparent" aria-hidden="true">
              <div
                className={cn(
                  'h-full bg-brand/75 transition-[width,opacity] duration-150 ease-out',
                  isScrollable && scrollProgress > 0.005 ? 'opacity-100' : 'opacity-0',
                )}
                style={{ width: `${Math.round(scrollProgress * 100)}%` }}
              />
            </div>
          </div>

          {/* Editor & preview body (100% full-width in Zen mode) */}
          <div className={cn('flex min-h-0 flex-1 flex-col', zen ? 'pt-0.5' : 'pt-1.5')}>
            <div className="relative flex min-h-0 flex-1 overflow-hidden bg-background">
              {viewMode !== 'preview' ? (
                <div
                  className={cn(
                    'min-h-0 min-w-0 flex-1 overflow-hidden',
                    zen ? 'px-2 sm:px-4' : 'px-1.5 sm:px-2',
                    viewMode === 'split' && 'border-r border-border/60',
                  )}
                >
                  <CodeMirrorMarkdown
                    key={activeDoc.id}
                    ref={editorRef}
                    value={activeDoc.content}
                    onChange={handleContentChange}
                    onSave={() => saveNoteRef.current?.('manual')}
                    noteTitles={noteTitles}
                    onPasteImage={handlePasteImages}
                    onSlashAction={handleSlashAction}
                    onScrollRatio={handleEditorScroll}
                    onScrollInfo={handleEditorScrollInfo}
                    onCursorChange={handleCursorChange}
                    lineNumbers={lineNumbers}
                    autoFocus={false}
                  />
                </div>
              ) : null}
              {viewMode !== 'edit' ? (
                <div className={cn('min-h-0 min-w-0 flex-1', viewMode === 'split' && 'hidden md:block')}>
                  <MarkdownPreview
                    ref={previewRef}
                    content={activeDoc.content}
                    noteTitles={noteTitles}
                    onWikilink={handleWikilink}
                    onFolder={handleFolderChip}
                    onScrollRatio={handlePreviewScroll}
                    onScrollInfo={handlePreviewScrollInfo}
                    onToggleTask={togglePreviewTask}
                    theme={themeFamily === 'light' ? 'light' : 'dark'}
                    className={
                      zen
                        ? 'w-full max-w-none px-5 py-4 sm:px-8 sm:py-5'
                        : 'mx-auto max-w-3xl px-4 py-4 sm:px-6 sm:py-5'
                    }
                  />
                </div>
              ) : null}

              {/* Right-hand docked contextual sidebar: Outline (TOC) + Backlinks */}
              {outlineOpen ? (
                <aside
                  aria-label={sidePanelTab === 'backlinks' ? '双向反链' : '文档大纲'}
                  className="absolute inset-y-0 right-0 z-30 flex w-[244px] max-w-[84vw] shrink-0 flex-col border-l border-border bg-card/95 shadow-xl backdrop-blur-md md:static md:z-auto md:w-[236px] md:bg-surface/45 md:shadow-none md:backdrop-blur-none lg:w-[256px]"
                >
                  <div className="flex h-9 shrink-0 items-center justify-between gap-1 border-b border-border/70 px-2">
                    <div role="tablist" aria-label="文档辅助视图" className="inline-flex items-center gap-0.5">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sidePanelTab === 'outline'}
                        onClick={() => setSidePanelTab('outline')}
                        className={cn(
                          'inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors',
                          sidePanelTab === 'outline'
                            ? 'bg-brand/12 text-brand'
                            : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
                        )}
                      >
                        <ListTree size={12} strokeWidth={1.8} />
                        <span>大纲</span>
                        <span className="font-mono text-[10px] tabular-nums opacity-80">{outline.length}</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sidePanelTab === 'backlinks'}
                        onClick={() => {
                          setSidePanelTab('backlinks');
                          loadBacklinks(activeDoc.id);
                        }}
                        className={cn(
                          'inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors',
                          sidePanelTab === 'backlinks'
                            ? 'bg-brand/12 text-brand'
                            : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
                        )}
                      >
                        <Link2 size={12} strokeWidth={1.8} />
                        <span>反链</span>
                        <span className="font-mono text-[10px] tabular-nums opacity-80">{backlinkCount}</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOutlineOpen(false)}
                      title="收起辅助边栏"
                      aria-label="收起辅助边栏"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    >
                      <X size={13} strokeWidth={1.8} />
                    </button>
                  </div>
                  <div className="orbit-scroll min-h-0 flex-1 overflow-y-auto px-2 py-2">
                    {sidePanelTab === 'outline' ? (
                      outline.length === 0 ? (
                        <div className="px-2 py-6 text-center">
                          <p className="text-xs font-medium text-muted-foreground">暂无标题</p>
                          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground/80">
                            使用 <span className="font-mono">#</span> / <span className="font-mono">##</span> 创建标题后将自动生成大纲目录
                          </p>
                        </div>
                      ) : (
                        <nav ref={outlineNavRef} aria-label="标题导航" className="space-y-0.5">
                          {outline.map((h) => {
                            const isActive = activeHeading?.id === h.id;
                            return (
                              <button
                                key={h.id}
                                type="button"
                                data-active-heading={isActive ? 'true' : undefined}
                                onClick={() => jumpToHeading(h)}
                                className={cn(
                                  'group relative flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 text-left text-xs leading-snug transition-colors',
                                  isActive
                                    ? 'bg-brand/12 font-medium text-brand'
                                    : h.depth === 1
                                      ? 'font-semibold text-foreground hover:bg-accent/80'
                                      : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
                                )}
                                style={{ paddingLeft: Math.min(h.depth - 1, 4) * 12 + 10 }}
                                title={h.text}
                              >
                                {isActive ? (
                                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-full bg-brand" />
                                ) : null}
                                <span
                                  className={cn(
                                    'h-1 w-1 shrink-0 rounded-full transition-colors',
                                    isActive
                                      ? 'bg-brand'
                                      : h.depth === 1
                                        ? 'bg-foreground/45 group-hover:bg-brand'
                                        : 'bg-border group-hover:bg-muted-foreground',
                                  )}
                                />
                                <span className="min-w-0 flex-1 truncate">{h.text}</span>
                              </button>
                            );
                          })}
                        </nav>
                      )
                    ) : backlinks.loading ? (
                      <div className="flex items-center gap-2 px-2 py-6 text-xs text-muted-foreground">
                        <Spinner size={13} /> 正在查找引用…
                      </div>
                    ) : backlinks.items.length === 0 ? (
                      <div className="px-2 py-6 text-center">
                        <p className="text-xs font-medium text-muted-foreground">暂无双向反链</p>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground/80">
                          在其他笔记中输入 <span className="font-mono">[[{activeDoc.title || '标题'}]]</span> 即可建立引用
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {backlinks.items.map((item) => (
                          <button
                            key={item.noteId}
                            type="button"
                            onClick={() => openNoteTab(item.noteId)}
                            className="block w-full rounded-lg border border-border/70 bg-card/60 px-2.5 py-2 text-left transition-colors hover:border-brand/35 hover:bg-brand/6"
                          >
                            <div className="flex items-center gap-1.5">
                              <FileText size={11} className="shrink-0 text-brand" />
                              <span className="truncate text-xs font-medium text-foreground">{item.title}</span>
                            </div>
                            {item.excerpt ? (
                              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">{item.excerpt}</p>
                            ) : null}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </aside>
              ) : null}
            </div>
          </div>

          {/* Status bar */}
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border bg-surface/60 px-3 py-1 text-xs text-muted-foreground">
            <span className="font-mono tabular-nums">字数 {charCount.toLocaleString()}</span>
            <span className="hidden font-mono tabular-nums sm:inline">行数 {lineCount}</span>
            <span className="hidden font-mono tabular-nums sm:inline">约 {minutes} 分钟</span>
            <button
              type="button"
              onClick={openBacklinks}
              className={cn(
                'inline-flex items-center gap-1 transition-colors hover:text-brand',
                outlineOpen && sidePanelTab === 'backlinks' && 'font-medium text-brand',
              )}
            >
              <Link2 size={11} strokeWidth={1.75} /> 双向反链 ({backlinkCount})
            </button>
            <span className="hidden items-center gap-1 md:inline-flex">
              <ListChecks size={11} strokeWidth={1.75} /> 关联任务 ({linkedTaskCount})
            </span>
            {activeHeading ? (
              <button
                type="button"
                onClick={() => {
                  setSidePanelTab('outline');
                  setOutlineOpen(true);
                }}
                title={`当前章节：${activeHeading.text}（点击查看大纲）`}
                className="hidden min-w-0 max-w-[220px] items-center gap-1 truncate text-muted-foreground/90 transition-colors hover:text-brand xl:inline-flex"
              >
                <span className="text-brand/75">§</span>
                <span className="truncate">{activeHeading.text}</span>
              </button>
            ) : (
              <span className="hidden min-w-0 truncate text-muted-foreground lg:inline">{folderLabel}</span>
            )}
            <span className="ml-auto inline-flex items-center gap-2.5 font-mono text-xs tabular-nums text-muted-foreground">
              {viewMode !== 'preview' && cursorState.selectionChars > 0 ? (
                <span className="font-medium text-brand">已选 {cursorState.selectionChars} 字</span>
              ) : null}
              {viewMode !== 'preview' ? (
                <span className="hidden sm:inline">
                  行 {cursorState.line}, 列 {cursorState.col}
                </span>
              ) : null}
              {isScrollable ? (
                <span className="hidden md:inline" title="当前阅读/滚动进度">
                  {Math.round(scrollProgress * 100)}%
                </span>
              ) : null}
              {saving ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 size={10} className="animate-spin-slow" /> 保存中
                </span>
              ) : dirty ? (
                <span className="inline-flex items-center gap-1.5 text-amber-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> 未保存（⌘S）
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5"
                  title={
                    liveSyncStatus === 'reconnecting'
                      ? '正在重连本地文件实时监听…'
                      : '实时感知已开启 · 第三方工具修改本地 Markdown 将自动同步'
                  }
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      liveSyncStatus === 'reconnecting'
                        ? 'bg-amber-400'
                        : externalTimeLabel
                          ? 'bg-brand'
                          : 'bg-emerald-500',
                    )}
                  />
                  <span>
                    已同步
                    {externalTimeLabel
                      ? ` · 外部 ${externalTimeLabel}`
                      : savedTimeLabel
                        ? ` · ${savedTimeLabel}`
                        : ''}
                  </span>
                </span>
              )}
            </span>
          </div>
        </div>
      </div>
    );
  };

  /* --------------------------------- JSX --------------------------------- */
  if (shellLoading && !notes && !folders) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size={20} />
      </div>
    );
  }

  /* ------------------- external file drag & drop import ------------------ */
  const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  const handleFileDragEnter = useCallback((e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    fileDragDepthRef.current += 1;
    setFileDragOver(true);
  }, []);
  const handleFileDragOver = useCallback((e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!fileDragOver) setFileDragOver(true);
  }, [fileDragOver]);
  const handleFileDragLeave = useCallback((e) => {
    if (!hasFiles(e)) return;
    fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
    if (fileDragDepthRef.current === 0) setFileDragOver(false);
  }, []);
  const handleFileDrop = useCallback(
    async (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      fileDragDepthRef.current = 0;
      setFileDragOver(false);
      const files = Array.from(e.dataTransfer.files || []);
      if (!files.length) return;
      const mdFiles = files.filter((f) => /\.(md|markdown|txt)$/i.test(f.name || ''));
      const mediaFiles = files.filter(
        (f) => String(f.type || '').startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|svg|pdf)$/i.test(f.name || ''),
      );
      try {
        if (mdFiles.length) {
          const payload = await Promise.all(
            mdFiles.map(async (f) => ({ name: f.name, content: await f.text() })),
          );
          const res = await api.post('/api/notes/import', { files: payload });
          await refresh({ silent: true });
          const imported = res.data?.notes || [];
          toast.success(`已批量导入 ${imported.length || payload.length} 篇 Markdown 笔记`);
          if (imported[0]?.id) openNoteTab(imported[0].id);
        }
        if (mediaFiles.length) {
          if (!docRef.current) {
            toast.error('请先打开一篇笔记，再拖入图片或 PDF 附件');
          } else {
            await handlePasteImages(mediaFiles);
          }
        }
      } catch (err) {
        toast.error(err?.message || '导入失败');
      }
    },
    [handlePasteImages, openNoteTab, refresh, toast],
  );

  const renderRail = () => (
    <NotesExplorerRail
      folders={folders}
      notes={notes}
      activeNoteId={activeNoteId}
      activeTab={activeTab}
      expandedIds={expandedIds}
      onToggleFolder={toggleFolder}
      onExpandAll={expandAll}
      onCollapseAll={collapseAll}
      onExpandFolders={onExpandFolders}
      query={query}
      setQuery={setQuery}
      searching={searching}
      searchResults={searchResults}
      onOpenNote={handleOpenNote}
      onOpenHome={() => {
        setRailOpenMobile(false);
        goHome();
      }}
      onOpenMoc={handleOpenMoc}
      onCreateNote={(folderId) => createNoteIn(folderId || null)}
      onCreateTemplate={(templateId) => createNoteIn(null, templateId)}
      onDaily={openDaily}
      onCreateFolder={(parentId) => openFolderDialog('create', parentId, null)}
      onEditFolder={(folder) => openFolderDialog('edit', null, folder)}
      onRequestDeleteFolder={(folder) => setDeleteFolderTarget(folder)}
      onRequestEmptyDrafts={() => setEmptyDraftsOpen(true)}
      onRequestEmptyTrash={() => setEmptyTrashOpen(true)}
      onRequestPermanentDelete={(note) => setPermanentTarget(note)}
      onMoveNote={moveNoteTo}
      onTrashNote={trashNote}
      onRestoreNote={restoreTrashed}
      onRenameNote={renameNoteById}
      onTogglePin={togglePinById}
      onExportNote={(note) => exportNoteById(note.id)}
      onExportZip={(note) => exportNoteZipById(note.id)}
      onInsertAsset={insertAssetForNote}
      onCollapseRail={handleCollapseRail}
      onPrefetchNote={prefetchNote}
    />
  );

  return (
    <div
      className="flex h-full min-h-0 w-full"
      onDragEnter={handleFileDragEnter}
      onDragOver={handleFileDragOver}
      onDragLeave={handleFileDragLeave}
      onDrop={handleFileDrop}
    >
      {fileDragOver ? (
        <div className="pointer-events-none fixed inset-0 z-[75] flex items-center justify-center bg-background/70 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-brand/60 bg-card/95 px-8 py-6 text-center shadow-2xl">
            <FileUp size={24} strokeWidth={1.75} className="mx-auto mb-2 text-brand" />
            <p className="text-sm font-semibold text-foreground">松开即可批量导入 Markdown 笔记</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {activeNoteId ? '也可以拖入图片 / PDF，自动存入 ./assets/ 并插入光标处' : '.md / .markdown 文件会自动解析 frontmatter'}
            </p>
          </div>
        </div>
      ) : null}
      {!railCollapsed && !zen ? (
        <>
          <div className="hidden min-h-0 shrink-0 lg:flex" style={{ width: railWidth }}>
            {renderRail()}
          </div>
          <div className="hidden min-h-0 shrink-0 lg:flex">
            <ResizeHandle
              width={railWidth}
              min={180}
              max={420}
              defaultValue={250}
              onChange={setRailWidth}
              storageKey="favhub:notes-rail-width"
              ariaLabel="调整目录栏宽度 · 双击复位"
            />
          </div>
        </>
      ) : null}

      {railOpenMobile ? (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <button
            type="button"
            className="orbit-overlay animate-fade-in !absolute"
            style={{ zIndex: 0 }}
            aria-label="关闭目录栏"
            onClick={() => setRailOpenMobile(false)}
          />
          <div className="animate-slide-left absolute inset-y-0 left-0 z-10 shadow-2xl" style={{ width: 'min(300px, 86vw)' }}>
            {renderRail()}
          </div>
        </div>
      ) : null}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <NoteTabsBar
          tabs={openTabs.map((id) => ({ id, title: notesById.get(id)?.title || '笔记' }))}
          activeTab={activeTab}
          notesById={notesById}
          dirty={dirty}
          onSelect={handleOpenNote}
          onClose={closeTab}
          onCloseOthers={closeOthers}
          onCloseAll={closeAll}
          onHome={goHome}
          onNewNote={() => createNoteIn(activeNoteId ? activeMeta?.folderId ?? null : null)}
          onZen={toggleZen}
          onCopyLink={(title) => toast.success(`已复制双链 [[${title}]]`)}
          onToggleRail={toggleRail}
          railCollapsed={railCollapsed}
        />

        <div className="flex min-h-0 min-w-0 flex-1">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {activeTab === 'home' || !activeNoteId ? (
              <NotesHomeView
                onOpenNote={handleOpenNote}
                onSelectFolder={handleHomeFolder}
                onCreateNote={(folderId) => createNoteIn(folderId || null)}
                onCreateTemplate={(templateId) => createNoteIn(null, templateId)}
                onOpenMoc={handleOpenMoc}
                onDaily={openDaily}
                onNewFolder={(parentId) => openFolderDialog('create', parentId, null)}
                onOpenHome={() => goHome()}
              />
            ) : (
              renderEditor()
            )}
          </div>
        </div>
      </div>

      {/* History dialog */}
      <NoteHistoryDialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        noteId={activeNoteId}
        noteTitle={activeDoc?.title || activeMeta?.title || ''}
        currentContent={activeDoc?.content || ''}
        onRestored={handleRestored}
      />

      {/* Slides */}
      <NoteSlidesModal
        open={slidesOpen}
        onClose={() => setSlidesOpen(false)}
        title={activeDoc?.title || ''}
        content={activeDoc?.content || ''}
      />

      {/* Assets drawer */}
      <Drawer
        open={assetsState.open}
        onClose={() => setAssetsState((s) => ({ ...s, open: false }))}
        title="笔记附件"
        description="本页专属 ./assets/ 图片与文件；粘贴大于 300KB 的截图会自动转 WebP"
        width={460}
        headerExtra={
          <Button variant="outline" size="xs" onClick={() => assetsInputRef.current?.click()} disabled={assetsState.uploading}>
            {assetsState.uploading ? <Loader2 size={12} className="animate-spin-slow" /> : <Upload size={12} />}
            {assetsState.uploading ? '上传中…' : '上传'}
          </Button>
        }
      >
        <input
          ref={assetsInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = '';
            if (files.length) uploadAssets(files);
          }}
        />
        {assetsState.loading ? (
          <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
            <Spinner size={14} /> 读取附件…
          </div>
        ) : assetsState.error ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/8 px-3 py-2.5 text-xs text-destructive">
            {assetsState.error}
            <button type="button" onClick={loadAssets} className="ml-2 underline">
              重试
            </button>
          </div>
        ) : assetsState.items.length === 0 ? (
          <EmptyState
            compact
            icon={<Paperclip size={18} />}
            title="还没有附件"
            description="上传图片或 PDF，或直接在编辑器中粘贴截图，附件会保存在这篇笔记的 ./assets/ 目录。"
            action={
              <Button variant="primary" size="sm" onClick={() => assetsInputRef.current?.click()} disabled={assetsState.uploading}>
                <Upload size={13} /> 选择文件
              </Button>
            }
          />
        ) : (
          <div className="space-y-2">
            {assetsState.items.map((asset) => {
              const isImage = /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(asset.filename || '');
              return (
                <div key={asset.filename} className="rounded-[12px] border border-border/70 bg-card/50 p-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[9px] border border-border/60 bg-muted/40">
                      {isImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={asset.url} alt={asset.filename} className="h-full w-full object-cover" />
                      ) : (
                        <FileUp size={16} className="text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-md font-medium text-foreground">{asset.filename}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {(asset.size / 1024).toFixed(1)} KB · {relativeTime(asset.updatedAt || asset.mtimeMs)}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <IconButton size="icon-sm" title="插入正文" aria-label="插入正文" onClick={() => insertAsset(asset)}>
                        <Plus size={13} />
                      </IconButton>
                      <IconButton
                        size="icon-sm"
                        title="复制 Markdown"
                        aria-label="复制 Markdown"
                        onClick={async () => {
                          const isImg = isImage;
                          const md = isImg ? `![${asset.filename}](${asset.url})` : `[${asset.filename}](${asset.url})`;
                          try {
                            await navigator.clipboard.writeText(md);
                            toast.success('已复制 Markdown');
                          } catch {
                            toast.error('复制失败');
                          }
                        }}
                      >
                        <Copy size={12} />
                      </IconButton>
                      <IconButton size="icon-sm" title="删除附件" aria-label="删除附件" onClick={() => deleteAssetItem(asset)}>
                        <Trash2 size={12} />
                      </IconButton>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Drawer>

      {/* Folder create / edit dialog */}
      <Modal
        open={!!folderDialog}
        onClose={folderDialogBusy ? undefined : () => setFolderDialog(null)}
        title={folderDialog?.mode === 'edit' ? '编辑目录' : '新建目录'}
        description={folderDialog?.mode === 'edit' ? '重命名或改色会同步更新目录主页与物理路径。' : '每个目录都会自动生成一个可编辑的目录主页（MOC）。'}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setFolderDialog(null)} disabled={folderDialogBusy}>
              取消
            </Button>
            <Button variant="primary" onClick={submitFolderDialog} disabled={folderDialogBusy}>
              {folderDialogBusy ? '保存中…' : folderDialog?.mode === 'edit' ? '保存' : '创建目录'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="目录名称" htmlFor="orbit-folder-name">
            <Input
              id="orbit-folder-name"
              data-autofocus
              value={folderDialog?.name || ''}
              onChange={(e) => setFolderDialog((d) => (d ? { ...d, name: e.target.value } : d))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitFolderDialog();
              }}
              placeholder="例如：01-Projects"
              maxLength={60}
            />
          </Field>
          {folderDialog?.mode === 'edit' ? (
            <Field label="父目录（层级）" htmlFor="orbit-folder-parent">
              <select
                id="orbit-folder-parent"
                value={folderDialog?.parentId || ''}
                onChange={(e) => setFolderDialog((d) => (d ? { ...d, parentId: e.target.value || null } : d))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-md text-foreground outline-none transition-colors focus:border-brand/60"
              >
                <option value="">（顶级目录）</option>
                {folderOptions
                  .filter((f) => {
                    if (!folderDialog?.folderId) return true;
                    if (f.id === folderDialog.folderId) return false;
                    return !collectFolderIds(folders, folderDialog.folderId).has(f.id);
                  })
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
              </select>
            </Field>
          ) : null}
          <div>
            <Label>目录颜色</Label>
            <div className="flex flex-wrap items-center gap-2">
              {FOLDER_COLORS.map((color) => (
                <button
                  key={color || 'none'}
                  type="button"
                  aria-label={color ? `颜色 ${color}` : '继承主题色'}
                  onClick={() => setFolderDialog((d) => (d ? { ...d, color } : d))}
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-full border transition-transform hover:scale-105',
                    (folderDialog?.color || '') === color ? 'border-foreground ring-2 ring-brand/40' : 'border-border',
                  )}
                  style={{ background: color || 'var(--brand)' }}
                >
                  {!color ? <span className="text-xs font-semibold text-[var(--brand-foreground)]">A</span> : null}
                </button>
              ))}
              <label className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground">
                <input
                  type="color"
                  aria-label="自定义目录颜色"
                  value={/^#[0-9a-fA-F]{6}$/.test(folderDialog?.color || '') ? folderDialog.color : FOLDER_COLORS[5]}
                  onChange={(e) => setFolderDialog((d) => (d ? { ...d, color: e.target.value } : d))}
                  className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                自定义
              </label>
            </div>
          </div>
          {folderDialog?.mode === 'edit' ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              提示：目录重命名后，其中的笔记物理目录会一起移动；引用旧目录主页标题的双链会自动更新。
            </p>
          ) : null}
        </div>
      </Modal>

      {/* Delete note (to trash) */}
      <ConfirmDialog
        open={!!deleteNoteTarget}
        onClose={() => setDeleteNoteTarget(null)}
        onConfirm={confirmDeleteNote}
        busy={deleteNoteBusy}
        title="移入回收站"
        description={`确定将「${deleteNoteTarget?.title || ''}」移入回收站吗？你可以随时从回收站还原它。`}
        confirmLabel="移入回收站"
        danger
      />

      {/* Permanent delete */}
      <ConfirmDialog
        open={!!permanentTarget}
        onClose={() => setPermanentTarget(null)}
        onConfirm={confirmPermanent}
        busy={permanentBusy}
        title="永久删除笔记"
        description={`「${permanentTarget?.title || ''}」将从磁盘上彻底删除（包括它的附件与历史快照），此操作无法撤销。`}
        confirmLabel="永久删除"
        danger
      />

      {/* Empty drafts */}
      <ConfirmDialog
        open={emptyDraftsOpen}
        onClose={() => setEmptyDraftsOpen(false)}
        onConfirm={confirmEmptyDrafts}
        busy={emptyDraftsBusy}
        title="清空草稿箱"
        description={`将草稿箱中的 ${draftCount} 篇笔记全部移入回收站。你可以随时从回收站还原，或在回收站中彻底删除。`}
        confirmLabel="清空草稿箱"
        danger
      />

      {/* Empty trash */}
      <ConfirmDialog
        open={emptyTrashOpen}
        onClose={() => setEmptyTrashOpen(false)}
        onConfirm={confirmEmptyTrash}
        busy={emptyTrashBusy}
        title="清空回收站"
        description={`将永久删除回收站中的 ${trashCount} 篇笔记及其附件，此操作无法撤销。`}
        confirmLabel="清空回收站"
        danger
      />

      {/* Delete folder */}
      <ConfirmDialog
        open={!!deleteFolderTarget}
        onClose={() => setDeleteFolderTarget(null)}
        onConfirm={confirmDeleteFolder}
        busy={deleteFolderBusy}
        title="删除目录"
        description={`确定删除目录「${deleteFolderTarget?.name || ''}」吗？目录内的 ${(notes || []).filter((n) => n.folderId === deleteFolderTarget?.id && !n.trashedAt && !n.folderIndex).length} 篇笔记会被移入草稿箱，目录主页（MOC）将一并删除。`}
        confirmLabel="删除目录"
        danger
      />
    </div>
  );
}
