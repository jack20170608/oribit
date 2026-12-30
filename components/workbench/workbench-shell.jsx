'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Menu,
  Search,
  Plus,
  StickyNote,
  FileText,
  ListChecks,
  Bookmark,
  RefreshCw,
  AlertTriangle,
  X,
  Hash,
} from 'lucide-react';
import { WorkbenchProvider, useWorkbench } from './workbench-context.jsx';
import SidebarNav, { OrbitMark } from './sidebar-nav.jsx';
import CommandPalette from './command-palette.jsx';
import ResizeHandle from './resize-handle.jsx';
import ThemeSwitcher from '@/components/theme-switcher.jsx';
import { NAV_ITEMS, SECONDARY_ITEMS } from './nav-items.js';
import DashboardView from './dashboard-view.jsx';
import NotesView from './notes-view.jsx';
import TasksView from './tasks-view.jsx';
import BookmarksView from './bookmarks-view.jsx';
import StickiesView from './stickies-view.jsx';
import GraphView from './graph-view.jsx';
import ContactsView from './contacts-view.jsx';
import AssetsView from './assets-view.jsx';
import InsightsView from './insights-view.jsx';
import SettingsView from './settings-view.jsx';
import { Button, IconButton, Spinner, Modal, Input } from '@/components/ui/index.js';
import { api } from '@/lib/api.js';
import { applyTheme } from '@/lib/themes.js';
import { cn } from '@/lib/utils.js';

const VIEW_COMPONENTS = {
  focus: DashboardView,
  notes: NotesView,
  tasks: TasksView,
  bookmarks: BookmarksView,
  stickies: StickiesView,
  graph: GraphView,
  contacts: ContactsView,
  assets: AssetsView,
  insights: InsightsView,
  settings: SettingsView,
};

const ALL_ITEMS = [...NAV_ITEMS, ...SECONDARY_ITEMS];
const SIDEBAR_KEY = 'favhub:sidebar-collapsed';
const SIDEBAR_WIDTH_KEY = 'favhub:sidebar-width';
const SIDEBAR_DEFAULT = 216;

function SplashScreen() {
  return (
    <div className="orbit-ambient relative flex h-screen w-screen flex-col items-center justify-center overflow-hidden bg-background">
      <div className="orbit-noise pointer-events-none absolute inset-0" />
      <div className="animate-pop flex flex-col items-center gap-4">
        <OrbitMark size={56} />
        <div className="text-center">
          <div className="text-lg font-semibold tracking-tight text-foreground">Orbit</div>
          <div className="mt-1 text-[11.5px] tracking-wide text-muted-foreground">正在打开本地工作台…</div>
        </div>
        <Spinner size={18} />
      </div>
    </div>
  );
}

function ErrorScreen({ message, onRetry }) {
  return (
    <div className="orbit-ambient flex h-screen w-screen items-center justify-center bg-background px-5">
      <div className="orbit-card max-w-md px-6 py-7 text-center">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-destructive/12 text-destructive">
          <AlertTriangle size={20} />
        </div>
        <h1 className="text-sm font-semibold">无法载入工作台</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{message || '请确认本地服务仍在运行，然后重试。'}</p>
        <Button variant="primary" className="mt-4" onClick={onRetry}>
          <RefreshCw size={14} /> 重试
        </Button>
      </div>
    </div>
  );
}

function QuickAddButton({ icon: Icon, label, onClick, busy, colorClass }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!!busy}
      title={`${label}`}
      aria-label={label}
      className="group inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50 sm:px-2"
    >
      <Icon size={13} strokeWidth={1.75} className={cn('shrink-0 transition-transform duration-150 group-hover:scale-105', colorClass)} />
      <span className="hidden lg:inline">{label}</span>
    </button>
  );
}

function GlobalTopBar({ onOpenMobileNav }) {
  const {
    view,
    navigate,
    openNote,
    refresh,
    config,
    setConfig,
    setSearchOpen,
    tagFilter,
    setTagFilter,
    toast,
    loading,
  } = useWorkbench();
  const [busy, setBusy] = useState('');
  const [bookmarkDialog, setBookmarkDialog] = useState({ open: false, url: '', title: '', busy: false });
  const activeMeta = ALL_ITEMS.find((i) => i.id === view) || ALL_ITEMS[0];
  const shortcut = view === 'settings' ? '⌘,' : NAV_ITEMS.find((i) => i.id === view)?.shortcut ? `⌘${NAV_ITEMS.find((i) => i.id === view).shortcut}` : null;

  const changeTheme = useCallback(
    async (themeId) => {
      const next = { ...(config || {}), defaultTheme: themeId };
      setConfig(next);
      applyTheme(themeId, next.accentColor, next.fontStyle, next.language);
      try {
        const res = await api.put('/api/settings', { config: { defaultTheme: themeId } });
        if (res.data?.config) setConfig(res.data.config);
      } catch (err) {
        toast.error(err?.message || '主题保存失败');
      }
    },
    [config, setConfig, toast],
  );

  const quick = async (kind) => {
    if (busy) return;
    if (kind === 'bookmark') {
      setBookmarkDialog({ open: true, url: '', title: '', busy: false });
      return;
    }
    setBusy(kind);
    try {
      if (kind === 'note') {
        const res = await api.post('/api/notes', { title: '未命名笔记', content: '' });
        await refresh();
        openNote(res.data.note.id);
      } else if (kind === 'task') {
        const res = await api.post('/api/tasks', { title: '未命名任务', parse: false });
        await refresh();
        navigate('tasks', { taskId: res.data.task.id });
        toast.success('已创建待办');
      } else if (kind === 'sticky') {
        const res = await api.post('/api/stickies', { content: '新便签', color: 'amber' });
        await refresh();
        navigate('stickies', { stickyId: res.data.sticky.id, createNonce: Date.now() });
      }
    } catch (err) {
      toast.error(err?.message || '创建失败');
    } finally {
      setBusy('');
    }
  };

  const submitBookmark = async () => {
    const url = bookmarkDialog.url.trim();
    if (!url) {
      toast.error('请输入书签 URL');
      return;
    }
    setBookmarkDialog((d) => ({ ...d, busy: true }));
    try {
      const res = await api.post('/api/bookmarks', { url, title: bookmarkDialog.title.trim() || undefined });
      await refresh();
      setBookmarkDialog({ open: false, url: '', title: '', busy: false });
      navigate('bookmarks', { bookmarkId: res.data.bookmark.id });
      toast.success('已添加书签');
    } catch (err) {
      toast.error(err?.message || '添加书签失败');
      setBookmarkDialog((d) => ({ ...d, busy: false }));
    }
  };

  return (
    <>
      <header
        data-active-view={view}
        className="orbit-topbar relative z-40 flex h-10 w-full shrink-0 items-center gap-2 border-b border-border bg-surface px-2 sm:px-3"
      >
        <IconButton className="h-7 w-7 lg:hidden" onClick={onOpenMobileNav} aria-label="打开导航">
          <Menu size={16} strokeWidth={1.75} />
        </IconButton>

        <button
          type="button"
          onClick={() => navigate('focus')}
          className="flex shrink-0 items-center gap-1.5 rounded-md px-1 py-1 transition-colors hover:bg-accent/60"
          title="Orbit"
        >
          <OrbitMark size={20} />
          <span className="text-[13px] font-semibold tracking-tight text-foreground">Orbit</span>
        </button>
        <span className="hidden h-4 items-center rounded border border-border bg-card/60 px-1.5 font-mono text-[9px] uppercase tracking-wider text-muted-foreground sm:inline-flex">
          Local
        </span>
        {shortcut ? <span className="kbd-cap hidden sm:inline-flex">{shortcut}</span> : null}
        <span className="hidden items-center gap-1.5 text-[11px] text-muted-foreground xl:flex">
          <span className="text-muted-foreground/40">/</span>
          <span className={cn('inline-flex items-center gap-1', activeMeta.color)}>
            <activeMeta.icon size={12} strokeWidth={1.75} />
          </span>
          <span className="text-foreground/80">{activeMeta.label}</span>
          {loading ? <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-brand" /> : null}
        </span>

        {tagFilter && view === 'notes' ? (
          <button
            type="button"
            onClick={() => {
              setTagFilter(null);
              navigate('notes', { search: '' });
            }}
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-brand/30 bg-brand/10 px-2 text-[10.5px] font-medium text-brand transition-colors hover:bg-brand/15"
            title="清除标签筛选"
          >
            <Hash size={10} strokeWidth={1.75} />
            {tagFilter}
            <X size={10} strokeWidth={2} />
          </button>
        ) : null}

        <div className="flex min-w-0 flex-1 justify-center px-1">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="全局搜索"
            className="flex h-7 w-full max-w-xl items-center gap-2 rounded-md border border-border bg-card/70 px-2.5 text-left text-[11.5px] text-muted-foreground transition-colors hover:border-brand/40 hover:bg-card hover:text-foreground"
          >
            <Search size={13} strokeWidth={1.75} className="shrink-0" />
            <span className="min-w-0 flex-1 truncate">搜索笔记、书签、待办与联系人…</span>
            <span className="kbd-cap hidden sm:inline-flex">⌘K</span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <QuickAddButton icon={StickyNote} label="便签" onClick={() => quick('sticky')} busy={busy === 'sticky'} colorClass="text-yellow-400" />
          <QuickAddButton icon={FileText} label="笔记" onClick={() => quick('note')} busy={busy === 'note'} colorClass="text-violet-400" />
          <QuickAddButton icon={ListChecks} label="待办" onClick={() => quick('task')} busy={busy === 'task'} colorClass="text-emerald-400" />
          <QuickAddButton icon={Bookmark} label="书签" onClick={() => quick('bookmark')} busy={busy === 'bookmark'} colorClass="text-sky-400" />
          <span className="mx-1 hidden h-4 w-px bg-border sm:block" />
          <ThemeSwitcher theme={config?.defaultTheme} onChange={changeTheme} />
        </div>
      </header>

      <Modal
        open={bookmarkDialog.open}
        onClose={() => setBookmarkDialog({ open: false, url: '', title: '', busy: false })}
        title="快速添加书签"
        description="输入 URL 即可收藏；更多选项可稍后在收藏链接工作区编辑。"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setBookmarkDialog({ open: false, url: '', title: '', busy: false })} disabled={bookmarkDialog.busy}>
              取消
            </Button>
            <Button variant="primary" onClick={submitBookmark} disabled={bookmarkDialog.busy}>
              {bookmarkDialog.busy ? '添加中…' : '添加书签'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label htmlFor="orbit-quick-bookmark-url" className="mb-1.5 block text-[11.5px] font-medium text-muted-foreground">
              URL
            </label>
            <Input
              id="orbit-quick-bookmark-url"
              data-autofocus
              value={bookmarkDialog.url}
              onChange={(e) => setBookmarkDialog((d) => ({ ...d, url: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitBookmark();
              }}
              placeholder="https://example.com"
            />
          </div>
          <div>
            <label htmlFor="orbit-quick-bookmark-title" className="mb-1.5 block text-[11.5px] font-medium text-muted-foreground">
              标题（可选）
            </label>
            <Input
              id="orbit-quick-bookmark-title"
              value={bookmarkDialog.title}
              onChange={(e) => setBookmarkDialog((d) => ({ ...d, title: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitBookmark();
              }}
              placeholder="留空则使用域名"
            />
          </div>
        </div>
      </Modal>
    </>
  );
}

function ShellInner() {
  const {
    data,
    loading,
    error,
    load,
    view,
    navigate,
    refresh,
    setSearchOpen,
    mobileNavOpen,
    setMobileNavOpen,
    config,
  } = useWorkbench();

  const [collapsed, setCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT);

  // Restore collapsed state once (width is restored by ResizeHandle).
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(SIDEBAR_KEY) === '1');
      const saved = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
      if (Number.isFinite(saved) && saved >= 176 && saved <= 360) setSidebarWidth(saved);
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  // Global keyboard shortcuts: ⌘K / Ctrl+K, ⌘1..8, ⌘,, ⌘S
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((open) => !open);
        return;
      }
      if (mod && e.key === ',') {
        e.preventDefault();
        navigate('settings');
        return;
      }
      if (mod && /^[1-8]$/.test(e.key)) {
        e.preventDefault();
        const item = NAV_ITEMS[Number(e.key) - 1];
        if (item) navigate(item.id);
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('orbit:save-note'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, setSearchOpen]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [view, setMobileNavOpen]);

  if (!data && loading) return <SplashScreen />;
  if (!data && error) return <ErrorScreen message={error} onRetry={() => load()} />;
  if (!data) return <SplashScreen />;

  const ViewComponent = VIEW_COMPONENTS[view] || DashboardView;

  return (
    <div className="orbit-shell flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <GlobalTopBar onOpenMobileNav={() => setMobileNavOpen(true)} />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          className="hidden min-h-0 shrink-0 lg:flex"
          style={{ width: collapsed ? 48 : sidebarWidth }}
        >
          <SidebarNav collapsed={collapsed} onToggleCollapsed={() => setCollapsed((v) => !v)} />
        </div>
        {!collapsed ? (
          <div className="hidden min-h-0 shrink-0 lg:flex">
            <ResizeHandle
              width={sidebarWidth}
              min={176}
              max={360}
              defaultValue={SIDEBAR_DEFAULT}
              onChange={setSidebarWidth}
              storageKey={SIDEBAR_WIDTH_KEY}
              side="right"
              ariaLabel="调整主侧栏宽度 · 双击复位"
            />
          </div>
        ) : null}

        {mobileNavOpen ? (
          <div className="fixed inset-0 z-[70] lg:hidden">
            <button
              type="button"
              className="orbit-overlay animate-fade-in !absolute"
              style={{ zIndex: 0 }}
              aria-label="关闭导航"
              onClick={() => setMobileNavOpen(false)}
            />
            <div className="animate-slide-left absolute inset-y-0 left-0 z-10 w-[216px] shadow-2xl">
              <SidebarNav onNavigate={() => setMobileNavOpen(false)} />
            </div>
          </div>
        ) : null}

        <div className="orbit-main relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="orbit-ambient pointer-events-none absolute inset-0 opacity-60" />
          <main className="relative z-10 min-h-0 min-w-0 flex-1 overflow-hidden">
            <ViewComponent />
            {loading ? <div className="absolute inset-x-0 top-0 h-[2px] animate-pulse-soft bg-brand/70" /> : null}
          </main>
        </div>
      </div>

      <CommandPalette />
    </div>
  );
}

export default function WorkbenchShell() {
  return (
    <WorkbenchProvider>
      <ShellInner />
    </WorkbenchProvider>
  );
}
