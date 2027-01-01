'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark as BookmarkIcon,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Folder,
  FolderPlus,
  FolderTree,
  Globe,
  Hash,
  HeartPulse,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Star,
  Trash2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import ResizeHandle from './resize-handle.jsx';
import { ViewHeader, ViewToolbar } from './view-chrome.jsx';
import {
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  EmptyState,
  IconButton,
  Input,
  Segmented,
  Select,
  Spinner,
} from '@/components/ui/index.js';
import { api, buildTree, relativeTime } from '@/lib/api.js';
import { cn } from '@/lib/utils.js';
import {
  BookmarkEditorDialog,
  BookmarkletDialog,
  ClipNoteDialog,
  DeadLinksDialog,
  DuplicatesDialog,
  GroupDialog,
  ImportBookmarksDialog,
  SELECT_STYLE,
  copyText,
  flattenOptions,
} from './bookmark-tools-dialogs.jsx';

const PAGE_SIZE = 48;

const SORT_OPTIONS = [
  { value: 'pinned', label: '置顶优先' },
  { value: 'title', label: '按标题' },
  { value: 'created', label: '最近添加' },
];

const VIEW_OPTIONS = [
  { value: 'cards', label: '卡片', icon: <LayoutGrid size={13} />, title: '卡片视图' },
  { value: 'list', label: '紧凑', icon: <List size={13} />, title: '紧凑列表' },
];

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return String(url || '');
  }
}

function filterKeyOf(q, groupId, sort, pinnedOnly = false) {
  return `${q}\u0001${groupId}\u0001${sort}\u0001${pinnedOnly ? '1' : '0'}`;
}

/* ------------------------------ small pieces ------------------------------ */

function BookmarkFavicon({ bookmark, size = 34 }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [bookmark?.favicon]);
  const letter = String(bookmark?.title || hostOf(bookmark?.url) || '?').trim().charAt(0).toUpperCase() || '?';
  const showImage = !!bookmark?.favicon && !failed;
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-border/70 bg-[var(--surface-elevated)] text-md font-semibold uppercase leading-none text-muted-foreground shadow-[inset_0_1px_0_var(--border)]"
      style={{ width: size, height: size }}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={bookmark.favicon}
          alt=""
          width={Math.round(size * 0.5)}
          height={Math.round(size * 0.5)}
          className="object-contain"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span>{letter}</span>
      )}
    </span>
  );
}

const actionButtonClass =
  'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-45';

function ActionButton({ icon: Icon, label, onClick, disabled, spinning, active, danger }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        actionButtonClass,
        danger && 'hover:bg-destructive/12 hover:text-destructive',
        active && 'bg-warning/12 text-warning hover:bg-warning/20 hover:text-warning',
      )}
    >
      {spinning ? <Spinner size={12} /> : <Icon size={13} />}
    </button>
  );
}

function GroupTree({
  tree,
  counts,
  selectedId,
  onSelect,
  collapsed,
  onToggleCollapse,
  onCreateChild,
  onEdit,
  onDelete,
  alwaysShowActions = false,
  depth = 0,
}) {
  return (tree || []).map((node) => {
    const hasChildren = (node.children?.length || 0) > 0;
    const isCollapsed = collapsed.has(node.id);
    const active = selectedId === node.id;
    return (
      <div key={node.id}>
        <div
          className={cn(
            'group relative flex items-center rounded-[7px] transition-colors',
            active
              ? 'bg-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-border/75'
              : 'hover:bg-accent/55',
          )}
          style={{ paddingLeft: 2 + depth * 12 }}
        >
          {active ? (
            <span className="absolute inset-y-1.5 left-0 w-[2px] rounded-full bg-brand" aria-hidden="true" />
          ) : null}
          <button
            type="button"
            onClick={() => (hasChildren ? onToggleCollapse(node.id) : onSelect(node.id))}
            aria-label={hasChildren ? `${isCollapsed ? '展开' : '折叠'}分组 ${node.name}` : `打开分组 ${node.name}`}
            aria-expanded={hasChildren ? !isCollapsed : undefined}
            className="flex h-7 w-5 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
          >
            {hasChildren ? (
              isCollapsed ? (
                <ChevronRight size={12} />
              ) : (
                <ChevronDown size={12} />
              )
            ) : (
              <span className="h-1 w-1 rounded-full bg-muted-foreground/40" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onSelect(node.id)}
            className={cn(
              'flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pr-1 text-left text-md transition-colors',
              active ? 'font-medium text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {node.icon ? (
              <span className="w-3.5 shrink-0 text-center text-xs leading-none" aria-hidden="true">
                {node.icon}
              </span>
            ) : (
              <Folder size={13} className={cn('shrink-0', active ? 'text-brand' : 'text-muted-foreground')} />
            )}
            <span className="truncate">{node.name}</span>
            <span className="ml-auto shrink-0 pl-1 text-xs tabular-nums text-muted-foreground">
              {counts.get(node.id) ?? 0}
            </span>
          </button>
          <div
            className={cn(
              'flex shrink-0 items-center gap-0.5 transition-opacity',
              alwaysShowActions
                ? 'relative pr-0.5 opacity-100'
                : 'absolute right-0.5 top-1/2 -translate-y-1/2 rounded-[9px] border border-border/70 bg-[var(--surface-elevated)] px-0.5 opacity-0 shadow-lg group-hover:opacity-100 group-focus-within:opacity-100',
            )}
          >
            <button
              type="button"
              onClick={() => onCreateChild(node.id)}
              title="新建子分组"
              aria-label={`在 ${node.name} 下新建子分组`}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <FolderPlus size={12} />
            </button>
            <button
              type="button"
              onClick={() => onEdit(node)}
              title="重命名 / 移动分组"
              aria-label={`重命名或移动分组 ${node.name}`}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Pencil size={12} />
            </button>
            <button
              type="button"
              onClick={() => onDelete(node)}
              title="删除分组"
              aria-label={`删除分组 ${node.name}`}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
        {hasChildren && !isCollapsed ? (
          <GroupTree
            tree={node.children}
            counts={counts}
            selectedId={selectedId}
            onSelect={onSelect}
            collapsed={collapsed}
            onToggleCollapse={onToggleCollapse}
            onCreateChild={onCreateChild}
            onEdit={onEdit}
            onDelete={onDelete}
            alwaysShowActions={alwaysShowActions}
            depth={depth + 1}
          />
        ) : null}
      </div>
    );
  });
}

function ToolButton({ icon: Icon, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-[9px] px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-brand/10 hover:text-brand"
    >
      <Icon size={12.5} />
      {children}
    </button>
  );
}

function BookmarkCard({ bookmark: b, groupLabel, busy, onCopy, onEdit, onPin, onClip, onDelete, onTag }) {
  const host = hostOf(b.url);
  const tags = Array.isArray(b.tags) ? b.tags : [];
  const summary = b.description || b.note || '';
  return (
    <article className="orbit-card group relative flex h-full min-w-0 flex-col p-3.5 transition-colors duration-150 hover:border-brand/35">
      {b.pinned ? (
        <span
          aria-hidden="true"
          className="absolute inset-x-4 top-0 h-[2px] rounded-full bg-gradient-to-r from-warning via-warning/50 to-transparent"
        />
      ) : null}
      <div className="flex items-start gap-2.5">
        <BookmarkFavicon bookmark={b} size={34} />
        <div className="min-w-0 flex-1">
          <a
            href={b.url}
            target="_blank"
            rel="noreferrer noopener"
            title={b.title || b.url}
            className="line-clamp-2 break-words text-base font-semibold leading-snug text-foreground transition-colors hover:text-brand"
          >
            {b.title || host || '未命名书签'}
          </a>
          <div className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <Globe size={10} className="shrink-0" />
            <span className="truncate">{host}</span>
            {groupLabel ? (
              <>
                <span className="shrink-0 opacity-45">·</span>
                <span className="truncate">{groupLabel}</span>
              </>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={onPin}
          disabled={!!busy}
          aria-pressed={!!b.pinned}
          aria-label={b.pinned ? `取消置顶 ${b.title || host}` : `置顶 ${b.title || host}`}
          title={b.pinned ? '取消置顶' : '置顶'}
          className={cn(
            'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors disabled:pointer-events-none disabled:opacity-45',
            b.pinned
              ? 'bg-warning/12 text-warning hover:bg-warning/20'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          {busy === 'pin' ? <Spinner size={12} /> : <Star size={14} fill={b.pinned ? 'currentColor' : 'none'} />}
        </button>
      </div>

      {summary ? (
        <p className="line-clamp-2 mt-2 break-words text-sm leading-relaxed text-muted-foreground">
          {summary}
        </p>
      ) : null}

      {tags.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {tags.slice(0, 4).map((tag) => {
            const palette = ['blue', 'emerald', 'violet', 'amber', 'rose', 'teal'];
            let h = 0;
            for (let i = 0; i < tag.length; i += 1) h = (h * 31 + tag.charCodeAt(i)) >>> 0;
            const tone = palette[h % palette.length];
            return (
              <button
                key={tag}
                type="button"
                onClick={() => onTag(tag)}
                title={`搜索标签：${tag}`}
                style={{ '--tag-tone': `var(--tone-${tone})` }}
                className="orbit-tag-pastel inline-flex max-w-full items-center gap-0.5 rounded-[5px] px-1.5 py-[2px] text-xs font-medium transition-colors"
              >
                <Hash size={9} className="shrink-0 opacity-75" />
                <span className="truncate">{tag}</span>
              </button>
            );
          })}
          {tags.length > 4 ? (
            <span className="orbit-chip" title={tags.slice(4).join('、')}>
              +{tags.length - 4}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="mt-auto pt-3">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border/60 pt-2">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Clock size={10} className="shrink-0" />
            <span className="truncate">{relativeTime(b.updatedAt)}</span>
            {b.linkedNoteIds?.length ? (
              <span
                className="inline-flex shrink-0 items-center gap-0.5 text-brand/80"
                title={`关联 ${b.linkedNoteIds.length} 篇笔记`}
              >
                <FileText size={10} />
                {b.linkedNoteIds.length}
              </span>
            ) : null}
          </span>
          <div className="flex shrink-0 items-center gap-0.5">
            <a
              href={b.url}
              target="_blank"
              rel="noreferrer noopener"
              aria-label={`在新标签页打开 ${b.title || b.url}`}
              title="打开链接"
              className={actionButtonClass}
            >
              <ExternalLink size={13} />
            </a>
            <ActionButton icon={Copy} label={`复制链接 ${b.title || host}`} onClick={onCopy} disabled={!!busy} />
            <ActionButton icon={Pencil} label={`编辑 ${b.title || host}`} onClick={onEdit} disabled={!!busy} />
            <ActionButton
              icon={Scissors}
              label={`剪藏为笔记 ${b.title || host}`}
              onClick={onClip}
              disabled={!!busy}
              spinning={busy === 'clip'}
            />
            <ActionButton
              icon={Trash2}
              label={`删除 ${b.title || host}`}
              onClick={onDelete}
              disabled={!!busy}
              danger
            />
          </div>
        </div>
      </div>
    </article>
  );
}

function BookmarkRow({ bookmark: b, groupLabel, busy, onCopy, onEdit, onPin, onClip, onDelete, onTag }) {
  const host = hostOf(b.url);
  const tags = Array.isArray(b.tags) ? b.tags : [];
  return (
    <div className="group flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 transition-colors hover:bg-muted/40">
      <BookmarkFavicon bookmark={b} size={30} />
      <div className="min-w-0 flex-1 basis-[150px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <a
            href={b.url}
            target="_blank"
            rel="noreferrer noopener"
            title={b.title || b.url}
            className="min-w-0 truncate text-md font-medium text-foreground transition-colors hover:text-brand"
          >
            {b.title || host || '未命名书签'}
          </a>
          {b.pinned ? (
            <Star size={11} className="shrink-0 text-warning" fill="currentColor" aria-label="已置顶" />
          ) : null}
        </div>
        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
          <span className="truncate">{host}</span>
          {groupLabel ? <span className="shrink-0 text-muted-foreground">· {groupLabel}</span> : null}
          {tags.slice(0, 2).map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onTag(tag)}
              title={`搜索标签：${tag}`}
              className="hidden shrink-0 rounded-full border border-border/70 px-1.5 py-px text-xs transition-colors hover:border-brand/35 hover:text-brand sm:inline-flex"
            >
              #{tag}
            </button>
          ))}
          {tags.length > 2 ? (
            <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">+{tags.length - 2}</span>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-0.5">
        <ActionButton
          icon={Star}
          label={b.pinned ? `取消置顶 ${b.title || host}` : `置顶 ${b.title || host}`}
          onClick={onPin}
          disabled={!!busy}
          spinning={busy === 'pin'}
          active={!!b.pinned}
        />
        <ActionButton icon={Copy} label={`复制链接 ${b.title || host}`} onClick={onCopy} disabled={!!busy} />
        <ActionButton icon={Pencil} label={`编辑 ${b.title || host}`} onClick={onEdit} disabled={!!busy} />
        <ActionButton
          icon={Scissors}
          label={`剪藏为笔记 ${b.title || host}`}
          onClick={onClip}
          disabled={!!busy}
          spinning={busy === 'clip'}
        />
        <ActionButton icon={Trash2} label={`删除 ${b.title || host}`} onClick={onDelete} disabled={!!busy} danger />
      </div>
    </div>
  );
}

function SkeletonResults({ view }) {
  if (view === 'list') {
    return (
      <div role="status" aria-label="正在加载书签" className="orbit-panel divide-y divide-border/60 overflow-hidden">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-3">
            <div className="orbit-skeleton h-8 w-8 rounded-[10px]" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="orbit-skeleton h-3 w-1/2" />
              <div className="orbit-skeleton h-2.5 w-1/3" />
            </div>
            <div className="orbit-skeleton h-6 w-24 rounded-lg" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div role="status" aria-label="正在加载书签" className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-2">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="orbit-card flex flex-col gap-3 p-3.5">
          <div className="flex items-start gap-2.5">
            <div className="orbit-skeleton h-[34px] w-[34px] rounded-[10px]" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="orbit-skeleton h-3 w-4/5" />
              <div className="orbit-skeleton h-2.5 w-2/5" />
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="orbit-skeleton h-2.5 w-full" />
            <div className="orbit-skeleton h-2.5 w-11/12" />
            <div className="orbit-skeleton h-2.5 w-2/3" />
          </div>
          <div className="mt-auto flex gap-1.5 pt-2">
            <div className="orbit-skeleton h-5 w-12 rounded-full" />
            <div className="orbit-skeleton h-5 w-14 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/* --------------------------------- view ---------------------------------- */

export default function BookmarksView() {
  const { bookmarks: allBookmarks, groups, folders, notes, nav, refresh, toast, openNote, storeVersion } =
    useWorkbench();

  const [query, setQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [groupId, setGroupId] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [sort, setSort] = useState('pinned');
  const [viewMode, setViewMode] = useState('cards');
  const [railWidth, setRailWidth] = useState(220);

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [appliedKey, setAppliedKey] = useState('');
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);

  const [busyMap, setBusyMap] = useState({});
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [railDrawer, setRailDrawer] = useState(false);

  const [editor, setEditor] = useState({ open: false, bookmark: null });
  const [groupDialog, setGroupDialog] = useState({ open: false, mode: 'create', group: null, parentId: '' });
  const [deleteGroup, setDeleteGroup] = useState(null);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [tool, setTool] = useState('');

  const seqRef = useRef(0);
  const resultsRef = useRef(null);

  /* --------------------------- derived data --------------------------- */

  const safeBookmarks = useMemo(() => allBookmarks || [], [allBookmarks]);
  const safeGroups = useMemo(() => groups || [], [groups]);
  const groupTree = useMemo(() => buildTree(safeGroups), [safeGroups]);
  const groupOptions = useMemo(() => flattenOptions(safeGroups), [safeGroups]);
  const groupNameById = useMemo(() => {
    const map = new Map();
    for (const g of safeGroups) map.set(g.id, g.name);
    return map;
  }, [safeGroups]);

  const membershipOf = useCallback(
    (b) => Array.from(new Set([...(b.groupId ? [b.groupId] : []), ...(Array.isArray(b.groupIds) ? b.groupIds : [])])),
    [],
  );
  const ungroupedCount = useMemo(() => safeBookmarks.filter((b) => membershipOf(b).length === 0).length, [safeBookmarks, membershipOf]);
  const pinnedCount = useMemo(() => safeBookmarks.filter((b) => !!b.pinned).length, [safeBookmarks]);

  // Mirrors the server's group filter: ungrouped bookmarks stay visible in every group view.
  const groupCounts = useMemo(() => {
    const direct = new Map();
    for (const b of safeBookmarks) {
      for (const gid of membershipOf(b)) direct.set(gid, (direct.get(gid) || 0) + 1);
    }
    const counts = new Map();
    const walk = (node) => {
      let sum = direct.get(node.id) || 0;
      for (const child of node.children || []) sum += walk(child);
      counts.set(node.id, sum + ungroupedCount);
      return sum;
    };
    for (const node of groupTree) walk(node);
    return counts;
  }, [safeBookmarks, groupTree, ungroupedCount]);

  const groupName = (id) => groupNameById.get(id) || '';
  const groupLabelOf = (b) => {
    const names = membershipOf(b).map((id) => groupNameById.get(id)).filter(Boolean);
    if (names.length === 0) return '';
    return names.length > 2 ? `${names.slice(0, 2).join('、')} +${names.length - 2}` : names.join('、');
  };

  const effectiveQuery = pinnedOnly ? (debouncedQ ? `is:pinned ${debouncedQ}` : 'is:pinned') : debouncedQ;
  const currentKey = filterKeyOf(debouncedQ, groupId, sort, pinnedOnly);
  const filtersChanged = appliedKey !== currentKey;
  const showSkeleton = status === 'loading' && (filtersChanged || items.length === 0);
  const showError = status === 'error' && (filtersChanged || items.length === 0);
  const backgroundRefreshing = status === 'loading' && !showSkeleton;
  const hasFilters = !!(debouncedQ || groupId || pinnedOnly);
  const selectedGroupName = groupName(groupId);

  const visibleIds = useMemo(() => items.map((b) => b.id), [items]);

  /* ----------------------------- fetching ----------------------------- */

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(query.trim()), 180);
    return () => clearTimeout(timer);
  }, [query]);

  const fetchList = useCallback(
    async ({ page: pageNum = 1, append = false } = {}) => {
      const seq = ++seqRef.current;
      const key = filterKeyOf(debouncedQ, groupId, sort, pinnedOnly);
      if (append) {
        setLoadingMore(true);
      } else {
        setStatus('loading');
        setError('');
      }
      try {
        const params = new URLSearchParams();
        if (effectiveQuery) params.set('q', effectiveQuery);
        if (groupId) params.set('groupId', groupId);
        params.set('sort', sort);
        params.set('page', String(pageNum));
        params.set('pageSize', String(PAGE_SIZE));
        const res = await api.get(`/api/bookmarks?${params.toString()}`);
        if (seq !== seqRef.current) return;
        const d = res.data || {};
        const list = Array.isArray(d.bookmarks) ? d.bookmarks : [];
        setItems((prev) => {
          if (!append) return list;
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...list.filter((x) => !seen.has(x.id))];
        });
        setTotal(Number(d.total) || 0);
        setPage(Number(d.page) || pageNum);
        setTotalPages(Math.max(1, Number(d.totalPages) || 1));
        setPageSize(Number(d.pageSize) || PAGE_SIZE);
        setAppliedKey(key);
        setStatus('ready');
        setError('');
      } catch (err) {
        if (seq !== seqRef.current) return;
        if (append) {
          toast.error(err?.message || '加载更多书签失败');
          setStatus('ready');
        } else {
          setError(err?.message || '加载书签失败，请稍后重试');
          setStatus('error');
        }
      } finally {
        if (seq === seqRef.current) setLoadingMore(false);
      }
    },
    [debouncedQ, effectiveQuery, groupId, pinnedOnly, sort, toast],
  );

  // Reload whenever filters change, or the store version bumps (writes from this or other modules).
  useEffect(() => {
    fetchList({ page: 1, append: false });
  }, [fetchList, storeVersion]);

  // Bring the results back to the top when the filter set changes.
  useEffect(() => {
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
  }, [debouncedQ, groupId, pinnedOnly, sort]);

  // Drop a selected group that disappeared (deleted elsewhere).
  useEffect(() => {
    if (groupId && !safeGroups.some((g) => g.id === groupId)) setGroupId('');
  }, [groupId, safeGroups]);

  // Optional deep-link params from other modules: navigate('bookmarks', { q|tag|groupId|tool }).
  const navNonce = nav?._nonce;
  useEffect(() => {
    if (!navNonce) return;
    if (nav?.q) setQuery(String(nav.q));
    else if (nav?.tag) setQuery(`tag:${nav.tag}`);
    if (nav?.groupId) {
      setGroupId(String(nav.groupId));
      setPinnedOnly(false);
    }
    if (nav?.tool) setTool(String(nav.tool));
  }, [navNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const syncAfterMutation = useCallback(async () => {
    const data = await refresh();
    if (!data) await fetchList({ page: 1, append: false });
  }, [refresh, fetchList]);

  const manualRefresh = useCallback(() => {
    fetchList({ page: 1, append: false });
  }, [fetchList]);

  const retry = useCallback(() => {
    fetchList({ page: 1, append: false });
  }, [fetchList]);

  const loadMore = useCallback(() => {
    if (loadingMore || page >= totalPages) return;
    fetchList({ page: page + 1, append: true });
  }, [fetchList, loadingMore, page, totalPages]);

  const clearFilters = useCallback(() => {
    setQuery('');
    setDebouncedQ('');
    setGroupId('');
    setPinnedOnly(false);
  }, []);

  const searchTag = useCallback((tag) => {
    setQuery(`tag:${tag}`);
  }, []);

  /* ----------------------------- actions ----------------------------- */

  const runAction = useCallback(async (id, action, task) => {
    setBusyMap((prev) => ({ ...prev, [id]: action }));
    try {
      await task();
    } finally {
      setBusyMap((prev) => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  }, []);

  const copyUrl = useCallback(
    async (b) => {
      const ok = await copyText(b.url);
      if (ok) toast.success('链接已复制到剪贴板');
      else toast.error('复制失败，请手动复制链接');
    },
    [toast],
  );

  const openEdit = useCallback((b) => setEditor({ open: true, bookmark: b }), []);
  const askDelete = useCallback((b) => setDeleteTarget(b), []);

  const togglePin = useCallback(
    async (b) => {
      if (busyMap[b.id]) return;
      await runAction(b.id, 'pin', async () => {
        try {
          await api.put(`/api/bookmarks/${b.id}`, { pinned: !b.pinned });
          toast.success(b.pinned ? '已取消置顶' : '已置顶，优先显示');
          await syncAfterMutation();
        } catch (err) {
          toast.error(err?.message || '更新置顶状态失败');
        }
      });
    },
    [busyMap, runAction, syncAfterMutation, toast],
  );

  const clipToNote = useCallback(
    async (b) => {
      if (busyMap[b.id]) return;
      await runAction(b.id, 'clip', async () => {
        try {
          const res = await api.post('/api/bookmarks/clip-note', { bookmarkId: b.id });
          const note = res.data?.note;
          toast.success(
            '已剪藏为笔记',
            note?.id ? { action: { label: '打开笔记', onClick: () => openNote(note.id) } } : undefined,
          );
          await syncAfterMutation();
        } catch (err) {
          toast.error(err?.message || '剪藏失败，请稍后重试');
        }
      });
    },
    [busyMap, runAction, syncAfterMutation, toast, openNote],
  );

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.del(`/api/bookmarks/${deleteTarget.id}`);
      toast.success('书签已删除');
      setDeleteTarget(null);
      await syncAfterMutation();
    } catch (err) {
      toast.error(err?.message || '删除书签失败');
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, deleting, syncAfterMutation, toast]);

  const toggleCollapse = useCallback((id) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const openGroupCreate = useCallback((parentId = '') => {
    setGroupDialog({ open: true, mode: 'create', group: null, parentId: parentId || '' });
  }, []);

  const openGroupEdit = useCallback((group) => {
    setGroupDialog({ open: true, mode: 'edit', group, parentId: '' });
  }, []);

  const closeGroupDialog = useCallback(() => {
    setGroupDialog((prev) => ({ ...prev, open: false, group: null }));
  }, []);

  const handleGroupSaved = useCallback(
    async (group, meta) => {
      if (meta?.mode === 'create' && group?.id) {
        setGroupId(group.id);
        setCollapsed((prev) => {
          const next = new Set(prev);
          next.delete(group.id);
          if (group.parentId) next.delete(group.parentId);
          return next;
        });
        setRailDrawer(false);
      }
      await syncAfterMutation();
    },
    [syncAfterMutation],
  );

  const confirmDeleteGroup = useCallback(async () => {
    if (!deleteGroup || deletingGroup) return;
    setDeletingGroup(true);
    const fallbackParent = deleteGroup.parentId || '';
    try {
      await api.del(`/api/groups/${deleteGroup.id}`);
      toast.success('分组已删除，其中的书签已移动到上级分组');
      if (groupId === deleteGroup.id) setGroupId(fallbackParent);
      setDeleteGroup(null);
      await syncAfterMutation();
    } catch (err) {
      toast.error(err?.message || '删除分组失败');
    } finally {
      setDeletingGroup(false);
    }
  }, [deleteGroup, deletingGroup, groupId, syncAfterMutation, toast]);

  const openCreate = useCallback(() => setEditor({ open: true, bookmark: null }), []);
  const closeEditor = useCallback(() => setEditor({ open: false, bookmark: null }), []);

  /* ------------------------------ rendering ------------------------------ */

  const selectGroup = useCallback((id) => {
    setGroupId(id);
    setPinnedOnly(false);
  }, []);

  const renderRailTree = (alwaysShowActions) => (
    <GroupTree
      tree={groupTree}
      counts={groupCounts}
      selectedId={pinnedOnly ? '__pinned__' : groupId}
      onSelect={alwaysShowActions ? (id) => { selectGroup(id); setRailDrawer(false); } : selectGroup}
      collapsed={collapsed}
      onToggleCollapse={toggleCollapse}
      onCreateChild={(id) => openGroupCreate(id)}
      onEdit={openGroupEdit}
      onDelete={setDeleteGroup}
      alwaysShowActions={alwaysShowActions}
    />
  );

  const renderEmptyLibrary = () => (
    <div className="orbit-panel">
      {hasFilters ? (
        <EmptyState
          icon={<Search size={18} />}
          title="没有找到匹配的书签"
          description={
            pinnedOnly && !debouncedQ
              ? '还没有置顶的常用书签，点击任意书签卡片右上角的星标即可置顶。'
              : debouncedQ
                ? `没有与「${debouncedQ}」匹配的书签${groupId ? `（在「${selectedGroupName}」分组内）` : ''}。试试更短的关键词，或检查 tag: / -排除 语法。`
                : `「${selectedGroupName}」分组内还没有书签，可以在这里新建一条。`
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus size={13} /> 新建书签
              </Button>
              <Button variant="outline" size="sm" onClick={clearFilters}>
                清除筛选
              </Button>
            </div>
          }
        />
      ) : (
        <EmptyState
          icon={<BookmarkIcon size={18} />}
          title="书签库还是空的"
          description="把常用工具、文档与值得反复阅读的文章收进来。可以手动新建、拖入一键收藏 Bookmarklet，或导入浏览器书签。"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus size={13} /> 新建第一条书签
              </Button>
              <Button variant="outline" size="sm" onClick={() => setTool('bookmarklet')}>
                <Zap size={13} /> 安装一键收藏
              </Button>
              <Button variant="outline" size="sm" onClick={() => setTool('import')}>
                <Download size={13} /> 导入浏览器书签
              </Button>
            </div>
          }
        />
      )}
    </div>
  );

  return (
    <div className="flex h-full min-h-0 min-w-0">
      {/* Left group rail (lg+) */}
      <aside
        style={{ width: railWidth }}
        className="hidden shrink-0 flex-col border-r border-border/70 bg-surface/60 lg:flex"
      >
        <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-3.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            <FolderTree size={12} /> 分组
          </span>
          <IconButton
            variant="ghost"
            size="icon-sm"
            onClick={() => openGroupCreate(groupId || '')}
            aria-label="新建分组"
            title={groupId ? '在当前分组下新建子分组' : '新建分组'}
          >
            <FolderPlus size={14} />
          </IconButton>
        </div>
        <div className="orbit-scroll min-h-0 flex-1 space-y-0.5 px-2 pb-4">
          <button
            type="button"
            onClick={() => {
              setPinnedOnly(true);
              setGroupId('');
            }}
            className={cn(
              'relative flex w-full items-center gap-2 rounded-[7px] px-2 py-1.5 text-left text-[13px] transition-colors',
              pinnedOnly
                ? 'bg-accent font-medium text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-border/75'
                : 'text-muted-foreground hover:bg-accent/55 hover:text-foreground',
            )}
          >
            {pinnedOnly ? (
              <span className="absolute inset-y-1.5 left-0 w-[2px] rounded-r-full bg-brand" aria-hidden="true" />
            ) : null}
            <Star
              size={13}
              fill={pinnedOnly ? 'currentColor' : 'none'}
              className={pinnedOnly ? 'shrink-0 text-warning' : 'shrink-0 text-warning/80'}
            />
            <span className="flex-1 truncate">常用置顶</span>
            <span className="rounded-[5px] px-1.5 py-px text-xs tabular-nums text-muted-foreground">
              {pinnedCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => selectGroup('')}
            className={cn(
              'relative flex w-full items-center gap-2 rounded-[7px] px-2 py-1.5 text-left text-[13px] transition-colors',
              !pinnedOnly && groupId === ''
                ? 'bg-accent font-medium text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-border/75'
                : 'text-muted-foreground hover:bg-accent/55 hover:text-foreground',
            )}
          >
            {!pinnedOnly && groupId === '' ? (
              <span className="absolute inset-y-1.5 left-0 w-[2px] rounded-r-full bg-brand" aria-hidden="true" />
            ) : null}
            <BookmarkIcon size={13} className={!pinnedOnly && groupId === '' ? 'shrink-0 text-brand' : 'shrink-0'} />
            <span className="flex-1 truncate">全部书签</span>
            <span className="rounded-full bg-muted/70 px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground">
              {safeBookmarks.length}
            </span>
          </button>

          <div className="mt-1.5 border-t border-border/60 pt-1.5 space-y-0.5">
            {groupTree.length === 0 ? (
              <div className="mx-1 mt-3 rounded-[10px] border border-dashed border-border/80 p-3 text-center">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  还没有分组，按主题归类后查找更快。
                </p>
                <Button variant="subtle" size="xs" className="mt-2" onClick={() => openGroupCreate('')}>
                  <Plus size={11} /> 新建分组
                </Button>
              </div>
            ) : (
              renderRailTree(false)
            )}
          </div>
        </div>
        <div
          className="border-t border-border/60 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground tabular-nums"
          title="分组视图会同时显示未分组书签"
        >
          {safeGroups.length} 个分组 · {safeBookmarks.length} 条书签
          {ungroupedCount > 0 ? ` · ${ungroupedCount} 未分组` : ''}
        </div>
      </aside>
      <ResizeHandle
        width={railWidth}
        min={176}
        max={340}
        defaultValue={220}
        onChange={setRailWidth}
        storageKey="orbit:bookmarksRailWidth"
        className="hidden lg:block"
        ariaLabel="拖拽调整书签分组栏宽度 · 双击复位"
      />

      {/* Main column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ViewHeader
          module="bookmarks"
          title="书签库"
          meta={`${safeBookmarks.length} 条 · ${safeGroups.length} 组`}
          actions={
            <>
              <Button variant="outline" size="sm" onClick={() => setTool('bookmarklet')}>
                <Zap size={14} className="text-amber-400" /> 一键收藏
              </Button>
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus size={14} strokeWidth={2.2} /> 新建书签
              </Button>
            </>
          }
        />

        {/* Mobile group selector (below lg) */}
        <div className="flex shrink-0 items-center gap-2 border-b border-border/60 bg-surface/35 px-4 py-2 lg:hidden">
          <div className="relative min-w-0 flex-1">
            <Folder
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground"
            />
            <Select
              value={pinnedOnly ? '__pinned__' : groupId}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '__pinned__') {
                  setPinnedOnly(true);
                  setGroupId('');
                } else {
                  selectGroup(val);
                }
              }}
              aria-label="选择书签分组"
              className="h-(--control-height)"
              style={{ ...SELECT_STYLE, paddingLeft: 30 }}
            >
              <option value="">全部书签（{safeBookmarks.length}）</option>
              <option value="__pinned__">★ 常用置顶（{pinnedCount}）</option>
              {groupOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {`${'\u3000'.repeat(o.depth)}${o.name}（${groupCounts.get(o.id) ?? 0}）`}
                </option>
              ))}
            </Select>
          </div>
          <Button variant="outline" size="sm" className="shrink-0" onClick={() => setRailDrawer(true)}>
            <FolderTree size={14} /> 分组
          </Button>
        </div>

        {/* Flat full-bleed sub-toolbar (Linear style, no floating box-in-box) */}
        <ViewToolbar aria-label="书签工具栏" className="flex-col items-stretch gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-[200px]">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索标题、网址、标签… 支持 tag: / is:pinned / -排除"
                aria-label="搜索书签"
                className="h-(--control-height)"
                style={{ paddingLeft: 34, paddingRight: 30 }}
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="清空搜索"
                  title="清空搜索"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <X size={12} />
                </button>
              ) : null}
            </div>
            <Segmented
              value={viewMode}
              options={VIEW_OPTIONS}
              onChange={setViewMode}
              ariaLabel="切换书签视图"
            />
            <div className="w-[116px] shrink-0">
              <Select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label="排序方式"
                className="h-(--control-height)"
                style={SELECT_STYLE}
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </div>
            <IconButton
              variant="ghost"
              size="icon"
              onClick={manualRefresh}
              aria-label="刷新书签列表"
              title="刷新书签列表"
              disabled={status === 'loading'}
            >
              <RefreshCw size={14} className={cn(status === 'loading' && 'animate-spin-slow')} />
            </IconButton>
          </div>
          <div className="flex flex-wrap items-center gap-0.5 border-t border-border/50 pt-1.5">
            <span className="mr-1 hidden items-center gap-1 text-xs font-medium text-muted-foreground sm:inline-flex">
              <Wrench size={11} /> 工具
            </span>
            <ToolButton icon={Download} onClick={() => setTool('import')}>
              导入书签
            </ToolButton>
            <ToolButton icon={Copy} onClick={() => setTool('duplicates')}>
              重复链接
            </ToolButton>
            <ToolButton icon={HeartPulse} onClick={() => setTool('deadlinks')}>
              死链体检
            </ToolButton>
            <ToolButton icon={Scissors} onClick={() => setTool('clip')}>
              剪藏为笔记
            </ToolButton>
          </div>
        </ViewToolbar>

        <div className="shrink-0 px-4 pt-3 sm:px-6">
          {/* Meta row */}
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
              {showSkeleton ? (
                <span className="inline-flex items-center gap-1.5">
                  <Spinner size={11} /> 正在加载书签…
                </span>
              ) : showError ? (
                <span className="inline-flex items-center gap-1.5 text-destructive">
                  <AlertTriangle size={12} /> 加载失败
                </span>
              ) : (
                <>
                  <span>
                    共 <span className="font-semibold text-foreground">{total}</span> 条 · 第 {page}/{totalPages} 页
                  </span>
                  {pinnedOnly ? (
                    <Badge tone="warning">
                      <Star size={10} fill="currentColor" className="shrink-0" />
                      <span>常用置顶</span>
                    </Badge>
                  ) : null}
                  {groupId ? (
                    <Badge tone="brand" className="max-w-[180px]">
                      <Folder size={10} className="shrink-0" />
                      <span className="min-w-0 truncate">{selectedGroupName || '分组'}</span>
                    </Badge>
                  ) : null}
                  {debouncedQ ? (
                    <Badge tone="brand" className="max-w-[200px]">
                      <Search size={10} className="shrink-0" />
                      <span className="min-w-0 truncate">{debouncedQ}</span>
                    </Badge>
                  ) : null}
                  {hasFilters ? (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="text-xs font-medium text-brand underline-offset-2 hover:underline"
                    >
                      清除筛选
                    </button>
                  ) : null}
                  {backgroundRefreshing ? (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Spinner size={10} /> 同步中…
                    </span>
                  ) : null}
                </>
              )}
            </div>
            <div className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
              <span className="rounded-md border border-border/70 bg-card/50 px-1.5 py-0.5 font-mono">tag:标签</span>
              <span className="rounded-md border border-border/70 bg-card/50 px-1.5 py-0.5 font-mono">is:pinned</span>
              <span className="rounded-md border border-border/70 bg-card/50 px-1.5 py-0.5 font-mono">-排除词</span>
            </div>
          </div>
        </div>

        {/* Results (scrolls) */}
        <div ref={resultsRef} className="orbit-scroll min-h-0 flex-1 px-4 pb-10 sm:px-6">
          {showSkeleton ? (
            <SkeletonResults view={viewMode} />
          ) : showError ? (
            <div className="orbit-panel">
              <EmptyState
                icon={<AlertTriangle size={18} />}
                title="书签加载失败"
                description={error || '请确认本地 Orbit 服务仍在运行，然后重试。'}
                action={
                  <Button variant="primary" size="sm" onClick={retry}>
                    <RefreshCw size={13} /> 重试
                  </Button>
                }
              />
            </div>
          ) : items.length === 0 ? (
            renderEmptyLibrary()
          ) : (
            <>
              {status === 'error' ? (
                <div className="mb-3 flex flex-wrap items-center gap-2 rounded-[12px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  <AlertTriangle size={13} className="shrink-0" />
                  <span className="min-w-0 flex-1">刷新失败：{error || '请稍后再试'}</span>
                  <Button variant="outline" size="xs" onClick={retry}>
                    重试
                  </Button>
                </div>
              ) : null}

              {viewMode === 'cards' ? (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(268px,1fr))] gap-2.5">
                  {items.map((b) => {
                    const busy = busyMap[b.id] || '';
                    return (
                      <BookmarkCard
                        key={b.id}
                        bookmark={b}
                        groupLabel={groupLabelOf(b)}
                        busy={busy}
                        onCopy={() => copyUrl(b)}
                        onEdit={() => openEdit(b)}
                        onPin={() => togglePin(b)}
                        onClip={() => clipToNote(b)}
                        onDelete={() => askDelete(b)}
                        onTag={searchTag}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="orbit-panel divide-y divide-border/60 overflow-hidden">
                  {items.map((b) => {
                    const busy = busyMap[b.id] || '';
                    return (
                      <BookmarkRow
                        key={b.id}
                        bookmark={b}
                        groupLabel={groupLabelOf(b)}
                        busy={busy}
                        onCopy={() => copyUrl(b)}
                        onEdit={() => openEdit(b)}
                        onPin={() => togglePin(b)}
                        onClip={() => clipToNote(b)}
                        onDelete={() => askDelete(b)}
                        onTag={searchTag}
                      />
                    );
                  })}
                </div>
              )}

              <div className="mt-5 flex flex-col items-center gap-2">
                {page < totalPages ? (
                  <Button variant="outline" onClick={loadMore} disabled={loadingMore}>
                    {loadingMore ? <Spinner size={13} /> : <ChevronDown size={14} />}
                    {loadingMore ? '加载中…' : `加载更多（还有 ${Math.max(0, total - items.length)} 条）`}
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">已加载全部 {total} 条书签</span>
                )}
                <span className="text-xs text-muted-foreground">
                  共 {total} 条 · 第 {page}/{totalPages} 页 · 每页 {pageSize} 条
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Mobile group drawer */}
      <Drawer
        open={railDrawer}
        onClose={() => setRailDrawer(false)}
        title="书签分组"
        description={`${safeGroups.length} 个分组 · ${safeBookmarks.length} 条书签`}
        width={300}
        footer={
          <Button variant="primary" className="w-full" onClick={() => { setRailDrawer(false); openGroupCreate(groupId || ''); }}>
            <FolderPlus size={14} /> 新建分组
          </Button>
        }
      >
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              setPinnedOnly(true);
              setGroupId('');
              setRailDrawer(false);
            }}
            className={cn(
              'relative flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-md transition-colors',
              pinnedOnly
                ? 'bg-brand/12 font-medium text-foreground'
                : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )}
          >
            <Star size={13} fill={pinnedOnly ? 'currentColor' : 'none'} className="text-warning" />
            <span className="flex-1 truncate">常用置顶</span>
            <span className="rounded-full bg-muted/70 px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground">
              {pinnedCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              selectGroup('');
              setRailDrawer(false);
            }}
            className={cn(
              'relative flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-md transition-colors',
              !pinnedOnly && groupId === ''
                ? 'bg-brand/12 font-medium text-foreground'
                : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )}
          >
            <BookmarkIcon size={13} className={!pinnedOnly && groupId === '' ? 'text-brand' : ''} />
            <span className="flex-1 truncate">全部书签</span>
            <span className="rounded-full bg-muted/70 px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground">
              {safeBookmarks.length}
            </span>
          </button>
          {groupTree.length === 0 ? (
            <div className="mt-4 rounded-[12px] border border-dashed border-border/80 p-4 text-center">
              <p className="text-sm leading-relaxed text-muted-foreground">
                还没有分组，点击下方按钮创建第一个分组。
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">{renderRailTree(true)}</div>
          )}
          <p className="px-2 pt-3 text-sm leading-relaxed text-muted-foreground">
            分组视图会同时显示未分组的书签。删除分组时，其中的书签和子分组会移动到上级，不会被删除。
          </p>
        </div>
      </Drawer>

      {/* Add / edit bookmark */}
      <BookmarkEditorDialog
        open={editor.open}
        bookmark={editor.bookmark}
        groups={safeGroups}
        notes={notes || []}
        defaultGroupId={groupId || ''}
        onClose={closeEditor}
        onSaved={syncAfterMutation}
      />

      {/* Create / edit group */}
      <GroupDialog
        open={groupDialog.open}
        mode={groupDialog.mode}
        group={groupDialog.group}
        groups={safeGroups}
        defaultParentId={groupDialog.parentId}
        onClose={closeGroupDialog}
        onSaved={handleGroupSaved}
      />

      {/* Delete bookmark confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={confirmDelete}
        title="删除书签"
        description={
          deleteTarget
            ? `确定删除「${deleteTarget.title || hostOf(deleteTarget.url)}」吗？关联的笔记和待办不会被删除，此操作不可撤销。`
            : ''
        }
        confirmLabel="删除书签"
        danger
        busy={deleting}
      />

      {/* Delete group confirmation */}
      <ConfirmDialog
        open={!!deleteGroup}
        onClose={() => {
          if (!deletingGroup) setDeleteGroup(null);
        }}
        onConfirm={confirmDeleteGroup}
        title="删除分组"
        description={
          deleteGroup
            ? `删除分组「${deleteGroup.name}」后，其中的书签与子分组会移动到「${
                deleteGroup.parentId ? groupName(deleteGroup.parentId) || '上级分组' : '顶层'
              }」，书签本身不会被删除。`
            : ''
        }
        confirmLabel="删除分组"
        danger
        busy={deletingGroup}
      />

      {/* Tool dialogs */}
      <ImportBookmarksDialog
        open={tool === 'import'}
        groups={safeGroups}
        defaultGroupId={groupId || ''}
        onClose={() => setTool('')}
        onImported={syncAfterMutation}
      />
      <DuplicatesDialog open={tool === 'duplicates'} onClose={() => setTool('')} onMerged={syncAfterMutation} />
      <DeadLinksDialog
        open={tool === 'deadlinks'}
        ids={visibleIds}
        visibleCount={visibleIds.length}
        onClose={() => setTool('')}
      />
      <BookmarkletDialog open={tool === 'bookmarklet'} onClose={() => setTool('')} />
      <ClipNoteDialog
        open={tool === 'clip'}
        folders={folders || []}
        onClose={() => setTool('')}
        onClipped={syncAfterMutation}
      />
    </div>
  );
}
