'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { apiGetCached } from '@/lib/api.js';
import { applyWorkbenchAppearance, themeById } from '@/lib/themes.js';
import { t as translate } from '@/lib/i18n.js';

const WorkbenchContext = createContext(null);
const modKey = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

export const VIEW_IDS = [
  'focus',
  'notes',
  'tasks',
  'bookmarks',
  'stickies',
  'graph',
  'contacts',
  'assets',
  'insights',
  'settings',
];

function readHashView() {
  if (typeof window === 'undefined') return 'focus';
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return VIEW_IDS.includes(hash) ? hash : 'focus';
}

export function WorkbenchProvider({ children }) {
  const [data, setData] = useState(null);
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState(() => readHashView());
  const [nav, setNav] = useState({});
  const [searchOpen, setSearchOpen] = useState(false);
  const [tagFilter, setTagFilter] = useState(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [liveSyncStatus, setLiveSyncStatus] = useState('connecting');
  const [externalSync, setExternalSync] = useState({ seq: 0, at: null, source: '', stats: null });
  const dataRef = useRef(null);
  const viewRef = useRef(typeof window !== 'undefined' ? readHashView() : 'focus');
  const loadingRef = useRef(false);
  const sseTimerRef = useRef(null);
  const lastFocusSyncRef = useRef(0);
  const navNonceRef = useRef(0);

  const applyIncomingData = useCallback((next) => {
    setData(next);
    dataRef.current = next;
    setError('');
  }, []);

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (loadingRef.current) return;
      loadingRef.current = true;
      if (!silent) setLoading(true);
      try {
        const res = await apiGetCached('/api/workbench?full=1&compact=1');
        if (res?.data) applyIncomingData(res.data);
        if (!silent) setError('');
      } catch (err) {
        if (!silent) setError(err?.message || '加载工作台数据失败');
      } finally {
        loadingRef.current = false;
        setLoading(false);
      }
    },
    [applyIncomingData],
  );

  const refresh = useCallback(
    async ({ silent = true } = {}) => {
      try {
        const res = await apiGetCached('/api/workbench?full=1&compact=1');
        if (res?.data) applyIncomingData(res.data);
        return res?.data;
      } catch (err) {
        if (!silent) toast.error(err?.message || '刷新失败');
        return null;
      }
    },
    [applyIncomingData],
  );

  const applyNoteSave = useCallback(({ note, storeVersion, refreshRequired }) => {
    const current = dataRef.current;
    const index = current?.notes.findIndex((item) => item.id === note.id) ?? -1;
    if (refreshRequired || index < 0 || current.storeVersion + 1 !== storeVersion) {
      return refresh();
    }
    const notes = current.notes.slice();
    notes[index] = { ...notes[index], ...note };
    applyIncomingData({ ...current, notes, storeVersion });
  }, [applyIncomingData, refresh]);

  // Initial load + hash view restore
  useEffect(() => {
    const initial = readHashView();
    if (initial !== viewRef.current) {
      viewRef.current = initial;
      setView(initial);
    }
    load();
  }, [load]);

  useEffect(() => {
    if (view !== 'insights' || !data) {
      setInsights(null);
      return;
    }
    const controller = new AbortController();
    apiGetCached('/api/workbench?insights=1', { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setInsights(res.data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setInsights({ error: err.message });
      });
    return () => controller.abort();
  }, [view, data]);

  // Persist view in location.hash without adding history spam
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const desired = `#${view}`;
    if (window.location.hash !== desired) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${desired}`);
    }
  }, [view]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onHash = () => {
      const next = readHashView();
      if (next !== viewRef.current) {
        viewRef.current = next;
        setView(next);
        setNav({});
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((name, params = {}) => {
    if (!VIEW_IDS.includes(name)) return;
    navNonceRef.current += 1;
    viewRef.current = name;
    setView(name);
    setNav({ ...params, _nonce: navNonceRef.current });
    setSearchOpen(false);
    setMobileNavOpen(false);
    if (name !== 'notes') setTagFilter(null);
  }, []);

  const openNote = useCallback(
    (noteId, extra = {}) => {
      navigate('notes', { noteId, ...extra });
    },
    [navigate],
  );

  useEffect(() => {
    if (data?.config) applyWorkbenchAppearance(data.config);
  }, [data?.config]);

  // Server-Sent Events: absorb external / AI writes without manual refresh.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return undefined;
    let source;
    let retryTimer;
    let closed = false;
    const connect = () => {
      if (closed) return;
      try {
        source = new EventSource('/api/events');
      } catch {
        setLiveSyncStatus('reconnecting');
        return;
      }
      source.onopen = () => {
        setLiveSyncStatus('connected');
      };
      source.addEventListener('connected', () => {
        setLiveSyncStatus('connected');
      });
      source.addEventListener('notes-synced', (evt) => {
        setLiveSyncStatus('connected');
        let payload = null;
        try {
          payload = evt?.data ? JSON.parse(evt.data) : null;
        } catch {
          payload = null;
        }
        setExternalSync((prev) => ({
          seq: prev.seq + 1,
          at: payload?.at || new Date().toISOString(),
          source: payload?.source || 'external',
          stats: payload?.stats || null,
        }));
        if (sseTimerRef.current) clearTimeout(sseTimerRef.current);
        sseTimerRef.current = setTimeout(() => {
          refresh({ silent: true });
        }, 180);
      });
      source.onerror = () => {
        setLiveSyncStatus('reconnecting');
        // Let the browser retry; recreate only when the connection is fully closed.
        if (source && source.readyState === 2) {
          retryTimer = setTimeout(connect, 4000);
        }
      };
    };
    connect();
    const triggerVisibilitySync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastFocusSyncRef.current < 3000) return;
      lastFocusSyncRef.current = now;
      refresh({ silent: true });
      try {
        window.dispatchEvent(new CustomEvent('orbit:visibility-sync'));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('focus', triggerVisibilitySync);
    document.addEventListener('visibilitychange', triggerVisibilitySync);
    return () => {
      closed = true;
      window.removeEventListener('focus', triggerVisibilitySync);
      document.removeEventListener('visibilitychange', triggerVisibilitySync);
      if (sseTimerRef.current) clearTimeout(sseTimerRef.current);
      if (retryTimer) clearTimeout(retryTimer);
      try {
        source?.close();
      } catch {
        /* ignore */
      }
    };
  }, [refresh]);

  const setConfig = useCallback((nextConfig) => {
    setData((prev) => {
      if (!prev) return prev;
      const merged = { ...prev, config: nextConfig };
      dataRef.current = merged;
      return merged;
    });
  }, []);

  const language = data?.config?.language || 'zh-CN';
  const themeFamily = useMemo(() => themeById(data?.config?.defaultTheme).family, [data?.config?.defaultTheme]);
  const t = useCallback((key) => translate(language, key), [language]);

  const value = useMemo(() => {
    const notes = data?.notes || [];
    const folders = data?.noteFolders || [];
    const bookmarks = data?.bookmarks || [];
    const groups = data?.bookmarkGroups || [];
    const tasks = data?.tasks || [];
    const lists = data?.taskLists || [];
    const stickies = data?.stickies || [];
    const contacts = data?.contacts || [];
    return {
      modKey,
      data,
      loading,
      error,
      config: data?.config || null,
      load,
      refresh,
      applyNoteSave,
      setConfig,
      view,
      nav,
      navigate,
      openNote,
      searchOpen,
      setSearchOpen,
      tagFilter,
      setTagFilter,
      mobileNavOpen,
      setMobileNavOpen,
      language,
      t,
      themeFamily,
      notes,
      folders,
      bookmarks,
      groups,
      tasks,
      lists,
      stickies,
      contacts,
      assetsMeta: data?.assetsMeta || [],
      insights,
      storeVersion: data?.storeVersion || 0,
      liveSyncStatus,
      externalSync,
      toast,
    };
  }, [
    data,
    insights,
    loading,
    error,
    load,
    refresh,
    applyNoteSave,
    setConfig,
    view,
    nav,
    navigate,
    openNote,
    searchOpen,
    tagFilter,
    mobileNavOpen,
    language,
    t,
    themeFamily,
    liveSyncStatus,
    externalSync,
  ]);

  return (
    <WorkbenchContext.Provider value={value}>
      {children}
      <Toaster
        position="bottom-right"
        theme={themeFamily === 'light' ? 'light' : 'dark'}
        offset={18}
        gap={8}
        toastOptions={{
          style: {
            background: 'var(--surface-elevated)',
            color: 'var(--foreground)',
            border: '1px solid var(--border)',
            borderRadius: '14px',
            fontSize: 'var(--ui-label)',
            boxShadow: '0 22px 60px -22px var(--shadow-color)',
          },
          className: 'orbit-toast',
        }}
      />
    </WorkbenchContext.Provider>
  );
}

export function useWorkbench() {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) throw new Error('useWorkbench 必须在 WorkbenchProvider 内使用');
  return ctx;
}

export { WorkbenchContext };
