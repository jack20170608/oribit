'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Menu,
  Search,
  StickyNote,
  ListChecks,
  Bookmark,
  RefreshCw,
  AlertTriangle,
  X,
  Hash,
  Sparkles,
  Zap,
} from 'lucide-react';
import { WorkbenchProvider, useWorkbench } from './workbench-context.jsx';
import SidebarNav, { OrbitMark } from './sidebar-nav.jsx';
import CommandPalette from './command-palette.jsx';
import ResizeHandle from './resize-handle.jsx';
import ThemeSwitcher from '@/components/theme-switcher.jsx';
import { NAV_ITEMS, SECONDARY_ITEMS } from './nav-items.js';
import { ModuleIcon, VibrantIcon } from './module-icons.jsx';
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
import { applyWorkbenchAppearance } from '@/lib/themes.js';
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
const SIDEBAR_WIDTH_KEY = 'orbit:sidebarWidth';
const SIDEBAR_DEFAULT = 212;
const SIDEBAR_MIN = 168;
const SIDEBAR_MAX = 300;

function SplashScreen() {
  return (
    <div className="orbit-ambient relative flex h-screen w-screen flex-col items-center justify-center overflow-hidden bg-background">
      <div className="orbit-noise pointer-events-none absolute inset-0" />
      <div className="animate-pop flex flex-col items-center gap-4">
        <OrbitMark size={56} />
        <div className="text-center">
          <div className="text-lg font-semibold tracking-tight text-foreground">Orbit</div>
          <div className="mt-1 text-sm tracking-wide text-muted-foreground">正在打开本地工作台…</div>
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
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{message || '请确认本地服务仍在运行，然后重试。'}</p>
        <Button variant="primary" className="mt-4" onClick={onRetry}>
          <RefreshCw size={14} /> 重试
        </Button>
      </div>
    </div>
  );
}

function QuickAddButton({ module, label, onClick, busy }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!!busy}
      title={`添加${label}`}
      aria-label={label}
      className="group inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2 text-md font-medium text-foreground/80 transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
    >
      <ModuleIcon id={module} size="xs" />
      <span className="hidden lg:inline">{label}</span>
    </button>
  );
}

function GlobalTopBar({ onOpenMobileNav }) {
  const {
    view,
    modKey,
    navigate,
    refresh,
    config,
    setConfig,
    setSearchOpen,
    tagFilter,
    setTagFilter,
    toast,
  } = useWorkbench();
  const [busy, setBusy] = useState('');
  const [bookmarkDialog, setBookmarkDialog] = useState({ open: false, url: '', title: '', busy: false });
  const activeMeta = ALL_ITEMS.find((i) => i.id === view) || ALL_ITEMS[0];

  const saveAppearance = useCallback(
    async (patch) => {
      const next = { ...(config || {}), ...patch };
      setConfig(next);
      applyWorkbenchAppearance(next);
      try {
        const res = await api.put('/api/settings', { config: patch });
        if (res.data?.config) setConfig(res.data.config);
      } catch (err) {
        toast.error(err?.message || '外观设置保存失败');
      }
    },
    [config, setConfig, toast],
  );

  const changeTheme = useCallback((themeId) => saveAppearance({ defaultTheme: themeId }), [saveAppearance]);
  const changeAccent = useCallback((accentColor) => saveAppearance({ accentColor }), [saveAppearance]);
  const changeFont = useCallback((fontStyle) => saveAppearance({ fontStyle }), [saveAppearance]);

  const quick = async (kind) => {
    if (busy) return;
    if (kind === 'bookmark') {
      setBookmarkDialog({ open: true, url: '', title: '', busy: false });
      return;
    }
    if (kind === 'task') {
      navigate('tasks', { focusComposer: true });
      return;
    }
    setBusy(kind);
    try {
      if (kind === 'sticky') {
        const res = await api.post('/api/stickies', { content: '', color: 'amber' });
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
        className="orbit-topbar relative z-40 flex h-12 w-full shrink-0 items-center gap-2 border-b border-border/80 bg-surface/35 px-3 sm:gap-3 sm:px-5"
      >
        <IconButton className="h-7 w-7 lg:hidden" onClick={onOpenMobileNav} aria-label="打开导航">
          <Menu size={16} strokeWidth={1.75} />
        </IconButton>

        <span className="hidden shrink-0 items-center gap-2 text-sm font-medium text-foreground/85 sm:inline-flex">
          <ModuleIcon id={view} size="xs" />
          <span>{activeMeta.label}</span>
        </span>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="全局搜索"
            className="flex h-8 min-w-8 max-w-[420px] flex-1 items-center gap-2 rounded-[7px] border border-border bg-card/85 px-2.5 text-left text-sm text-muted-foreground shadow-[inset_0_1px_0_color-mix(in_srgb,var(--foreground)_3%,transparent)] transition-colors hover:border-foreground/20 hover:bg-card hover:text-foreground"
          >
            <Search size={15} strokeWidth={1.75} className="shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">搜索或执行命令…</span>
            <span className="orbit-kbd max-sm:!hidden">{modKey}K</span>
          </button>

          {tagFilter && view === 'notes' ? (
            <button
              type="button"
              onClick={() => {
                setTagFilter(null);
                navigate('notes', { search: '' });
              }}
              className="inline-flex h-6 min-w-0 max-w-[40%] items-center gap-1 rounded-md bg-brand/10 px-2 text-xs font-medium text-brand hover:bg-brand/15"
              title="清除标签筛选"
            >
              <Hash size={10} strokeWidth={1.75} />
              <span className="truncate">{tagFilter}</span>
              <X size={10} strokeWidth={2} />
            </button>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <QuickAddButton module="stickies" label="便签" onClick={() => quick('sticky')} busy={busy === 'sticky'} />
          <QuickAddButton module="tasks" label="待办" onClick={() => quick('task')} />
          <QuickAddButton module="bookmarks" label="书签" onClick={() => quick('bookmark')} busy={bookmarkDialog.busy} />
          <span className="mx-0.5 hidden h-4 w-px bg-border sm:block" />
          <Link
            href="/showcase"
            target="_blank"
            rel="noreferrer"
            aria-label="打开数字花园"
            title="打开个人数字花园 (Showcase)"
            className="group inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-brand/30 bg-brand/10 px-2.5 text-sm font-medium text-brand transition-colors hover:border-brand/45 hover:bg-brand/16"
          >
            <ModuleIcon id="garden" size="xs" className="text-brand" />
            <span className="hidden xl:inline">个人数字花园</span>
            <span aria-hidden="true" className="hidden text-xs opacity-75 xl:inline">↗</span>
          </Link>
          <ThemeSwitcher
            theme={config?.defaultTheme}
            accent={config?.accentColor}
            font={config?.fontStyle}
            onChange={changeTheme}
            onAccentChange={changeAccent}
            onFontChange={changeFont}
            showCurrentTheme
          />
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
            <label htmlFor="orbit-quick-bookmark-url" className="mb-1.5 block text-sm font-medium text-muted-foreground">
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
            <label htmlFor="orbit-quick-bookmark-title" className="mb-1.5 block text-sm font-medium text-muted-foreground">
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
          <button
            type="button"
            onClick={() => {
              setBookmarkDialog({ open: false, url: '', title: '', busy: false });
              navigate('bookmarks', { tool: 'bookmarklet' });
            }}
            className="flex w-full items-center justify-between gap-2 rounded-lg border border-border/70 bg-surface/60 px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:border-brand/40 hover:text-foreground"
          >
            <span className="inline-flex items-center gap-1.5">
              <Zap size={12} className="shrink-0 text-brand" />
              想在任意网页一键收藏？安装浏览器免插件 Bookmarklet
            </span>
            <span className="shrink-0 text-brand">去安装 →</span>
          </button>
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
      const savedNew = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
      const savedOld = Number(localStorage.getItem('favhub:sidebar-width'));
      const saved = Number.isFinite(savedNew) && savedNew > 0 ? savedNew : savedOld;
      if (Number.isFinite(saved) && saved >= SIDEBAR_MIN && saved <= SIDEBAR_MAX) setSidebarWidth(saved);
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
      if (e.key === 'Escape' && mobileNavOpen) setMobileNavOpen(false);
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
  }, [navigate, setSearchOpen, mobileNavOpen, setMobileNavOpen]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [view, setMobileNavOpen]);

  if (!data && loading) return <SplashScreen />;
  if (!data && error) return <ErrorScreen message={error} onRetry={() => load()} />;
  if (!data) return <SplashScreen />;

  const ViewComponent = VIEW_COMPONENTS[view] || DashboardView;

  const scrollView = view === 'focus' || view === 'insights';

  return (
    <div className="orbit-shell flex h-dvh w-screen overflow-hidden bg-background text-foreground">
      <div className="orbit-sidebar-wrap hidden min-h-0 shrink-0 lg:flex" style={{ width: collapsed ? 48 : sidebarWidth }}>
        <SidebarNav collapsed={collapsed} onToggleCollapsed={() => setCollapsed((v) => !v)} />
      </div>
      {!collapsed ? (
        <div className="orbit-sidebar-wrap hidden min-h-0 shrink-0 lg:flex">
          <ResizeHandle
            width={sidebarWidth}
            min={SIDEBAR_MIN}
            max={SIDEBAR_MAX}
            defaultValue={SIDEBAR_DEFAULT}
            onChange={setSidebarWidth}
            storageKey={SIDEBAR_WIDTH_KEY}
            side="right"
            ariaLabel="调整主侧栏宽度 · 双击复位"
          />
        </div>
      ) : null}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <GlobalTopBar onOpenMobileNav={() => setMobileNavOpen(true)} />
        <div className="orbit-main relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <main
            className={cn(
              'relative z-10 min-h-0 min-w-0 flex-1',
              scrollView ? 'overflow-y-auto' : 'overflow-hidden',
            )}
          >
            <ViewComponent />
            {loading ? <div className="absolute inset-x-0 top-0 h-[2px] animate-pulse-soft bg-brand/70" /> : null}
          </main>
        </div>
      </div>

      {mobileNavOpen ? (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <button
            type="button"
            className="orbit-overlay animate-fade-in !absolute"
            style={{ zIndex: 0 }}
            aria-label="关闭导航"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="animate-slide-left absolute inset-y-0 left-0 z-10 w-[212px] shadow-2xl">
            <SidebarNav onNavigate={() => setMobileNavOpen(false)} />
          </div>
        </div>
      ) : null}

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
