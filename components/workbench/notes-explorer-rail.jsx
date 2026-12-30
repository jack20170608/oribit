'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import {
  Home,
  Folder,
  FolderOpen,
  FolderPlus,
  FileText,
  FileImage,
  FileDown,
  ChevronRight,
  ChevronDown,
  Crosshair,
  ChevronsUpDown,
  ChevronsDownUp,
  PanelLeftClose,
  Plus,
  Inbox,
  Trash2,
  NotebookText,
  Pencil,
  ExternalLink,
  Pin,
  Globe2,
  Paperclip,
  StickyNote,
  Search,
  X,
  Loader2,
  RotateCcw,
  Trash,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import { Portal } from '@/components/ui/dialog.jsx';
import { api, relativeTime, compareLexAsc, formatDate } from '@/lib/api.js';
import { cn } from '@/lib/utils.js';

const MODE_KEY = 'favhub:notes-tree-mode';

function fileIsImage(name) {
  return /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i.test(String(name || ''));
}
function fileIsPdf(name) {
  return /\.pdf$/i.test(String(name || ''));
}

function MenuItem({ icon: Icon, label, onClick, danger, iconClass }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[11.5px] transition-colors',
        danger ? 'text-destructive hover:bg-destructive/10' : 'text-foreground hover:bg-accent',
      )}
    >
      {Icon ? <Icon size={13} strokeWidth={1.75} className={cn('shrink-0 text-muted-foreground', iconClass, danger && 'text-destructive')} /> : null}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

function MenuDivider() {
  return <div className="mx-1 my-1 h-px bg-border/70" />;
}

function flattenFolders(folders) {
  const children = new Map();
  for (const f of folders) {
    const key = f.parentId || 'ROOT';
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(f);
  }
  for (const list of children.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || compareLexAsc(a.name, b.name));
  }
  return children;
}

/**
 * Notes Studio directory rail: professional Obsidian/Linear style tree with
 * nested notes, sticky draft/trash dock, inline rename, context menus, drag &
 * drop, lazy attachment subtrees and global search results.
 */
export default function NotesExplorerRail({
  folders,
  notes,
  activeNoteId,
  activeTab,
  expandedIds,
  onToggleFolder,
  onExpandAll,
  onCollapseAll,
  onExpandFolders,
  query,
  setQuery,
  searching,
  searchResults,
  onOpenNote,
  onOpenHome,
  onOpenMoc,
  onCreateNote,
  onCreateFolder,
  onEditFolder,
  onRequestDeleteFolder,
  onRequestEmptyTrash,
  onRequestPermanentDelete,
  onMoveNote,
  onTrashNote,
  onRestoreNote,
  onRenameNote,
  onTogglePin,
  onExportNote,
  onExportZip,
  onInsertAsset,
  onCollapseRail,
  onPrefetchNote,
}) {
  const { toast, refresh } = useWorkbench();
  const [mode, setMode] = useState(() => {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      return ['tree', 'pinned', 'recent'].includes(saved) ? saved : 'tree';
    } catch {
      return 'tree';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, [mode]);

  const [dockOpen, setDockOpen] = useState({ drafts: false, trash: false });
  const [assetOpen, setAssetOpen] = useState(() => new Set());
  const [assetCache, setAssetCache] = useState(() => new Map());
  const [drag, setDrag] = useState(null);
  const [dropKey, setDropKey] = useState(null);
  const [menu, setMenu] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const menuRef = useRef(null);
  const scrollRef = useRef(null);
  const renameInputRef = useRef(null);

  useEffect(() => {
    if (renaming) {
      const t = setTimeout(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select?.();
      }, 30);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [renaming]);

  // close context menu
  useEffect(() => {
    if (!menu) return undefined;
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenu(null);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMenu(null);
        setRenaming(null);
      }
    };
    const onScroll = () => setMenu(null);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onScroll);
    };
  }, [menu]);

  const folderById = useMemo(() => new Map((folders || []).map((f) => [f.id, f])), [folders]);
  const childrenOf = useMemo(() => flattenFolders(folders || []), [folders]);

  const activeFolderNotes = useMemo(() => {
    const map = new Map();
    for (const n of notes || []) {
      if (n.trashedAt || n.folderIndex) continue;
      const key = n.folderId || 'ROOT';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(n);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
        return compareLexAsc(a.title, b.title);
      });
    }
    return map;
  }, [notes]);

  const draftNotes = useMemo(
    () =>
      (notes || [])
        .filter((n) => !n.trashedAt && !n.folderIndex && !n.folderId)
        .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)),
    [notes],
  );
  const trashNotes = useMemo(
    () =>
      (notes || [])
        .filter((n) => !!n.trashedAt)
        .sort((a, b) => (Date.parse(b.trashedAt) || 0) - (Date.parse(a.trashedAt) || 0)),
    [notes],
  );
  const pinnedNotes = useMemo(
    () =>
      (notes || [])
        .filter((n) => !n.trashedAt && !n.folderIndex && n.pinned)
        .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)),
    [notes],
  );
  const recentNotes = useMemo(
    () =>
      (notes || [])
        .filter((n) => !n.trashedAt && !n.folderIndex)
        .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
        .slice(0, 80),
    [notes],
  );

  const countCache = useMemo(() => new Map(), [folders, notes]);
  const countNotes = useCallback(
    (folderId) => {
      if (countCache.has(folderId)) return countCache.get(folderId);
      let total = (activeFolderNotes.get(folderId) || []).length;
      for (const child of childrenOf.get(folderId) || []) total += countNotes(child.id);
      countCache.set(folderId, total);
      return total;
    },
    [countCache, activeFolderNotes, childrenOf],
  );
  const totalNotes = (notes || []).filter((n) => !n.trashedAt && !n.folderIndex).length;
  const totalFolders = (folders || []).length;

  const isMocActiveOfFolder = (folder) => !!folder.indexNoteId && folder.indexNoteId === activeNoteId;
  const homeActive = activeTab === 'home';
  const hasQuery = !!query.trim();
  const mocActiveFolderId = useMemo(
    () => (folders || []).find((f) => f.indexNoteId && f.indexNoteId === activeNoteId)?.id || null,
    [folders, activeNoteId],
  );

  const ancestorIdsOfNote = useCallback(
    (noteId) => {
      const note = (notes || []).find((n) => n.id === noteId);
      const chain = [];
      let cur = note?.folderId || null;
      const seen = new Set();
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        chain.push(cur);
        cur = folderById.get(cur)?.parentId || null;
      }
      return chain;
    },
    [notes, folderById],
  );

  /* ------------------------------ asset subtree ------------------------- */
  const toggleAssets = async (note) => {
    setAssetOpen((prev) => {
      const next = new Set(prev);
      if (next.has(note.id)) next.delete(note.id);
      else next.add(note.id);
      return next;
    });
    if (assetCache.has(note.id)) return;
    setAssetCache((prev) => new Map(prev).set(note.id, { loading: true, assets: [], content: '' }));
    try {
      const [assetsRes, noteRes] = await Promise.all([
        api.get(`/api/notes/${note.id}/assets`),
        api.get(`/api/notes/${note.id}`),
      ]);
      setAssetCache((prev) =>
        new Map(prev).set(note.id, {
          loading: false,
          assets: assetsRes.data?.assets || [],
          content: noteRes.data?.content || '',
        }),
      );
    } catch (err) {
      setAssetCache((prev) => {
        const next = new Map(prev);
        next.delete(note.id);
        return next;
      });
      toast.error(err?.message || '读取附件失败');
    }
  };

  const deleteAsset = async (note, asset) => {
    try {
      await api.del(`/api/notes/${note.id}/assets`, { filename: asset.filename });
      const res = await api.get(`/api/notes/${note.id}/assets`);
      setAssetCache((prev) => {
        const old = prev.get(note.id) || { content: '' };
        return new Map(prev).set(note.id, { ...old, loading: false, assets: res.data?.assets || [] });
      });
      await refresh({ silent: true });
      toast.success('附件已删除');
    } catch (err) {
      toast.error(err?.message || '删除附件失败');
    }
  };

  /* ------------------------------ renames ------------------------------- */
  const commitRename = async () => {
    if (!renaming) return;
    const value = String(renaming.value || '').trim();
    const current = renaming;
    setRenaming(null);
    if (!value) return;
    if (current.original === value) return;
    try {
      if (current.kind === 'folder') {
        await api.put(`/api/note-folders/${current.id}`, { name: value });
        await refresh({ silent: true });
        toast.success('目录已重命名');
      } else {
        await onRenameNote?.(current.id, value);
      }
    } catch (err) {
      toast.error(err?.message || '重命名失败');
    }
  };

  /* ------------------------------ drag & drop ---------------------------- */
  const startDrag = (e, kind, id) => {
    try {
      e.dataTransfer.setData(kind === 'folder' ? 'application/x-orbit-folder' : 'application/x-orbit-note', id);
      e.dataTransfer.setData('text/plain', id);
      e.dataTransfer.effectAllowed = 'move';
    } catch {
      /* ignore */
    }
    setDrag({ kind, id });
  };
  const endDrag = () => {
    setDrag(null);
    setDropKey(null);
  };
  const dragTypes = (e) => Array.from(e.dataTransfer?.types || []);
  const acceptDrag = (e, key) => {
    const types = dragTypes(e);
    if (types.includes('application/x-orbit-note') || types.includes('application/x-orbit-folder')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dropKey !== key) setDropKey(key);
      return true;
    }
    return false;
  };
  const canMoveFolder = (folderId, targetParentId) => {
    if (!targetParentId) return true;
    if (folderId === targetParentId) return false;
    let cur = targetParentId;
    const seen = new Set();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      if (cur === folderId) return false;
      cur = folderById.get(cur)?.parentId || null;
    }
    return true;
  };
  const moveFolder = async (folderId, parentId) => {
    if (!canMoveFolder(folderId, parentId)) {
      toast.error('不能把目录移动到自身或子目录');
      return;
    }
    try {
      await api.put(`/api/note-folders/${folderId}`, { parentId: parentId || null });
      await refresh({ silent: true });
      if (parentId) onExpandFolders?.([parentId]);
      toast.success(parentId ? '已移动目录' : '已设为顶级目录');
    } catch (err) {
      toast.error(err?.message || '移动目录失败');
    }
  };
  const handleDrop = async (e, key) => {
    e.preventDefault();
    setDropKey(null);
    const noteId = e.dataTransfer?.getData('application/x-orbit-note') || '';
    const folderId = e.dataTransfer?.getData('application/x-orbit-folder') || '';
    setDrag(null);
    if (key === 'trash') {
      if (noteId) onTrashNote?.(noteId);
      return;
    }
    if (key === 'draft') {
      if (noteId) onMoveNote?.(noteId, null);
      return;
    }
    if (key === 'root') {
      if (folderId) await moveFolder(folderId, null);
      return;
    }
    const targetFolderId = key;
    if (noteId) {
      onMoveNote?.(noteId, targetFolderId);
      onExpandFolders?.([targetFolderId]);
      return;
    }
    if (folderId) {
      if (!canMoveFolder(folderId, targetFolderId)) {
        toast.error('不能把目录移动到自身或子目录');
        return;
      }
      await moveFolder(folderId, targetFolderId);
      onExpandFolders?.([targetFolderId]);
    }
  };

  /* ------------------------------ context menu --------------------------- */
  const openMenu = (e, data) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(e.clientX, Math.max(8, (typeof window !== 'undefined' ? window.innerWidth : 1280) - 224));
    const y = Math.min(e.clientY, Math.max(8, (typeof window !== 'undefined' ? window.innerHeight : 800) - 340));
    setMenu({ x, y, ...data });
  };

  const closeMenu = () => setMenu(null);

  const requestDeleteFolder = (folder) => {
    closeMenu();
    if ((folders || []).some((f) => f.parentId === folder.id)) {
      toast.error('该目录下还有子目录，请先移动或删除子目录');
      return;
    }
    onRequestDeleteFolder?.(folder);
  };

  const startRename = (kind, item) => {
    closeMenu();
    setRenaming({
      kind,
      id: item.id,
      original: kind === 'folder' ? item.name : item.title,
      value: kind === 'folder' ? item.name : item.title,
    });
  };

  /* -------------------------------- rows --------------------------------- */
  const folderRow = (folder, depth) => {
    const hasChildFolders = (childrenOf.get(folder.id) || []).length > 0;
    const hasChildNotes = (activeFolderNotes.get(folder.id) || []).length > 0;
    const expandable = hasChildFolders || hasChildNotes;
    const expanded = expandedIds?.has(folder.id);
    const selected = isMocActiveOfFolder(folder) && activeTab !== 'home';
    const dropActive = dropKey === folder.id;
    const count = countNotes(folder.id);
    return (
      <div
        key={folder.id}
        className={cn(
          'group relative flex h-7 items-center gap-0.5 rounded-md pr-1 transition-colors',
          selected ? 'bg-brand/12 font-medium text-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
          dropActive && 'bg-brand/15 ring-1 ring-brand/70',
          drag?.kind === 'folder' && drag.id === folder.id && 'opacity-40',
        )}
        style={{ paddingLeft: depth * 14 + 6 }}
        draggable
        onDragStart={(e) => startDrag(e, 'folder', folder.id)}
        onDragEnd={endDrag}
        onDragOver={(e) => {
          const types = dragTypes(e);
          if (types.includes('application/x-orbit-note') || types.includes('application/x-orbit-folder')) acceptDrag(e, folder.id);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDropKey((k) => (k === folder.id ? null : k));
        }}
        onDrop={(e) => handleDrop(e, folder.id)}
        onContextMenu={(e) => openMenu(e, { kind: 'folder', target: folder })}
      >
        {selected ? <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-full bg-brand" /> : null}
        <button
          type="button"
          aria-label={expanded ? `折叠 ${folder.name}` : `展开 ${folder.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFolder?.(folder.id);
          }}
          className={cn(
            'flex h-7 w-4 shrink-0 items-center justify-center rounded text-muted-foreground/60 transition-colors hover:text-foreground',
            !expandable && 'pointer-events-none opacity-0',
          )}
        >
          {expanded ? <ChevronDown size={11} strokeWidth={1.75} /> : <ChevronRight size={11} strokeWidth={1.75} />}
        </button>
        <span className="relative flex h-7 w-3.5 shrink-0 items-center justify-center">
          {expanded ? (
            <FolderOpen size={14} strokeWidth={1.75} style={{ color: folder.color || undefined }} className={!folder.color ? 'text-muted-foreground' : ''} />
          ) : (
            <Folder size={14} strokeWidth={1.75} style={{ color: folder.color || undefined }} className={!folder.color ? 'text-muted-foreground' : ''} />
          )}
          {folder.indexNoteId ? (
            <span
              className="absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full ring-2 ring-surface"
              style={{ background: folder.color || 'var(--brand)' }}
              title="已绑定目录主页（MOC）"
            />
          ) : null}
        </span>
        {renaming?.kind === 'folder' && renaming.id === folder.id ? (
          <input
            ref={renameInputRef}
            value={renaming.value}
            onChange={(e) => setRenaming((r) => (r ? { ...r, value: e.target.value } : r))}
            onClick={(e) => e.stopPropagation()}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitRename();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setRenaming(null);
              }
            }}
            className="h-6 min-w-0 flex-1 rounded border border-brand/50 bg-background px-1 text-[12px] text-foreground outline-none"
            aria-label="目录名称"
          />
        ) : (
          <button
            type="button"
            title={folder.indexNoteId ? '单击预览目录主页 · 双击展开/折叠 · 右键更多' : '双击或单击展开/折叠 · 右键更多'}
            className="flex min-w-0 flex-1 items-center gap-1 self-stretch text-left select-none"
            onClick={() => {
              if (folder.indexNoteId) onOpenMoc?.(folder);
              else onToggleFolder?.(folder.id);
            }}
            onDoubleClick={(e) => {
              e.preventDefault();
              onToggleFolder?.(folder.id);
            }}
            onMouseEnter={() => {
              if (folder.indexNoteId) onPrefetchNote?.(folder.indexNoteId);
            }}
          >
            <span className="min-w-0 flex-1 truncate text-[12px]">{folder.name}</span>
          </button>
        )}
        {renaming?.kind === 'folder' && renaming.id === folder.id ? null : (
          <>
            <span className="shrink-0 px-1 font-mono text-[9.5px] tabular-nums text-muted-foreground/50 group-hover:hidden">
              {count || ''}
            </span>
            <span className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
              <button
                type="button"
                title={folder.indexNoteId ? '打开目录主页（MOC）' : '创建目录主页（MOC）'}
                aria-label={`${folder.indexNoteId ? '打开' : '创建'}目录主页 ${folder.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenMoc?.(folder);
                }}
                className="flex h-6 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-card hover:text-brand"
              >
                <NotebookText size={12} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                title="在此目录新建笔记"
                aria-label={`在 ${folder.name} 中新建笔记`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCreateNote?.(folder.id);
                }}
                className="flex h-6 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-card hover:text-brand"
              >
                <Plus size={12} strokeWidth={1.75} />
              </button>
            </span>
          </>
        )}

      </div>
    );
  };

  const assetSubtree = (note, depth) => {
    if (!assetOpen.has(note.id)) return null;
    const info = assetCache.get(note.id);
    const assets = info?.assets || [];
    const content = info?.content || '';
    return (
      <div className="relative">
        <span className="pointer-events-none absolute top-0.5 bottom-1 w-px bg-border/55" style={{ left: depth * 14 + 13 }} />
        {info?.loading ? (
          <div className="flex h-6 items-center gap-1.5 text-[10.5px] text-muted-foreground/70" style={{ paddingLeft: (depth + 1) * 14 + 6 }}>
            <Loader2 size={11} className="animate-spin-slow" /> 读取附件…
          </div>
        ) : assets.length === 0 ? (
          <div className="flex h-6 items-center text-[10.5px] text-muted-foreground/60" style={{ paddingLeft: (depth + 1) * 14 + 6 }}>
            暂无附件
          </div>
        ) : (
          assets.map((asset) => {
            const referenced = content.includes(asset.filename);
            const isImage = fileIsImage(asset.filename);
            const isPdf = fileIsPdf(asset.filename);
            return (
              <div
                key={asset.filename}
                className="group flex h-6 items-center gap-1.5 rounded pr-1 text-muted-foreground transition-colors hover:bg-accent/60"
                style={{ paddingLeft: (depth + 1) * 14 + 6 }}
              >
                {isImage ? (
                  <FileImage size={12} strokeWidth={1.75} className="shrink-0 text-sky-400" />
                ) : isPdf ? (
                  <FileText size={12} strokeWidth={1.75} className="shrink-0 text-rose-400" />
                ) : (
                  <FileDown size={12} strokeWidth={1.75} className="shrink-0" />
                )}
                <button
                  type="button"
                  onClick={() => setLightbox({ note, asset })}
                  className="min-w-0 flex-1 truncate text-left font-mono text-[10.5px] text-foreground/75 transition-colors hover:text-foreground"
                  title={`预览 ${asset.filename}`}
                >
                  {asset.filename}
                </button>
                <span
                  className={cn('h-1.5 w-1.5 shrink-0 rounded-full', referenced ? 'bg-emerald-500' : 'bg-amber-500')}
                  title={referenced ? '正文已引用' : '未被正文引用（孤儿）'}
                />
                <span className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                  <button
                    type="button"
                    title="插入正文光标处"
                    aria-label={`插入 ${asset.filename}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onInsertAsset?.(note, asset);
                    }}
                    className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-card hover:text-brand"
                  >
                    <Plus size={11} strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    title="删除附件"
                    aria-label={`删除 ${asset.filename}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteAsset(note, asset);
                    }}
                    className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-card hover:text-destructive"
                  >
                    <Trash size={11} strokeWidth={1.75} />
                  </button>
                </span>
              </div>
            );
          })
        )}
      </div>
    );
  };

  const noteRow = (note, depth, opts = {}) => {
    const selected = activeNoteId === note.id && !opts.trash;
    const hasAssets = (note.assetCount || 0) > 0 || assetOpen.has(note.id);
    const isTrashRow = opts.trash;
    return (
      <div key={note.id}>
        <div
          role="button"
          tabIndex={0}
          draggable={!isTrashRow}
          onDragStart={(e) => {
            if (!isTrashRow) startDrag(e, 'note', note.id);
          }}
          onDragEnd={endDrag}
          onClick={() => {
            if (!isTrashRow) onOpenNote?.(note.id);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !isTrashRow) onOpenNote?.(note.id);
          }}
          onMouseEnter={() => {
            if (!isTrashRow) onPrefetchNote?.(note.id);
          }}
          onContextMenu={(e) => openMenu(e, { kind: isTrashRow ? 'trashNote' : 'note', target: note, depth })}
          data-note-row={isTrashRow ? undefined : note.id}
          data-active-note={selected ? 'true' : undefined}
          className={cn(
            'group relative flex h-7 items-center gap-0.5 rounded-md pr-1 transition-colors',
            selected
              ? 'bg-brand/12 font-medium text-foreground'
              : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
            opts.className,
            drag?.kind === 'note' && drag.id === note.id && 'opacity-40',
          )}
          style={{ paddingLeft: opts.paddingLeft ?? depth * 14 + 6 }}
        >
          {selected ? <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-full bg-brand" /> : null}
          {hasAssets && !isTrashRow ? (
            <button
              type="button"
              aria-label={assetOpen.has(note.id) ? '折叠附件' : '展开附件'}
              title={assetOpen.has(note.id) ? '折叠附件' : '展开附件'}
              onClick={(e) => {
                e.stopPropagation();
                toggleAssets(note);
              }}
              className="flex h-7 w-4 shrink-0 items-center justify-center rounded text-muted-foreground/60 transition-colors hover:text-foreground"
            >
              {assetOpen.has(note.id) ? <ChevronDown size={10} strokeWidth={1.75} /> : <ChevronRight size={10} strokeWidth={1.75} />}
            </button>
          ) : (
            <span className="flex h-7 w-4 shrink-0 items-center justify-center">
              {isTrashRow ? <ChevronRight size={10} className="opacity-0" /> : null}
            </span>
          )}
          <FileText
            size={14}
            strokeWidth={1.75}
            className={cn('shrink-0', selected ? 'text-violet-400' : 'text-muted-foreground/70')}
          />
          {renaming?.kind === 'note' && renaming.id === note.id ? (
            <input
              ref={renameInputRef}
              value={renaming.value}
              onChange={(e) => setRenaming((r) => (r ? { ...r, value: e.target.value } : r))}
              onClick={(e) => e.stopPropagation()}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitRename();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setRenaming(null);
                }
              }}
              className="h-6 min-w-0 flex-1 rounded border border-brand/50 bg-background px-1 text-[12px] text-foreground outline-none"
              aria-label="笔记标题"
            />
          ) : (
            <span className="min-w-0 flex-1 truncate text-[12px] select-none">{note.title}</span>
          )}
          <span className="flex shrink-0 items-center gap-1 pl-1 text-muted-foreground/60">
            {note.seriesOrder && note.series ? (
              <span className="font-mono text-[9.5px] tabular-nums" title={`系列第 ${note.seriesOrder} 章`}>
                #{note.seriesOrder}
              </span>
            ) : null}
            {opts.showTime ? (
              <span className="font-mono text-[9px] tabular-nums opacity-70">{relativeTime(note.updatedAt)}</span>
            ) : null}
            {note.pinned ? <Pin size={10} strokeWidth={1.75} className="text-amber-400" /> : null}
            {note.isPublic ? <Globe2 size={10} strokeWidth={1.75} className="text-emerald-400" /> : null}
            {hasAssets && !isTrashRow ? (
              <span className="inline-flex items-center gap-0.5 font-mono text-[9px] tabular-nums" title={`${note.assetCount || 0} 个附件`}>
                <Paperclip size={9} strokeWidth={1.75} />
                {note.assetCount || 0}
              </span>
            ) : null}
            {isTrashRow ? (
              <span className="hidden items-center gap-0.5 group-hover:flex">
                <button
                  type="button"
                  title="还原到原分类"
                  aria-label={`还原 ${note.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRestoreNote?.(note.id);
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-card hover:text-emerald-500"
                >
                  <RotateCcw size={11} strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  title="彻底删除"
                  aria-label={`彻底删除 ${note.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestPermanentDelete?.(note);
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-card hover:text-destructive"
                >
                  <Trash2 size={11} strokeWidth={1.75} />
                </button>
              </span>
            ) : null}
          </span>
        </div>
        {assetSubtree(note, depth)}
      </div>
    );
  };

  const renderFolderChildren = (folder, depth) => {
    const expanded = expandedIds?.has(folder.id);
    if (!expanded) return null;
    const childFolders = childrenOf.get(folder.id) || [];
    const childNotes = activeFolderNotes.get(folder.id) || [];
    if (!childFolders.length && !childNotes.length) return null;
    return (
      <div className="relative">
        <span
          className="pointer-events-none absolute top-0.5 bottom-1 w-px bg-border/55"
          style={{ left: depth * 14 + 13 }}
        />
        {childFolders.map((child) => (
          <div key={child.id}>{folderRow(child, depth + 1)}{renderFolderChildren(child, depth + 1)}</div>
        ))}
        {childNotes.map((note) => noteRow(note, depth + 1))}
      </div>
    );
  };

  const flatList = (list, emptyTitle, emptyDescription) => {
    if (!list.length) {
      return (
        <div className="mx-1 rounded-lg border border-dashed border-border/70 px-3 py-6 text-center">
          <p className="text-[11.5px] font-medium text-foreground/80">{emptyTitle}</p>
          <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">{emptyDescription}</p>
        </div>
      );
    }
    return <div className="space-y-0.5">{list.map((note) => noteRow(note, 0, { paddingLeft: 6, showTime: true }))}</div>;
  };

  const locateActive = () => {
    if (!activeNoteId) return;
    setMode('tree');
    const chain = ancestorIdsOfNote(activeNoteId);
    if (chain.length) onExpandFolders?.(chain);
    setTimeout(() => {
      const container = scrollRef.current;
      const el = container?.querySelector(`[data-note-row="${activeNoteId}"]`) || container?.querySelector('[data-active-note="true"]');
      el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    }, 120);
  };

  /* ----------------------------- context menu ---------------------------- */
  const renderMenu = () => {
    if (!menu) return null;
    const target = menu.target;
    let content = null;
    if (menu.kind === 'folder') {
      const folder = target;
      content = (
        <>
          <div className="flex items-center gap-1.5 px-2 pb-1.5 pt-1 text-[11px] font-semibold text-foreground">
            <Folder size={12} style={{ color: folder.color || undefined }} className={!folder.color ? 'text-violet-400' : ''} />
            <span className="min-w-0 flex-1 truncate">{folder.name}</span>
          </div>
          <MenuDivider />
          <MenuItem icon={Plus} label="在此目录新建笔记" onClick={() => { closeMenu(); onCreateNote?.(folder.id); }} />
          <MenuItem icon={FolderPlus} label="新建子目录" onClick={() => { closeMenu(); onCreateFolder?.(folder.id); }} />
          <MenuItem icon={Pencil} label="重命名分类" onClick={() => startRename('folder', folder)} />
          <MenuItem icon={NotebookText} label="颜色与层级属性…" onClick={() => { closeMenu(); onEditFolder?.(folder); }} />
          {folder.parentId ? (
            <MenuItem icon={ChevronsUpDown} label="提升为顶级目录" onClick={() => { closeMenu(); moveFolder(folder.id, null); }} />
          ) : null}
          <MenuItem icon={NotebookText} label={folder.indexNoteId ? '打开目录主页（MOC）' : '创建目录主页（MOC）'} onClick={() => { closeMenu(); onOpenMoc?.(folder); }} />
          <MenuDivider />
          <MenuItem icon={Trash2} label="删除目录" danger onClick={() => requestDeleteFolder(folder)} />
        </>
      );
    } else if (menu.kind === 'note') {
      const note = target;
      content = (
        <>
          <div className="flex items-center gap-1.5 px-2 pb-1.5 pt-1 text-[11px] font-semibold text-foreground">
            <FileText size={12} className="shrink-0 text-violet-400" />
            <span className="min-w-0 flex-1 truncate">{note.title}</span>
          </div>
          <MenuDivider />
          <MenuItem icon={Pencil} label="重命名笔记" onClick={() => startRename('note', note)} />
          <MenuItem icon={Pin} label={note.pinned ? '取消置顶' : '置顶'} iconClass="text-amber-400" onClick={() => { closeMenu(); onTogglePin?.(note); }} />
          <MenuItem icon={FileDown} label="导出 Markdown (.md)" onClick={() => { closeMenu(); onExportNote?.(note); }} />
          <MenuItem icon={FileDown} label="导出 ZIP（含附件）" onClick={() => { closeMenu(); onExportZip?.(note); }} />
          <MenuDivider />
          <MenuItem icon={Inbox} label="移入草稿箱" onClick={() => { closeMenu(); onMoveNote?.(note.id, null); }} />
          <MenuItem icon={Trash2} label="移入回收站" danger onClick={() => { closeMenu(); onTrashNote?.(note.id); }} />
        </>
      );
    } else if (menu.kind === 'trashNote') {
      const note = target;
      content = (
        <>
          <div className="flex items-center gap-1.5 px-2 pb-1.5 pt-1 text-[11px] font-semibold text-foreground">
            <Trash2 size={12} className="shrink-0 text-rose-400" />
            <span className="min-w-0 flex-1 truncate">{note.title}</span>
          </div>
          <MenuDivider />
          <MenuItem icon={RotateCcw} label="还原到原分类" iconClass="text-emerald-400" onClick={() => { closeMenu(); onRestoreNote?.(note.id); }} />
          <MenuItem icon={FileDown} label="导出 Markdown (.md)" onClick={() => { closeMenu(); onExportNote?.(note); }} />
          <MenuItem icon={FileDown} label="导出 ZIP（含附件）" onClick={() => { closeMenu(); onExportZip?.(note); }} />
          <MenuDivider />
          <MenuItem icon={Trash2} label="彻底物理删除" danger onClick={() => { closeMenu(); onRequestPermanentDelete?.(note); }} />
        </>
      );
    } else if (menu.kind === 'draftDock') {
      content = (
        <>
          <MenuItem icon={Plus} label="新建草稿笔记" onClick={() => { closeMenu(); onCreateNote?.(null); }} />
        </>
      );
    } else if (menu.kind === 'trashDock') {
      content = (
        <>
          <MenuItem icon={Trash2} label={`清空回收站（${trashNotes.length}）`} danger onClick={() => { closeMenu(); onRequestEmptyTrash?.(); }} />
        </>
      );
    } else if (menu.kind === 'blank') {
      content = (
        <>
          <MenuItem icon={Plus} label="新建草稿笔记" onClick={() => { closeMenu(); onCreateNote?.(null); }} />
          <MenuItem icon={FolderPlus} label="新建顶级目录" onClick={() => { closeMenu(); onCreateFolder?.(null); }} />
        </>
      );
    }
    return (
      <div
        ref={menuRef}
        role="menu"
        className="animate-pop fixed z-50 w-52 rounded-xl border border-border bg-popover/95 p-1.5 shadow-2xl backdrop-blur-md"
        style={{ left: menu.x, top: menu.y }}
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      >
        {content}
      </div>
    );
  };

  const searchActive = hasQuery;
  const visibleSearch = searchResults || [];
  const rootFolders = childrenOf.get('ROOT') || [];
  const rootNotes = activeFolderNotes.get('ROOT') || [];
  const dragFolder = drag?.kind === 'folder';
  const hasAnyContent = rootFolders.length > 0;
  const draftCount = draftNotes.length;
  const trashCount = trashNotes.length;

  return (
    <aside className="orbit-notes-rail flex h-full min-h-0 w-full flex-col select-none border-r border-border bg-surface">
      {/* Header */}
      <div className="shrink-0 px-2 pt-2">
        <div className="flex h-7 items-center gap-1.5 px-1">
          <Folder size={14} strokeWidth={1.75} className="shrink-0 text-violet-400" />
          <span className="shrink-0 text-[12px] font-semibold tracking-tight text-foreground">笔记目录</span>
          <span className="kbd-cap !min-w-[26px] font-mono text-[9.5px] tabular-nums text-muted-foreground/75">{totalNotes}</span>
          <span className="min-w-0 flex-1" />
          <button
            type="button"
            onClick={() => onCreateNote?.(null)}
            title="新建笔记"
            aria-label="新建笔记"
            className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-card/60 px-1.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:border-brand/40 hover:bg-accent hover:text-foreground"
          >
            <Plus size={12} strokeWidth={1.75} /> 新建
          </button>
          <button
            type="button"
            onClick={onCollapseRail}
            title="折叠目录栏"
            aria-label="折叠目录栏"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <PanelLeftClose size={14} strokeWidth={1.75} />
          </button>
        </div>

        <div className="mt-1 flex h-7 items-center gap-0.5 px-1">
          <button
            type="button"
            onClick={locateActive}
            title="定位当前笔记"
            aria-label="定位当前笔记"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground/75 transition-colors hover:bg-accent hover:text-foreground"
          >
            <Crosshair size={13} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onExpandAll}
            title="展开全部目录"
            aria-label="展开全部目录"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground/75 transition-colors hover:bg-accent hover:text-foreground"
          >
            <ChevronsUpDown size={13} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onCollapseAll}
            title="折叠全部目录"
            aria-label="折叠全部目录"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground/75 transition-colors hover:bg-accent hover:text-foreground"
          >
            <ChevronsDownUp size={13} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => onCreateFolder?.(null)}
            title="新建目录"
            aria-label="新建目录"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground/75 transition-colors hover:bg-accent hover:text-foreground"
          >
            <FolderPlus size={13} strokeWidth={1.75} />
          </button>
          <span className="ml-auto font-mono text-[9.5px] tabular-nums text-muted-foreground/50">{totalFolders} 目录</span>
        </div>

        <div className="relative mt-1">
          <Search
            size={12}
            strokeWidth={1.75}
            className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索笔记（标题 / 正文 / 标签）…"
            aria-label="搜索笔记"
            className="h-7 w-full rounded-md border border-border bg-card pl-6 pr-6 text-[11.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/55 focus:border-brand/60"
          />
          {query ? (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => setQuery('')}
              className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X size={11} strokeWidth={1.75} />
            </button>
          ) : null}
        </div>

        <Tabs.Root value={mode} onValueChange={setMode} className="mt-1.5">
          <Tabs.List
            aria-label="笔记目录视图"
            className="grid h-7 grid-cols-3 gap-0.5 rounded-md border border-border bg-card/60 p-0.5"
          >
            {[
              { value: 'tree', label: '目录树' },
              { value: 'pinned', label: '置顶' },
              { value: 'recent', label: '最近' },
            ].map((tab) => (
              <Tabs.Trigger
                key={tab.value}
                value={tab.value}
                className={cn(
                  'inline-flex items-center justify-center gap-1 rounded-[5px] text-[10.5px] font-medium transition-colors',
                  'data-[state=active]:bg-accent data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
                {tab.value === 'pinned' ? (
                  <span className="font-mono text-[9px] tabular-nums opacity-60">{pinnedNotes.length}</span>
                ) : null}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </Tabs.Root>
      </div>

      {/* Scrollable tree / lists */}
      <div
        ref={scrollRef}
        className="orbit-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2 pt-1"
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDropKey(null);
        }}
      >
        {dragFolder ? (
          <div
            className={cn(
              'mb-1.5 flex h-8 items-center justify-center rounded-md border border-dashed text-[10.5px] transition-colors',
              dropKey === 'root'
                ? 'border-brand bg-brand/10 text-brand'
                : 'border-border/80 text-muted-foreground/70',
            )}
            onDragOver={(e) => acceptDrag(e, 'root')}
            onDrop={(e) => handleDrop(e, 'root')}
          >
            拖到此处设为顶级目录
          </div>
        ) : null}

        {!searchActive ? (
          <button
            type="button"
            onClick={() => {
              setMode('tree');
              onOpenHome?.();
            }}
            className={cn(
              'relative mb-1 flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[12px] transition-colors',
              homeActive
                ? 'bg-brand/12 font-medium text-foreground'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
            )}
            data-home-button
          >
            {homeActive ? (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-full bg-brand" />
            ) : null}
            <Home size={14} strokeWidth={1.75} className={homeActive ? 'text-violet-400' : ''} />
            <span className="min-w-0 flex-1 truncate">知识库首页</span>
          </button>
        ) : null}

        {searchActive ? (
          <div>
            <div className="mb-1 flex h-7 items-center justify-between px-1 text-[10.5px] text-muted-foreground">
              <span>搜索结果</span>
              {searching || searchResults === null ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 size={11} className="animate-spin-slow" /> 检索中…
                </span>
              ) : (
                <span className="font-mono text-[9.5px] tabular-nums">{visibleSearch.length} 条</span>
              )}
            </div>
            {visibleSearch.length === 0 ? (
              <div className="mx-1 rounded-lg border border-dashed border-border/70 px-3 py-5 text-center">
                <p className="text-[11.5px] font-medium text-foreground/80">没有找到匹配的笔记</p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
                  支持空格多词 AND、引号短语、<code className="rounded bg-muted px-1">tag:架构</code>、
                  <code className="rounded bg-muted px-1">-草稿</code> 排除词。
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                {visibleSearch.map((note) => noteRow(note, 0, { paddingLeft: 6, showTime: true }))}
              </div>
            )}
          </div>
        ) : mode === 'pinned' ? (
          flatList(pinnedNotes, '还没有置顶笔记', '在笔记顶栏点亮图钉，把需要反复查看的内容固定在这里。')
        ) : mode === 'recent' ? (
          flatList(recentNotes, '还没有笔记', '点击“新建”写下第一篇笔记。')
        ) : (
          <>
            {hasAnyContent ? (
              <div className="space-y-0" onContextMenu={undefined}>
                {rootFolders.map((folder) => (
                  <div key={folder.id}>
                    {folderRow(folder, 0)}
                    {renderFolderChildren(folder, 0)}
                  </div>
                ))}
              </div>
            ) : (
              <div className="mx-1 mt-1 rounded-lg border border-dashed border-border/70 px-3 py-6 text-center">
                <FolderPlus size={18} className="mx-auto mb-2 text-muted-foreground/60" />
                <p className="text-[11.5px] font-medium text-foreground/80">知识库还是空的</p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
                  新建顶级目录来组织笔记，或直接创建一篇草稿。
                </p>
                <div className="mt-2.5 flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onCreateFolder?.(null)}
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-card px-2 text-[10.5px] text-foreground hover:border-brand/40"
                  >
                    <FolderPlus size={11} strokeWidth={1.75} /> 新建目录
                  </button>
                  <button
                    type="button"
                    onClick={() => onCreateNote?.(null)}
                    className="inline-flex h-6 items-center gap-1 rounded-md bg-brand/12 px-2 text-[10.5px] font-medium text-brand hover:bg-brand/20"
                  >
                    <Plus size={11} strokeWidth={1.75} /> 新建草稿
                  </button>
                </div>
              </div>
            )}
            <div
              className="min-h-10 flex-1"
              onContextMenu={(e) => openMenu(e, { kind: 'blank', target: null })}
              onDragOver={(e) => {
                const types = dragTypes(e);
                if (types.includes('application/x-orbit-note')) acceptDrag(e, 'blank');
              }}
              onDrop={(e) => {
                if (dropKey === 'blank' && e.dataTransfer?.getData('application/x-orbit-note')) {
                  e.preventDefault();
                  setDropKey(null);
                  onMoveNote?.(e.dataTransfer.getData('application/x-orbit-note'), null);
                }
              }}
            />
          </>
        )}
      </div>

      {/* Sticky bottom dock: drafts + trash */}
      <div className="shrink-0 border-t border-border bg-surface/95">
        {[
          {
            key: 'drafts',
            label: '草稿箱',
            Icon: Inbox,
            iconClass: 'text-amber-400',
            count: draftCount,
            list: draftNotes,
            dropHighlight: 'bg-amber-500/15 ring-1 ring-amber-500/60',
            emptyTitle: '草稿箱是空的',
            emptyDesc: '未归入目录的笔记会存放在这里，也可把笔记拖到此处。',
          },
          {
            key: 'trash',
            label: '回收站',
            Icon: Trash2,
            iconClass: 'text-rose-400',
            count: trashCount,
            list: trashNotes,
            dropHighlight: 'bg-destructive/15 ring-1 ring-destructive/60',
            emptyTitle: '回收站是空的',
            emptyDesc: '删除的笔记会先进入回收站，可随时还原。',
          },
        ].map((dock) => {
          const open = dockOpen[dock.key];
          const isTarget = dropKey === dock.key;
          return (
            <div key={dock.key} className="border-b border-border/50 last:border-b-0">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setDockOpen((d) => ({ ...d, [dock.key]: !d[dock.key] }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setDockOpen((d) => ({ ...d, [dock.key]: !d[dock.key] }));
                  }
                }}
                title={dock.key === 'trash' ? '回收站 · 右键清空 · 可拖入笔记' : '草稿箱 · 右键新建草稿 · 可拖入笔记'}
                onDragOver={(e) => acceptDrag(e, dock.key)}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) setDropKey((k) => (k === dock.key ? null : k));
                }}
                onDrop={(e) => handleDrop(e, dock.key)}
                onContextMenu={(e) =>
                  openMenu(e, { kind: dock.key === 'trash' ? 'trashDock' : 'draftDock', target: null })
                }
                className={cn(
                  'flex h-7 cursor-pointer items-center gap-1.5 px-2.5 text-[11.5px] text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground',
                  isTarget && dock.dropHighlight,
                )}
              >
                <Chevron
                  open={open}
                />
                <dock.Icon size={13} strokeWidth={1.75} className={dock.iconClass} />
                <span className="font-medium">{dock.label}</span>
                <span className="kbd-cap !min-w-[18px] font-mono text-[9.5px] tabular-nums">{dock.count}</span>
                <span className="min-w-0 flex-1" />
                <span className="font-mono text-[9px] text-muted-foreground/45">
                  {dock.key === 'trash' ? '拖入删除' : '拖入归档'}
                </span>
              </div>
              {open ? (
                <div className="orbit-scroll max-h-40 overflow-y-auto border-t border-border/50 px-1 pb-1 pt-0.5">
                  {dock.list.length === 0 ? (
                    <div className="px-2 py-3 text-center">
                      <p className="text-[11px] font-medium text-foreground/75">{dock.emptyTitle}</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground/70">{dock.emptyDesc}</p>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {dock.list.map((note) => noteRow(note, 0, { paddingLeft: 6, trash: dock.key === 'trash', showTime: true }))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* lightbox */}
      {lightbox && typeof document !== 'undefined' ? (
        <Portal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={lightbox.asset.filename}
            className="animate-fade-in fixed inset-0 z-[80] flex flex-col bg-background/92 backdrop-blur-md"
            onClick={() => setLightbox(null)}
          >
            <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-4" onClick={(e) => e.stopPropagation()}>
              <FileImage size={14} className="text-sky-400" />
              <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-foreground">{lightbox.asset.filename}</span>
              <a
                href={lightbox.asset.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <ExternalLink size={12} /> 原文件
              </a>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X size={13} /> 关闭
              </button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center p-5" onClick={(e) => e.stopPropagation()}>
              {fileIsPdf(lightbox.asset.filename) ? (
                <iframe
                  title={lightbox.asset.filename}
                  src={lightbox.asset.url}
                  className="h-full max-h-[85vh] w-full max-w-5xl rounded-lg border border-border bg-card"
                />
              ) : fileIsImage(lightbox.asset.filename) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={lightbox.asset.url}
                  alt={lightbox.asset.filename}
                  className="max-h-[82vh] max-w-full rounded-xl border border-border object-contain shadow-2xl"
                />
              ) : (
                <div className="rounded-xl border border-border bg-card px-6 py-8 text-center text-xs text-muted-foreground">
                  该附件类型不支持在线预览，请点击“原文件”下载查看。
                </div>
              )}
            </div>
          </div>
        </Portal>
      ) : null}

      {renderMenu()}
    </aside>
  );
}

function Chevron({ open }) {
  return (
    <ChevronRight
      size={11}
      strokeWidth={1.75}
      className={cn('shrink-0 text-muted-foreground/60 transition-transform duration-150', open && 'rotate-90')}
    />
  );
}
