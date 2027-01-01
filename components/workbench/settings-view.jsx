'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowRight,
  Check,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Database,
  Download,
  FileArchive,
  FileJson,
  FileText,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  HardDrive,
  History,
  Image as ImageIcon,
  Info,
  Languages,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Type,
  Upload,
  Wrench,
  Zap,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import { ViewHeader, ViewToolbar } from './view-chrome.jsx';
import { BookmarkletInstallBox } from './bookmark-tools-dialogs.jsx';
import {
  Badge,
  Button,
  ConfirmDialog,
  Field,
  Input,
  Label,
  Segmented,
  Select,
  Spinner,
  Switch,
} from '@/components/ui/index.js';
import { api, downloadBlob, formatBytes, formatDate } from '@/lib/api.js';
import { cn, pickTextColorFor, readFileAsText } from '@/lib/utils.js';
import { ACCENTS, FONTS, THEMES, applyWorkbenchAppearance } from '@/lib/themes.js';

const SETTINGS_TABS = [
  { id: 'appearance', label: '外观', icon: Palette },
  { id: 'storage', label: '存储路径', icon: Database },
  { id: 'editor', label: '编辑器偏好', icon: SlidersHorizontal },
  { id: 'maintenance', label: '维护灾备', icon: Wrench },
];

const AUTOSAVE_OPTIONS = [
  { value: 0, label: '关闭（仅手动保存）' },
  { value: 800, label: '0.8 秒' },
  { value: 1500, label: '1.5 秒' },
  { value: 1800, label: '1.8 秒（默认）' },
  { value: 3000, label: '3 秒' },
  { value: 5000, label: '5 秒' },
];

const KEYWORD_OPTIONS = [3, 4, 5, 6, 7, 8, 9, 10];
const PAGE_SIZE_OPTIONS = [20, 40, 60, 80, 100, 120, 150, 200];

/** Theme previews are derived from the palette data declared in lib/themes.js. */
const THEME_PREVIEW = Object.fromEntries(
  THEMES.map((theme) => [
    theme.id,
    { bg: theme.palette.bg, card: theme.palette.card, brand: theme.palette.brand, fg: theme.palette.fg },
  ]),
);

const DARK_THEMES = THEMES.filter((theme) => theme.family === 'dark');
const LIGHT_THEMES = THEMES.filter((theme) => theme.family === 'light');

function storageFromConfig(cfg) {
  return {
    dataRoot: cfg?.storage?.dataRoot || './data',
    notesDir: cfg?.storage?.notesDir || '',
    bookmarksDir: cfg?.storage?.bookmarksDir || '',
  };
}

function prefsFromConfig(cfg) {
  return {
    autosaveDelayMs: cfg?.notes?.autosaveDelayMs ?? 1800,
    maxKeywords: cfg?.notes?.maxKeywords ?? 10,
    enableLocalHistory: cfg?.notes?.enableLocalHistory === true,
    pageSize: cfg?.bookmarks?.pageSize ?? 60,
    gardenTitle: cfg?.garden?.title || '',
    gardenSubtitle: cfg?.garden?.subtitle || '',
    gardenAuthor: cfg?.garden?.author || '',
  };
}

function Panel({ id, icon, title, sub, children }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className="orbit-panel scroll-mt-4 p-4 sm:p-5"
    >
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-brand/12 text-brand">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 id={`${id}-heading`} className="text-lg font-semibold tracking-tight text-foreground">
            {title}
          </h2>
          {sub ? <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{sub}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

function ThemePreview({ theme }) {
  const palette = THEME_PREVIEW[theme.id] || {};
  const bg = palette.bg || 'var(--background)';
  const card = palette.card || 'var(--card)';
  const brand = palette.brand || 'var(--brand)';
  const fg = palette.fg || 'var(--foreground)';
  const brandText = palette.brand ? pickTextColorFor(palette.brand) : 'var(--brand-foreground)';
  return (
    <div
      aria-hidden="true"
      className="relative h-[52px] w-full overflow-hidden rounded-[9px]"
      style={{ background: bg, boxShadow: 'inset 0 0 0 1px var(--border)' }}
    >
      <div
        className="absolute left-1.5 top-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-xs font-bold"
        style={{ background: brand, color: brandText }}
      >
        O
      </div>
      <div
        className="absolute right-1.5 top-1.5 h-[18px] w-[46%] rounded-[5px]"
        style={{ background: card }}
      />
      <div className="absolute bottom-1.5 left-1.5 right-1.5 space-y-1">
        <div className="h-[3px] w-[72%] rounded-full" style={{ background: fg, opacity: 0.75 }} />
        <div className="h-[3px] w-[46%] rounded-full" style={{ background: fg, opacity: 0.32 }} />
      </div>
    </div>
  );
}

function ThemeCard({ theme, active, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      title={`${theme.name} · ${theme.hint}`}
      className={cn(
        'min-w-0 rounded-[13px] border p-1.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
        active
          ? 'border-brand/60 bg-brand/8 shadow-[0_0_0_2px_color-mix(in_srgb,var(--brand)_16%,transparent)]'
          : 'border-border/70 bg-card/40 hover:border-border hover:bg-muted/40',
      )}
    >
      <ThemePreview theme={theme} />
      <div className="mt-2 flex items-center justify-between gap-1">
        <span className="min-w-0 truncate text-sm font-medium text-foreground">{theme.name}</span>
        {active ? <CheckCircle2 size={13} className="shrink-0 text-brand" /> : null}
      </div>
      <div className="mt-0.5 truncate text-xs text-muted-foreground">{theme.hint}</div>
    </button>
  );
}

export default function SettingsView() {
  const { config, setConfig, refresh, navigate, toast } = useWorkbench();

  const [diag, setDiag] = useState(null);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [activeSection, setActiveSection] = useState('appearance');
  const [storageDraft, setStorageDraft] = useState(() => storageFromConfig(config));
  const [prefsDraft, setPrefsDraft] = useState(() => prefsFromConfig(config));
  const [probeResult, setProbeResult] = useState(null);

  const [git, setGit] = useState(null);
  const [gitLoading, setGitLoading] = useState(true);
  const [gitMessage, setGitMessage] = useState('');
  const [pushAfterCommit, setPushAfterCommit] = useState(true);
  const [lastRestore, setLastRestore] = useState(null);

  const configRef = useRef(config || null);
  const serverConfigRef = useRef(null);
  const appearanceSeqRef = useRef(0);
  const jsonImportInputRef = useRef(null);
  const jsonRestoreInputRef = useRef(null);
  const zipRestoreInputRef = useRef(null);

  const storageKey = config?.storage
    ? `${config.storage.dataRoot}\u0000${config.storage.notesDir}\u0000${config.storage.bookmarksDir}`
    : '';
  const prefsKey = config
    ? JSON.stringify([
        config.notes?.autosaveDelayMs,
        config.notes?.maxKeywords,
        config.notes?.enableLocalHistory,
        config.bookmarks?.pageSize,
        config.garden?.title,
        config.garden?.subtitle,
        config.garden?.author,
      ])
    : '';

  useEffect(() => {
    if (configRef.current !== config) configRef.current = config || null;
  }, [config]);

  useEffect(() => {
    if (config?.storage) setStorageDraft(storageFromConfig(config));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => {
    if (config) setPrefsDraft(prefsFromConfig(config));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefsKey]);

  const loadGit = useCallback(
    async ({ silent = true } = {}) => {
      if (!silent) setGitLoading(true);
      try {
        const res = await api.get('/api/git/status');
        setGit(res.data || null);
      } catch (err) {
        if (!silent) toast.error(err?.message || '读取 Git 状态失败');
      } finally {
        if (!silent) setGitLoading(false);
      }
    },
    [toast],
  );

  const loadSettings = useCallback(
    async ({ silent = true } = {}) => {
      if (!silent) setLoadingSettings(true);
      try {
        const res = await api.get('/api/settings');
        if (res.data) {
          setDiag(res.data);
          if (res.data.config) {
            serverConfigRef.current = res.data.config;
            configRef.current = res.data.config;
            setConfig(res.data.config);
          }
        }
      } catch (err) {
        if (!silent) toast.error(err?.message || '读取设置失败');
      } finally {
        if (!silent) setLoadingSettings(false);
      }
    },
    [setConfig, toast],
  );

  useEffect(() => {
    loadSettings({ silent: false });
    loadGit({ silent: false });
  }, [loadSettings, loadGit]);

  async function reloadSettings() {
    try {
      const res = await api.get('/api/settings');
      if (res.data) {
        setDiag(res.data);
        if (res.data.config) {
          serverConfigRef.current = res.data.config;
          configRef.current = res.data.config;
          setConfig(res.data.config);
        }
      }
      return res.data;
    } catch {
      return null;
    }
  }

  /** Shared busy gate for one-shot actions. Errors become toasts. */
  async function run(key, fn) {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast.error(err?.message || '操作失败，请稍后再试');
    } finally {
      setBusy('');
    }
  }

  function selectSection(id) {
    setActiveSection(id);
    let behavior = 'smooth';
    try {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) behavior = 'auto';
    } catch {
      /* ignore */
    }
    document.getElementById('settings-tabs')?.scrollIntoView({ behavior, block: 'start' });
  }

  /* ----------------------------- Appearance ----------------------------- */

  async function patchAppearance(patch) {
    const current = configRef.current || config;
    if (!current) return;
    const optimistic = { ...current, ...patch };
    configRef.current = optimistic;
    setConfig(optimistic);
    applyWorkbenchAppearance(optimistic);
    const seq = (appearanceSeqRef.current += 1);
    try {
      const res = await api.put('/api/settings', { config: patch });
      if (res.data?.config) {
        const next = res.data.config;
        serverConfigRef.current = next;
        setDiag(res.data);
        if (seq === appearanceSeqRef.current) {
          configRef.current = next;
          setConfig(next);
          applyWorkbenchAppearance(next);
        }
      }
    } catch (err) {
      if (seq === appearanceSeqRef.current) {
        const fallback = serverConfigRef.current || current;
        configRef.current = fallback;
        setConfig(fallback);
        applyWorkbenchAppearance(fallback);
        toast.error(err?.message || '保存外观设置失败');
      }
    }
  }

  function handleThemeChange(themeId) {
    if ((configRef.current?.defaultTheme || '') === themeId) return;
    patchAppearance({ defaultTheme: themeId });
  }

  function handleAccentChange(accentId) {
    if ((configRef.current?.accentColor || '') === accentId) return;
    patchAppearance({ accentColor: accentId });
  }

  function handleFontChange(fontId) {
    if ((configRef.current?.fontStyle || '') === fontId) return;
    patchAppearance({ fontStyle: fontId });
  }

  function handleLanguageChange(language) {
    if ((configRef.current?.language || '') === language) return;
    patchAppearance({ language });
  }

  /* ------------------------------- Storage ------------------------------ */

  async function handleProbe() {
    if (busy) return;
    const target = String(storageDraft.dataRoot || '').trim();
    if (!target) {
      setProbeResult({ ok: false, error: '请先填写数据根目录' });
      return;
    }
    setBusy('probe');
    setProbeResult(null);
    try {
      const res = await api.post('/api/settings/actions', { action: 'probe', path: target });
      const result = res.data || { ok: false, error: '探测失败' };
      setProbeResult(result);
      if (result.ok) toast.success('路径可写');
      else toast.error(`路径不可写：${result.error || '未知原因'}`);
    } catch (err) {
      setProbeResult({ ok: false, error: err?.message || '探测失败' });
      toast.error(err?.message || '路径探测失败');
    } finally {
      setBusy('');
    }
  }

  async function saveStorageDraft({ migrate = false } = {}) {
    if (busy) return;
    const dataRoot = String(storageDraft.dataRoot || '').trim();
    if (!dataRoot) {
      toast.error('数据根目录不能为空');
      return;
    }
    const body = {
      config: {
        storage: {
          dataRoot,
          notesDir: String(storageDraft.notesDir || '').trim(),
          bookmarksDir: String(storageDraft.bookmarksDir || '').trim(),
        },
      },
      ...(migrate ? { migrateData: true } : {}),
    };
    setBusy(migrate ? 'migrate' : 'save-storage');
    try {
      const res = await api.put('/api/settings', body);
      if (res.data?.config) {
        const next = res.data.config;
        serverConfigRef.current = next;
        configRef.current = next;
        setConfig(next);
      }
      if (res.data) setDiag(res.data);
      setProbeResult(null);
      setConfirm(null);
      const moved = res.data?.migrated?.moved === true;
      toast.success(
        migrate
          ? moved
            ? '已保存路径并迁移数据'
            : '路径已保存（无需迁移）'
          : '存储路径已保存',
      );
      await refresh();
      await loadGit();
      if (migrate) await reloadSettings();
    } catch (err) {
      toast.error(err?.message || '保存存储路径失败');
    } finally {
      setBusy('');
    }
  }

  function openMigrateConfirm() {
    const dataRoot = String(storageDraft.dataRoot || '').trim();
    if (!dataRoot) {
      toast.error('数据根目录不能为空');
      return;
    }
    const currentRoot = String(config?.storage?.dataRoot || './data').trim();
    if (dataRoot === currentRoot) {
      saveStorageDraft({ migrate: false });
      return;
    }
    setConfirm({ kind: 'migrate-data' });
  }

  /* -------------------------------- Prefs ------------------------------- */

  const prefsDirty = !!config && JSON.stringify(prefsDraft) !== JSON.stringify(prefsFromConfig(config));

  async function savePrefs() {
    if (busy) return;
    if (!String(prefsDraft.gardenTitle || '').trim()) {
      toast.error('数字花园标题不能为空');
      return;
    }
    setBusy('save-prefs');
    try {
      const res = await api.put('/api/settings', {
        config: {
          notes: {
            autosaveDelayMs: Number(prefsDraft.autosaveDelayMs),
            maxKeywords: Number(prefsDraft.maxKeywords),
            enableLocalHistory: !!prefsDraft.enableLocalHistory,
          },
          bookmarks: { pageSize: Number(prefsDraft.pageSize) },
          garden: {
            title: String(prefsDraft.gardenTitle || '').trim(),
            subtitle: String(prefsDraft.gardenSubtitle || '').trim(),
            author: String(prefsDraft.gardenAuthor || '').trim(),
          },
        },
      });
      if (res.data?.config) {
        const next = res.data.config;
        serverConfigRef.current = next;
        configRef.current = next;
        setConfig(next);
      }
      if (res.data) setDiag(res.data);
      toast.success('编辑器偏好已保存');
    } catch (err) {
      toast.error(err?.message || '保存偏好失败');
    } finally {
      setBusy('');
    }
  }

  /* ----------------------------- Maintenance ---------------------------- */

  function handleSyncNotes() {
    run('sync-notes', async () => {
      const res = await api.post('/api/settings/actions', { action: 'sync-notes' });
      const stats = res.data?.stats || {};
      await refresh();
      await reloadSettings();
      toast.success(
        `索引已重建：${stats.notes ?? 0} 篇笔记，新增 ${stats.added ?? 0}，修复 ${stats.repaired ?? 0}`,
      );
    });
  }

  function handleMigrateUploads() {
    run('migrate-uploads', async () => {
      const res = await api.post('/api/settings/actions', { action: 'migrate-uploads' });
      const migrated = res.data?.migrated ?? 0;
      if (migrated > 0) {
        await refresh();
        await reloadSettings();
        toast.success(`已迁移 ${migrated} 个旧 uploads 文件`);
      } else {
        toast.info('没有需要迁移的旧 uploads 文件');
      }
    });
  }

  /* ------------------------------- Backup ------------------------------- */

  async function fetchDownload(url, fallbackName) {
    const res = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) {
      let message = `请求失败（HTTP ${res.status}）`;
      try {
        const data = await res.json();
        if (data?.error) message = data.error;
      } catch {
        /* not JSON */
      }
      throw new Error(message);
    }
    const blob = await res.blob();
    const disposition = res.headers.get('content-disposition') || '';
    const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
    let filename = fallbackName;
    if (match?.[1]) {
      try {
        filename = decodeURIComponent(match[1]);
      } catch {
        filename = match[1];
      }
    }
    downloadBlob(blob, filename);
  }

  function handleExportJson() {
    run('export-json', async () => {
      await fetchDownload('/api/export', `orbit-export-${formatDate(new Date().toISOString())}.json`);
      toast.success('已导出 JSON 备份');
    });
  }

  function handleExportZip() {
    run('export-zip', async () => {
      await fetchDownload('/api/backup/zip', `orbit-backup-${formatDate(new Date().toISOString())}.zip`);
      toast.success('已导出整库 ZIP 快照');
    });
  }

  async function handleJsonPick(event, mode) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        throw new Error('不是有效的 JSON 文件');
      }
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error('备份内容格式不正确');
      }
      const dataPart = payload.data && typeof payload.data === 'object' ? payload.data : payload;
      if (!dataPart.notes && !dataPart.bookmarks && !dataPart.tasks) {
        throw new Error('缺少可识别的数据域（notes / bookmarks / tasks）');
      }
      setConfirm(
        mode === 'restore'
          ? { kind: 'restore-json', payload, filename: file.name }
          : { kind: 'import-json', payload, filename: file.name },
      );
    } catch (err) {
      toast.error(`无法读取 JSON：${err?.message || '解析失败'}`);
    }
  }

  function handleZipPick(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) {
      toast.error('请选择 .zip 格式的整库备份');
      return;
    }
    setConfirm({ kind: 'restore-zip', file });
  }

  async function handleConfirmAction() {
    if (!confirm) return;
    const current = confirm;

    if (current.kind === 'migrate-data') {
      await saveStorageDraft({ migrate: true });
      return;
    }

    if (current.kind === 'clean-history') {
      run('clean-history', async () => {
        const res = await api.del('/api/notes/history');
        const removed = res.data?.dirsRemoved ?? 0;
        setConfirm(null);
        toast.success(`已清理 ${removed} 个历史目录`);
      });
      return;
    }

    if (current.kind === 'import-json') {
      run('import-json', async () => {
        await api.post('/api/import', current.payload);
        setConfirm(null);
        await refresh();
        await reloadSettings();
        await loadGit();
        toast.success('数据已合并导入');
      });
      return;
    }

    if (current.kind === 'restore-json') {
      run('restore-json', async () => {
        await api.post('/api/restore', current.payload);
        setConfirm(null);
        await refresh();
        await reloadSettings();
        await loadGit();
        toast.success('已用 JSON 备份覆盖还原当前数据');
      });
      return;
    }

    if (current.kind === 'restore-zip') {
      run('restore-zip', async () => {
        const form = new FormData();
        form.append('file', current.file, current.file.name);
        const res = await api.post('/api/backup/zip', form);
        const data = res.data || {};
        setConfirm(null);
        setLastRestore({
          restoredAt: data.restoredAt || new Date().toISOString(),
          files: data.files ?? 0,
          rollbackDir: data.rollbackDir || '',
        });
        toast.success(`已从 ZIP 还原 ${data.files ?? 0} 个文件`);
        await refresh();
        await reloadSettings();
        await loadGit();
      });
    }
  }

  /* --------------------------------- Git -------------------------------- */

  function handleInitGit() {
    run('init-git', async () => {
      const res = await api.post('/api/settings/actions', { action: 'init-git' });
      if (res.data?.created) toast.success('已初始化 Git 仓库');
      else toast.info('数据目录已经是 Git 仓库');
      await loadGit();
    });
  }

  function handleGitSync() {
    run('git-sync', async () => {
      const push = !!(git?.hasRemote && pushAfterCommit);
      const res = await api.post('/api/git/sync', { message: gitMessage.trim(), push });
      const data = res.data || {};
      if (data.committed) {
        toast.success(`已提交 ${data.files ?? 0} 个文件${data.sha ? ` · ${String(data.sha).slice(0, 7)}` : ''}`);
        setGitMessage('');
      } else {
        toast.info('没有需要提交的更改');
      }
      if (push) {
        if (data.pushError) toast.error(`提交已保存，但推送失败：${data.pushError}`);
        else if (data.pushed) toast.success('已推送到远程仓库');
      }
      await loadGit();
    });
  }

  /* ------------------------------- Derived ------------------------------ */

  const currentConfig = config || {};
  const themeId = currentConfig.defaultTheme || 'linear-dark';
  const accentId = currentConfig.accentColor || 'theme';
  const fontId = currentConfig.fontStyle || 'sans';
  const density = currentConfig.density || 'comfortable';
  const language = currentConfig.language || 'zh-CN';
  const themePreview = THEME_PREVIEW[themeId] || THEME_PREVIEW[THEMES[0].id];
  const themeBrand = themePreview.brand || 'var(--brand)';
  const writeable = diag?.dataRoot?.writable;
  const counts = diag?.counts || null;
  const pushEnabled = !!(git?.hasRemote && pushAfterCommit);
  const dirtyFiles = (git?.dirtyFiles || []).slice(0, 20);
  const confirmBusyKeys = ['migrate', 'clean-history', 'import-json', 'restore-json', 'restore-zip'];

  let confirmCopy = null;
  if (confirm) {
    if (confirm.kind === 'clean-history') {
      confirmCopy = {
        title: '清理全部本地历史',
        description:
          '将删除所有笔记的 .history/ 滚动快照目录，正文与当前版本不受影响。此操作无法撤销，建议先确认没有需要回看的旧版本。',
        confirmLabel: '清理历史',
        danger: true,
      };
    } else if (confirm.kind === 'migrate-data') {
      confirmCopy = {
        title: '保存并迁移数据',
        description: `将把当前数据目录（${currentConfig.storage?.dataRoot || './data'}）的现有文件复制到新的数据根目录（${storageDraft.dataRoot}），然后保存配置并切换到新目录。目标目录必须为空或尚未存在；原目录会保留作为回退。若笔记或书签目录位于数据根之外，它们的改动不会被复制。`,
        confirmLabel: '迁移并保存',
        danger: false,
      };
    } else if (confirm.kind === 'import-json') {
      confirmCopy = {
        title: '合并导入 JSON 备份',
        description: `将把「${confirm.filename}」合并进当前数据：相同 ID 的笔记、书签、待办等会被备份中的版本覆盖，现有其他数据保留。`,
        confirmLabel: '合并导入',
        danger: false,
      };
    } else if (confirm.kind === 'restore-json') {
      confirmCopy = {
        title: '覆盖还原 JSON 备份',
        description: `将用「${confirm.filename}」完全替换当前的笔记、书签、待办、便利贴、联络人与资源索引，现有数据会被清空且无法撤销。建议先导出一份 JSON 或整库 ZIP 备份。`,
        confirmLabel: '覆盖还原',
        danger: true,
      };
    } else if (confirm.kind === 'restore-zip') {
      confirmCopy = {
        title: '用 ZIP 覆盖还原整库',
        description: `将先校验「${confirm.file.name}」，再替换笔记、附件与索引。原目录将保留为回滚备份，存储路径配置保持不变。`,
        confirmLabel: '覆盖还原',
        danger: true,
      };
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewHeader
        title="系统设置"
        meta={<span className="font-mono text-xs">orbit.config.yaml</span>}
        actions={
          diag?.resolvedPaths?.dataRoot ? (
            <div className="hidden max-w-[360px] items-center gap-1.5 rounded-[6px] border border-border/75 bg-surface/60 px-2.5 py-1 text-xs text-muted-foreground md:flex">
              <HardDrive size={12} className="shrink-0 text-muted-foreground" />
              <span className="truncate font-mono" title={diag.resolvedPaths.dataRoot}>
                {diag.resolvedPaths.dataRoot}
              </span>
            </div>
          ) : null
        }
      />

      <ViewToolbar className="py-1.5">
        <div
          id="settings-tabs"
          role="tablist"
          aria-label="设置分区"
          className="no-scrollbar flex items-center gap-1 overflow-x-auto"
        >
          {SETTINGS_TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => selectSection(tab.id)}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[7px] px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
                  selected
                    ? 'bg-accent text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-border/80'
                    : 'text-muted-foreground hover:bg-accent/55 hover:text-foreground',
                )}
              >
                <Icon size={13} className="shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </ViewToolbar>

      <div className="orbit-scroll min-h-0 flex-1">
        <div className="w-full px-4 py-5 pb-12 sm:px-6">
          {!diag && !loadingSettings ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-destructive/25 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle size={13} /> 未能读取系统诊断信息，外观与偏好仍可正常使用。
              </span>
              <Button variant="outline" size="xs" onClick={() => loadSettings({ silent: false })} disabled={loadingSettings}>
                重新读取
              </Button>
            </div>
          ) : null}

          <div className="space-y-4">
            <div className="min-w-0 space-y-4" data-settings-active={activeSection}>

            {/* 1. Appearance */}
            <Panel
              id="appearance"
              icon={<Palette size={16} />}
              title="外观"
              sub="调整显示密度、主题、强调色、字体与语言。更改立即生效并自动保存。"
            >
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
                  <div>
                    <div className="text-base font-medium">显示密度</div>
                    <p className="mt-1 text-sm text-muted-foreground">同时调整界面字号、控件间距和笔记正文大小。</p>
                  </div>
                  <Segmented
                    ariaLabel="显示密度"
                    value={density}
                    options={[
                      { value: 'compact', label: '紧凑' },
                      { value: 'standard', label: '标准' },
                      { value: 'comfortable', label: '舒适' },
                    ]}
                    onChange={(value) => {
                      if (value !== density) patchAppearance({ density: value });
                    }}
                  />
                </div>
                <div>
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Moon size={12} /> 暗色主题
                    <span className="text-xs font-normal">{DARK_THEMES.length} 套</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                    {DARK_THEMES.map((theme) => (
                      <ThemeCard
                        key={theme.id}
                        theme={theme}
                        active={themeId === theme.id}
                        onSelect={() => handleThemeChange(theme.id)}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Sun size={12} /> 亮色主题
                    <span className="text-xs font-normal">{LIGHT_THEMES.length} 套</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                    {LIGHT_THEMES.map((theme) => (
                      <ThemeCard
                        key={theme.id}
                        theme={theme}
                        active={themeId === theme.id}
                        onSelect={() => handleThemeChange(theme.id)}
                      />
                    ))}
                  </div>
                </div>

                <div className="h-px bg-border/60" />

                <div>
                  <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
                    <div className="text-sm font-medium text-muted-foreground">强调色</div>
                    <div className="text-xs text-muted-foreground">「跟随主题」使用主题自带的品牌色</div>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-3">
                    {ACCENTS.map((accent) => {
                      const active = accentId === accent.id;
                      const swatch =
                        accent.id === 'theme'
                          ? `conic-gradient(from 140deg, ${themeBrand}, var(--sem-teal), var(--sem-amber), var(--sem-rose), var(--sem-violet))`
                          : accent.color;
                      const checkColor =
                        accent.id === 'theme' ? pickTextColorFor(themeBrand) : pickTextColorFor(accent.color || themeBrand);
                      return (
                        <button
                          key={accent.id}
                          type="button"
                          onClick={() => handleAccentChange(accent.id)}
                          aria-pressed={active}
                          aria-label={`强调色：${accent.name}`}
                          title={accent.name}
                          className="group flex min-w-[42px] flex-col items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                        >
                          <span
                            className={cn(
                              'flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform group-hover:scale-105',
                              active ? 'border-brand ring-2 ring-brand/25' : 'border-border',
                            )}
                            style={{ background: swatch }}
                          >
                            {active ? <Check size={13} style={{ color: checkColor }} /> : null}
                          </span>
                          <span className={cn('text-xs', active ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                            {accent.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2.5 flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Type size={12} /> 正文字体
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {FONTS.map((font) => {
                      const active = fontId === font.id;
                      return (
                        <button
                          key={font.id}
                          type="button"
                          onClick={() => handleFontChange(font.id)}
                          aria-pressed={active}
                          className={cn(
                            'min-w-0 rounded-[13px] border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
                            active
                              ? 'border-brand/60 bg-brand/8 shadow-[0_0_0_2px_color-mix(in_srgb,var(--brand)_16%,transparent)]'
                              : 'border-border/70 bg-card/40 hover:border-border hover:bg-muted/40',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-foreground">{font.name}</span>
                            {active ? <CheckCircle2 size={12} className="shrink-0 text-brand" /> : null}
                          </div>
                          <div
                            className="mt-1.5 truncate text-lg leading-snug text-foreground/90"
                            style={{ fontFamily: font.stack }}
                          >
                            留一点空白，给想法生长。
                          </div>
                          <div
                            className="mt-0.5 truncate text-xs text-muted-foreground"
                            style={{ fontFamily: font.stack }}
                          >
                            The quick brown fox · 0123
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border/70 bg-card/40 p-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-md font-medium text-foreground">
                      <Languages size={13} className="text-brand" /> 界面语言
                    </div>
                    <div className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                      写入配置并立即生效；部分界面文案仍为中文。
                    </div>
                  </div>
                  <Segmented
                    value={language}
                    options={[
                      { value: 'zh-CN', label: '简体中文' },
                      { value: 'en-US', label: 'English' },
                    ]}
                    onChange={handleLanguageChange}
                    size="sm"
                    ariaLabel="界面语言"
                  />
                </div>
              </div>
            </Panel>

            {/* 2. Storage */}
            <Panel
              id="storage"
              icon={<Database size={16} />}
              title="数据与存储"
              sub="所有内容都以纯文本与原始文件保存。修改路径后可选择直接保存，或把现有数据复制迁移到新目录。"
            >
              {loadingSettings && !diag ? (
                <div className="flex items-center gap-2 text-md text-muted-foreground">
                  <Spinner size={14} /> 正在读取数据目录诊断…
                </div>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="数据根目录" hint="相对项目根或绝对路径" htmlFor="settings-data-root">
                      <Input
                        id="settings-data-root"
                        value={storageDraft.dataRoot}
                        onChange={(e) => setStorageDraft((prev) => ({ ...prev, dataRoot: e.target.value }))}
                        placeholder="./data"
                        spellCheck={false}
                        autoComplete="off"
                      />
                    </Field>
                    <Field label="笔记目录" hint="留空使用 <数据根>/notes" htmlFor="settings-notes-dir">
                      <Input
                        id="settings-notes-dir"
                        value={storageDraft.notesDir}
                        onChange={(e) => setStorageDraft((prev) => ({ ...prev, notesDir: e.target.value }))}
                        placeholder="（默认）"
                        spellCheck={false}
                        autoComplete="off"
                      />
                    </Field>
                    <Field label="书签目录" hint="留空使用 <数据根>/bookmarks" htmlFor="settings-bookmarks-dir">
                      <Input
                        id="settings-bookmarks-dir"
                        value={storageDraft.bookmarksDir}
                        onChange={(e) => setStorageDraft((prev) => ({ ...prev, bookmarksDir: e.target.value }))}
                        placeholder="（默认）"
                        spellCheck={false}
                        autoComplete="off"
                      />
                    </Field>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={handleProbe} disabled={!!busy}>
                      {busy === 'probe' ? <Spinner size={13} /> : <FolderOpen size={13} />}
                      {busy === 'probe' ? '探测中…' : '路径探针'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => saveStorageDraft({ migrate: false })}
                      disabled={!!busy}
                    >
                      {busy === 'save-storage' ? <Spinner size={13} /> : <CheckCircle2 size={13} />}
                      {busy === 'save-storage' ? '保存中…' : '保存'}
                    </Button>
                    <Button variant="primary" size="sm" onClick={openMigrateConfirm} disabled={!!busy}>
                      {busy === 'migrate' ? <Spinner size={13} /> : <Database size={13} />}
                      {busy === 'migrate' ? '迁移中…' : '保存并迁移'}
                    </Button>
                  </div>

                  {probeResult ? (
                    <div
                      role="status"
                      className={cn(
                        'mt-2.5 flex items-start gap-2 rounded-[11px] border px-3 py-2 text-sm',
                        probeResult.ok
                          ? 'border-success/25 bg-success/10 text-success'
                          : 'border-destructive/25 bg-destructive/10 text-destructive',
                      )}
                    >
                      {probeResult.ok ? (
                        <CheckCircle2 size={13} className="mt-0.5 shrink-0" />
                      ) : (
                        <AlertCircle size={13} className="mt-0.5 shrink-0" />
                      )}
                      <div className="min-w-0 break-all">
                        {probeResult.ok
                          ? `路径可写：${probeResult.path || storageDraft.dataRoot}`
                          : `路径不可写：${probeResult.error || '未知原因'}`}
                      </div>
                    </div>
                  ) : null}

                  <p className="mt-2.5 flex items-start gap-1.5 text-sm leading-relaxed text-muted-foreground">
                    <Info size={12} className="mt-0.5 shrink-0" />
                    更改数据根目录时，「保存」只写入配置，数据不会自动搬家；「保存并迁移」会把现有数据复制到新目录，目标目录必须为空或不存在，原目录会保留。
                  </p>

                  {diag ? (
                    <div className="mt-4 grid gap-3 lg:grid-cols-2">
                      <div className="rounded-[14px] border border-border/70 bg-card/40 p-3">
                        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <FolderOpen size={12} /> 当前解析路径
                        </div>
                        <dl className="space-y-1.5">
                          {[
                            ['数据根目录', diag.resolvedPaths?.dataRoot],
                            ['笔记目录', diag.resolvedPaths?.notesDir],
                            ['书签目录', diag.resolvedPaths?.bookmarksDir],
                            ['配置文件', diag.resolvedPaths?.configFile],
                          ].map(([label, value]) => (
                            <div key={label} className="flex items-start justify-between gap-3 text-xs">
                              <dt className="shrink-0 text-muted-foreground">{label}</dt>
                              <dd className="min-w-0 break-all text-right font-mono text-xs text-foreground/80">
                                {value || '—'}
                              </dd>
                            </div>
                          ))}
                        </dl>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <Badge tone={writeable ? 'success' : 'danger'} dot>
                            {writeable ? '数据目录可写' : '数据目录不可写'}
                          </Badge>
                          <Badge tone="neutral">占用 {formatBytes(diag.dataRoot?.bytes || 0)}</Badge>
                          {diag.dataRoot?.exists === false ? <Badge tone="warning">目录尚未创建</Badge> : null}
                        </div>
                      </div>

                      <div className="rounded-[14px] border border-border/70 bg-card/40 p-3">
                        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <HardDrive size={12} /> 存储与运行环境
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge tone="neutral">storeVersion {diag.storeVersion ?? '—'}</Badge>
                          <Badge tone="neutral">node {diag.node || '—'}</Badge>
                          <Badge tone="neutral">platform {diag.platform || '—'}</Badge>
                        </div>
                        <div className="mt-3 text-xs text-muted-foreground">数据规模</div>
                        {counts ? (
                          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                            {[
                              ['笔记', counts.notes],
                              ['书签', counts.bookmarks],
                              ['待办', counts.tasks],
                              ['便利贴', counts.stickies],
                              ['联络人', counts.contacts],
                              ['资源', counts.assets],
                            ].map(([label, value]) => (
                              <div
                                key={label}
                                className="rounded-[9px] border border-border/60 bg-card/50 px-2 py-1.5 text-center"
                              >
                                <div className="text-xs text-muted-foreground">{label}</div>
                                <div className="text-md font-semibold tabular-nums text-foreground">{value ?? 0}</div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="mt-1.5 text-xs text-muted-foreground">暂时无法读取数据规模。</div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
                      <Info size={12} /> 暂无诊断信息。
                      <button
                        type="button"
                        onClick={() => loadSettings({ silent: false })}
                        className="text-brand hover:underline"
                      >
                        重新读取
                      </button>
                    </div>
                  )}
                </>
              )}
            </Panel>

            {/* 3. Editor preferences */}
            <Panel
              id="editor"
              icon={<SlidersHorizontal size={16} />}
              title="编辑器偏好"
              sub="自动保存节奏、关键词数量、书签分页、本地历史与数字花园展示信息。"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="自动保存延迟" hint="停止编辑后触发保存" htmlFor="pref-autosave">
                  <Select
                    id="pref-autosave"
                    value={prefsDraft.autosaveDelayMs}
                    onChange={(e) => setPrefsDraft((prev) => ({ ...prev, autosaveDelayMs: Number(e.target.value) }))}
                    disabled={busy === 'save-prefs'}
                  >
                    {AUTOSAVE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="关键词数量上限" hint="用于笔记元数据" htmlFor="pref-max-keywords">
                  <Select
                    id="pref-max-keywords"
                    value={prefsDraft.maxKeywords}
                    onChange={(e) => setPrefsDraft((prev) => ({ ...prev, maxKeywords: Number(e.target.value) }))}
                    disabled={busy === 'save-prefs'}
                  >
                    {KEYWORD_OPTIONS.map((value) => (
                      <option key={value} value={value}>
                        {value} 个
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="书签每页数量" hint="20 – 200" htmlFor="pref-page-size">
                  <Select
                    id="pref-page-size"
                    value={prefsDraft.pageSize}
                    onChange={(e) => setPrefsDraft((prev) => ({ ...prev, pageSize: Number(e.target.value) }))}
                    disabled={busy === 'save-prefs'}
                  >
                    {PAGE_SIZE_OPTIONS.map((value) => (
                      <option key={value} value={value}>
                        {value} 条 / 页
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="flex items-center justify-between gap-3 rounded-[12px] border border-border/70 bg-card/40 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-md font-medium text-foreground">
                      <History size={13} className="text-brand" /> 本地滚动版本历史
                    </div>
                    <div className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                      开启后每篇笔记的 .history/ 会保留最近快照
                    </div>
                  </div>
                  <Switch
                    checked={!!prefsDraft.enableLocalHistory}
                    onChange={(value) => setPrefsDraft((prev) => ({ ...prev, enableLocalHistory: value }))}
                    disabled={busy === 'save-prefs'}
                    label="本地滚动版本历史"
                  />
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label="数字花园标题" htmlFor="pref-garden-title">
                  <Input
                    id="pref-garden-title"
                    value={prefsDraft.gardenTitle}
                    onChange={(e) => setPrefsDraft((prev) => ({ ...prev, gardenTitle: e.target.value }))}
                    placeholder="Orbit Garden"
                    maxLength={120}
                  />
                </Field>
                <Field label="作者" htmlFor="pref-garden-author">
                  <Input
                    id="pref-garden-author"
                    value={prefsDraft.gardenAuthor}
                    onChange={(e) => setPrefsDraft((prev) => ({ ...prev, gardenAuthor: e.target.value }))}
                    placeholder="Orbit"
                    maxLength={80}
                  />
                </Field>
                <Field label="数字花园副标题" htmlFor="pref-garden-subtitle" className="sm:col-span-2">
                  <Input
                    id="pref-garden-subtitle"
                    value={prefsDraft.gardenSubtitle}
                    onChange={(e) => setPrefsDraft((prev) => ({ ...prev, gardenSubtitle: e.target.value }))}
                    placeholder="沉淀思考、技术架构与精选资源的个人数字花园"
                    maxLength={240}
                  />
                </Field>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 text-xs text-muted-foreground">
                  {prefsDirty ? '有未保存的偏好修改。' : '偏好与当前配置一致。'}
                </span>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={savePrefs}
                  disabled={!!busy || !prefsDirty || !String(prefsDraft.gardenTitle || '').trim()}
                >
                  {busy === 'save-prefs' ? <Spinner size={13} /> : <CheckCircle2 size={13} />}
                  {busy === 'save-prefs' ? '保存中…' : '保存偏好'}
                </Button>
              </div>

              <div className="mt-6 border-t border-border/70 pt-5">
                <div className="mb-3 flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand/12 text-brand">
                    <Zap size={14} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-foreground">浏览器免安装一键收藏（Bookmarklet）</h3>
                    <p className="text-xs text-muted-foreground">
                      免插件商店，将按钮拖入书签栏即可在任意网页一键打开 /clip 收藏弹窗。
                    </p>
                  </div>
                </div>
                <BookmarkletInstallBox active={activeSection === 'editor'} />
              </div>
            </Panel>

            {/* 4. Maintenance */}
            <Panel
              id="maintenance"
              icon={<Wrench size={16} />}
              title="维护"
              sub="索引重建、历史清理与旧版附件迁移。这些操作不会修改你的笔记正文。"
            >
              <ul className="space-y-2.5">
                <li className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border/70 bg-card/40 p-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-brand/10 text-brand">
                      <RefreshCw size={13} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-md font-medium text-foreground">重建笔记索引</div>
                      <div className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                        以磁盘上的 index.md 为准，补回缺失或经外部工具改动的笔记与目录。
                      </div>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleSyncNotes} disabled={!!busy}>
                    {busy === 'sync-notes' ? <Spinner size={13} /> : <RefreshCw size={13} />}
                    {busy === 'sync-notes' ? '重建中…' : '重建索引'}
                  </Button>
                </li>

                <li className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border/70 bg-card/40 p-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-destructive/10 text-destructive">
                      <History size={13} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-md font-medium text-foreground">清理全部本地历史</div>
                      <div className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                        删除所有笔记的 .history/ 滚动快照目录，不影响正文与当前版本。
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setConfirm({ kind: 'clean-history' })}
                    disabled={!!busy}
                  >
                    <History size={13} /> 清理历史
                  </Button>
                </li>

                <li className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border/70 bg-card/40 p-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-brand/10 text-brand">
                      <Upload size={13} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-md font-medium text-foreground">迁移旧 uploads</div>
                      <div className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                        把旧版 assets/uploads/ 下的文件无损迁入按年月分桶的资料库索引。
                      </div>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleMigrateUploads} disabled={!!busy}>
                    {busy === 'migrate-uploads' ? <Spinner size={13} /> : <Upload size={13} />}
                    {busy === 'migrate-uploads' ? '迁移中…' : '迁移旧 uploads'}
                  </Button>
                </li>

                <li className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border/70 bg-card/40 p-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-brand/10 text-brand">
                      <ImageIcon size={13} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-md font-medium text-foreground">个人资源库</div>
                      <div className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                        管理独立资料与笔记附件、查找反向引用、清理孤儿文件与 WebP 瘦身。
                      </div>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => navigate('assets')}>
                    打开资源库 <ArrowRight size={13} />
                  </Button>
                </li>
              </ul>
            </Panel>

            {/* 5. Backup */}
            <Panel
              id="backup"
              icon={<Archive size={16} />}
              title="备份与灾难恢复"
              sub="JSON 适合迁移与合并，整库 ZIP 适合完整快照。还原操作前请仔细阅读确认提示。"
            >
              <input
                ref={jsonImportInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(event) => handleJsonPick(event, 'import')}
                aria-label="选择要合并导入的 JSON 备份"
              />
              <input
                ref={jsonRestoreInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(event) => handleJsonPick(event, 'restore')}
                aria-label="选择要覆盖还原的 JSON 备份"
              />
              <input
                ref={zipRestoreInputRef}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={handleZipPick}
                aria-label="选择要还原的整库 ZIP 备份"
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col rounded-[14px] border border-border/70 bg-card/40 p-3">
                  <div className="flex items-center gap-2 text-md font-medium text-foreground">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-brand/10 text-brand">
                      <Download size={13} />
                    </span>
                    导出 JSON
                  </div>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">
                    完整数据域与笔记正文的 JSON 快照，适合合并导入或跨版本迁移。
                  </p>
                  <div className="mt-3">
                    <Button variant="outline" size="sm" onClick={handleExportJson} disabled={!!busy}>
                      {busy === 'export-json' ? <Spinner size={13} /> : <Download size={13} />}
                      {busy === 'export-json' ? '导出中…' : '导出 JSON'}
                    </Button>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col rounded-[14px] border border-border/70 bg-card/40 p-3">
                  <div className="flex items-center gap-2 text-md font-medium text-foreground">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-brand/10 text-brand">
                      <FileJson size={13} />
                    </span>
                    导入 JSON
                  </div>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">
                    把 JSON 备份合并进当前数据：相同 ID 的记录覆盖，现有其他内容保留。
                  </p>
                  <div className="mt-3">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => jsonImportInputRef.current?.click()}
                      disabled={!!busy}
                    >
                      <Upload size={13} /> 选择 JSON 文件
                    </Button>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col rounded-[14px] border border-destructive/25 bg-destructive/5 p-3">
                  <div className="flex items-center gap-2 text-md font-medium text-foreground">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-destructive/12 text-destructive">
                      <RotateCcw size={13} />
                    </span>
                    覆盖还原 JSON
                  </div>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">
                    用 JSON 备份完全替换当前笔记、书签、待办等数据。此操作无法撤销。
                  </p>
                  <div className="mt-3">
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => jsonRestoreInputRef.current?.click()}
                      disabled={!!busy}
                    >
                      <RotateCcw size={13} /> 选择 JSON 还原
                    </Button>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col rounded-[14px] border border-border/70 bg-card/40 p-3">
                  <div className="flex items-center gap-2 text-md font-medium text-foreground">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-brand/10 text-brand">
                      <FileArchive size={13} />
                    </span>
                    导出整库 ZIP
                  </div>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">
                    包含笔记、历史与附件。上限为 512 MB（压缩前）、65,535 个文件；超出时请直接备份数据目录。
                  </p>
                  <div className="mt-3">
                    <Button variant="primary" size="sm" onClick={handleExportZip} disabled={!!busy}>
                      {busy === 'export-zip' ? <Spinner size={13} /> : <FileArchive size={13} />}
                      {busy === 'export-zip' ? '打包中…' : '导出整库 ZIP'}
                    </Button>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col rounded-[14px] border border-destructive/25 bg-destructive/5 p-3 sm:col-span-2">
                  <div className="flex items-center gap-2 text-md font-medium text-foreground">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-destructive/12 text-destructive">
                      <Archive size={13} />
                    </span>
                    ZIP 还原
                  </div>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">
                    在临时目录校验并展开备份，成功后替换整库。原目录保留为
                    <span className="mx-1 font-mono text-xs text-foreground/80">&lt;dataRoot&gt;.pre-restore-&lt;时间&gt;</span>
                    回滚备份，方便找回旧数据；存储路径配置保持不变。
                  </p>
                  <div className="mt-3">
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => zipRestoreInputRef.current?.click()}
                      disabled={!!busy}
                    >
                      <Upload size={13} /> 选择 ZIP 还原
                    </Button>
                  </div>
                </div>
              </div>

              {lastRestore ? (
                <div className="mt-3 rounded-[12px] border border-success/25 bg-success/10 p-3 text-xs text-success">
                  <div className="flex items-center gap-1.5 font-medium">
                    <CheckCircle2 size={12} />
                    上次 ZIP 还原：{formatDate(lastRestore.restoredAt, true)} · {lastRestore.files} 个文件
                  </div>
                  {lastRestore.rollbackDir ? (
                    <div className="mt-1 break-all font-mono text-xs opacity-80">
                      回滚备份：{lastRestore.rollbackDir}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </Panel>

            {/* 6. Git */}
            <Panel
              id="git"
              icon={<GitBranch size={16} />}
              title="Git 仓库"
              sub="把数据目录纳入 Git 版本控制，并按需推送到你的私有远程仓库。"
            >
              {gitLoading && !git ? (
                <div className="flex items-center gap-2 text-md text-muted-foreground">
                  <Spinner size={14} /> 正在读取 Git 状态…
                </div>
              ) : !git ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-destructive/25 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle size={13} /> 无法读取 Git 状态，请确认本地服务仍在运行。
                  </span>
                  <Button variant="outline" size="xs" onClick={() => loadGit({ silent: false })}>
                    重试
                  </Button>
                </div>
              ) : !git.isRepo ? (
                <div className="rounded-[14px] border border-border/70 bg-card/40 p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-brand/10 text-brand">
                      <GitBranch size={16} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-md font-medium text-foreground">数据目录还不是 Git 仓库</div>
                      <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
                        初始化后会生成 .gitignore（忽略 .bak、临时文件与本地历史），之后可以通过「同步提交」记录每次备份并推送到远程仓库。
                      </p>
                      <div className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                        <FolderOpen size={12} className="mt-0.5 shrink-0" />
                        <span className="min-w-0 break-all font-mono">{git.root}</span>
                      </div>
                    </div>
                  </div>
                  {git.gitAvailable === false ? (
                    <p className="mt-3 flex items-start gap-1.5 rounded-[10px] border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-warning">
                      <AlertCircle size={12} className="mt-0.5 shrink-0" />
                      未检测到本机 Git 命令，请先安装 Git 后再初始化仓库。
                    </p>
                  ) : null}
                  <div className="mt-3">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleInitGit}
                      disabled={!!busy || git.gitAvailable === false}
                    >
                      {busy === 'init-git' ? <Spinner size={13} /> : <GitBranch size={13} />}
                      {busy === 'init-git' ? '初始化中…' : '初始化 Git 仓库'}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      { label: '分支', value: git.branch || '—', icon: GitBranch },
                      { label: '未提交变更', value: git.dirtyCount ?? 0, icon: FileText },
                      { label: '本地领先', value: git.ahead ?? 0, icon: CloudUpload },
                      { label: '远程落后', value: git.behind ?? 0, icon: Cloud },
                    ].map((tile) => {
                      const Icon = tile.icon;
                      return (
                        <div
                          key={tile.label}
                          className="min-w-0 rounded-[13px] border border-border/70 bg-card/45 p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                            <span className="truncate">{tile.label}</span>
                            <Icon size={12} className="shrink-0" />
                          </div>
                          <div className="mt-1 truncate text-lg font-semibold tabular-nums text-foreground" title={String(tile.value)}>
                            {tile.value}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={git.hasRemote ? 'success' : 'warning'} dot>
                      {git.hasRemote
                        ? `远程仓库：${(git.remotes || []).join(', ') || '已配置'}`
                        : '未配置远程仓库'}
                    </Badge>
                    <Badge tone={git.dirtyCount > 0 ? 'warning' : 'neutral'}>
                      {git.dirtyCount > 0 ? `${git.dirtyCount} 个文件待提交` : '工作区干净'}
                    </Badge>
                  </div>

                  {git.lastCommit ? (
                    <div className="rounded-[13px] border border-border/70 bg-card/40 p-3">
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <GitCommitHorizontal size={12} /> 最近一次提交
                      </div>
                      <div className="mt-1 break-words text-md font-medium text-foreground">
                        {git.lastCommit.subject}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="font-mono">{String(git.lastCommit.hash || '').slice(0, 7)}</span>
                        {git.lastCommit.author ? <span>{git.lastCommit.author}</span> : null}
                        <span>{formatDate(git.lastCommit.date, true)}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-[13px] border border-border/70 bg-card/40 p-3 text-sm text-muted-foreground">
                      仓库里还没有任何提交。填写说明后点击「同步提交」创建第一个版本。
                    </div>
                  )}

                  {git.dirtyCount > 0 && dirtyFiles.length > 0 ? (
                    <details>
                      <summary className="cursor-pointer select-none text-xs text-muted-foreground transition-colors hover:text-foreground">
                        查看变更文件（{git.dirtyCount}）
                      </summary>
                      <ul className="orbit-scroll mt-2 max-h-40 space-y-1 overflow-y-auto rounded-[11px] border border-border/60 bg-card/40 p-2.5 font-mono text-xs text-foreground/80">
                        {dirtyFiles.map((line) => (
                          <li key={line} className="break-all">
                            {line}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}

                  <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                    <FolderOpen size={12} className="mt-0.5 shrink-0" />
                    <span className="min-w-0 break-all font-mono">仓库位置：{git.root}</span>
                  </div>

                  <div className="rounded-[14px] border border-border/70 bg-card/40 p-3">
                    <Label htmlFor="git-sync-message">同步说明</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        id="git-sync-message"
                        value={gitMessage}
                        onChange={(e) => setGitMessage(e.target.value)}
                        placeholder="例如：备份本周写作进度（可选）"
                        className="min-w-[150px] flex-1"
                        maxLength={200}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleGitSync();
                        }}
                      />
                      <Button variant="primary" size="sm" onClick={handleGitSync} disabled={!!busy}>
                        {busy === 'git-sync' ? <Spinner size={13} /> : <CloudUpload size={13} />}
                        {busy === 'git-sync' ? '同步中…' : '同步提交'}
                      </Button>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={pushEnabled}
                          onChange={(value) => setPushAfterCommit(value)}
                          disabled={!git.hasRemote || !!busy}
                          label="提交后推送到远程"
                          size="sm"
                        />
                        <span className="text-sm text-muted-foreground">提交后推送到远程</span>
                      </div>
                      {!git.hasRemote ? (
                        <span className="text-xs text-muted-foreground">
                          未配置远程仓库，只做本地提交
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      同步会先刷盘并执行 git add -A、git commit。若推送失败，本地提交仍会保留，失败原因会单独提示。
                    </p>
                  </div>
                </div>
              )}
            </Panel>
          </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => {
          if (!confirmBusyKeys.includes(busy)) setConfirm(null);
        }}
        onConfirm={handleConfirmAction}
        title={confirmCopy?.title || '确认操作'}
        description={confirmCopy?.description || ''}
        confirmLabel={confirmCopy?.confirmLabel || '确认'}
        danger={!!confirmCopy?.danger}
        busy={confirmBusyKeys.includes(busy)}
      />
    </div>
  );
}
