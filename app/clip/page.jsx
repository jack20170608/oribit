'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  Check,
  CheckCircle2,
  Folder,
  Pin,
  Search,
  Sparkles,
} from 'lucide-react';
import { Button, Spinner } from '@/components/ui/index.js';
import { api, buildTree } from '@/lib/api.js';
import { cn } from '@/lib/utils.js';

function parseHttpUrl(raw) {
  let value = String(raw ?? '').trim();
  if (!value) {
    return { error: '没有找到要收藏的链接地址。请回到网页，点击书签栏里的 Bookmarklet 重新打开本页。' };
  }
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) value = `https://${value}`;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { error: '链接格式不正确，无法收藏。请回到网页重新点击 Bookmarklet。' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { error: '仅支持收藏 http / https 网页链接。' };
  }
  return { url: parsed.toString() };
}

function splitTags(raw) {
  const seen = new Set();
  const out = [];
  for (const part of String(raw || '').split(/[,，]+/)) {
    const t = part.trim().replace(/^#/, '');
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t.slice(0, 40));
  }
  return out;
}

function OrbitRing({ size = 20 }) {
  return (
    <span
      className="orbit-brand-mark relative inline-flex shrink-0 items-center justify-center text-brand"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
        <defs>
          <linearGradient id="clip-orbit-grad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--brand)" />
            <stop offset="1" stopColor="var(--brand-hover)" stopOpacity="0.72" />
          </linearGradient>
        </defs>
        <circle cx="20" cy="20" r="5.2" fill="url(#clip-orbit-grad)" />
        <ellipse cx="20" cy="20" rx="17" ry="7.6" stroke="url(#clip-orbit-grad)" strokeWidth="1.7" transform="rotate(-28 20 20)" />
        <ellipse cx="20" cy="20" rx="17" ry="7.6" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.2" transform="rotate(42 20 20)" />
        <circle cx="34.5" cy="11.5" r="1.9" fill="var(--brand)" />
      </svg>
    </span>
  );
}

function flattenTree(nodes, depth = 0, parentLabel = '') {
  const out = [];
  for (const node of nodes || []) {
    const name = node.name || '未命名分组';
    const pathLabel = parentLabel ? `${parentLabel} / ${name}` : name;
    out.push({ id: node.id, name, pathLabel, depth });
    if (node.children?.length) out.push(...flattenTree(node.children, depth + 1, pathLabel));
  }
  return out;
}

function ClipFrame({ children }) {
  return (
    <div className="orbit-shell orbit-ambient flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border bg-surface px-3.5">
        <OrbitRing size={20} />
        <span className="min-w-0 truncate text-md font-semibold tracking-tight text-foreground">
          Orbit Quick Clipper
        </span>
        <a
          href="/#bookmarks"
          target="_blank"
          rel="noreferrer"
          className="ml-auto inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          书签库 <ArrowUpRight size={11} aria-hidden="true" />
        </a>
      </header>
      {children}
    </div>
  );
}

function ClipLoading() {
  return (
    <ClipFrame>
      <div className="flex flex-1 items-center justify-center gap-2 text-md text-muted-foreground">
        <Spinner size={16} /> 正在打开 Quick Clipper…
      </div>
    </ClipFrame>
  );
}

function ClipClient() {
  const searchParams = useSearchParams();
  const initialUrl = searchParams.get('url') || '';
  const initialTitle = searchParams.get('title') || '';
  const initialNote = searchParams.get('note') || '';

  const [url, setUrl] = useState(initialUrl);
  const [title, setTitle] = useState(initialTitle);
  const [tags, setTags] = useState('');
  const [note, setNote] = useState(initialNote);
  const [groups, setGroups] = useState([]);
  const [groupSearch, setGroupSearch] = useState('');
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [pinned, setPinned] = useState(false);
  const [phase, setPhase] = useState('form'); // form | saving | saved
  const [error, setError] = useState('');
  const [savedBookmark, setSavedBookmark] = useState(null);
  const [duplicate, setDuplicate] = useState(null);
  const [checking, setChecking] = useState(false);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const titleRef = useRef(null);
  const submittedRef = useRef(false);
  const paramsKeyRef = useRef(`${initialUrl}\u0001${initialTitle}\u0001${initialNote}`);

  useEffect(() => {
    document.title = '收藏到 Orbit';
    setIsMac(typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || ''));
  }, []);

  // Reset form cleanly when the named popup window ('orbit_clip') is reused with new query params.
  useEffect(() => {
    const key = `${initialUrl}\u0001${initialTitle}\u0001${initialNote}`;
    if (key === paramsKeyRef.current) return;
    paramsKeyRef.current = key;
    setUrl(initialUrl);
    setTitle(initialTitle);
    setNote(initialNote);
    setTags('');
    setSelectedGroups([]);
    setPinned(false);
    setError('');
    setDuplicate(null);
    setSavedBookmark(null);
    submittedRef.current = false;
    setPhase('form');
    setTimeout(() => titleRef.current?.focus(), 60);
  }, [initialUrl, initialTitle, initialNote]);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/api/groups')
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.data?.groups) ? res.data.groups : [];
        setGroups(flattenTree(buildTree(list)));
      })
      .catch(() => {
        if (!cancelled) setGroups([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-focus the title (after search-params are hydrated).
  useEffect(() => {
    const timer = setTimeout(() => titleRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, []);

  // Live duplicate check: 200ms debounce on a valid http(s) URL.
  useEffect(() => {
    const parsed = parseHttpUrl(url);
    if (!String(url || '').trim() || parsed.error) {
      setDuplicate(null);
      setChecking(false);
      return undefined;
    }
    let cancelled = false;
    setChecking(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.get(`/api/bookmarks/duplicates?checkUrl=${encodeURIComponent(parsed.url)}`);
        if (!cancelled) setDuplicate(res?.data?.bookmark || null);
      } catch {
        if (!cancelled) setDuplicate(null);
      } finally {
        if (!cancelled) setChecking(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [url]);

  const groupsById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    return groups.filter((g) => !q || g.pathLabel.toLowerCase().includes(q) || g.name.toLowerCase().includes(q)).slice(0, 60);
  }, [groups, groupSearch]);

  const toggleGroup = (id) => {
    setSelectedGroups((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const duplicateGroupLabels = useMemo(() => {
    if (!duplicate) return [];
    const ids = Array.from(
      new Set([
        ...(Array.isArray(duplicate.groupIds) ? duplicate.groupIds : []),
        ...(duplicate.groupId ? [duplicate.groupId] : []),
      ]),
    );
    return ids.map((id) => groupsById.get(id)?.pathLabel || '未命名分组');
  }, [duplicate, groupsById]);

  const fetchMeta = useCallback(async () => {
    if (fetchingMeta) return;
    const parsed = parseHttpUrl(url);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setError('');
    setFetchingMeta(true);
    try {
      const res = await api.post('/api/bookmarks/metadata', { url: parsed.url });
      const d = res?.data || {};
      if (d.url) setUrl(d.url);
      if (d.title) setTitle(d.title);
      if (d.description && !note.trim()) setNote(String(d.description).slice(0, 400));
    } catch (err) {
      setError(err?.message || '抓取网页标题失败，请手动输入。');
    } finally {
      setFetchingMeta(false);
    }
  }, [fetchingMeta, note, url]);

  const submit = useCallback(async () => {
    if (submittedRef.current) return;
    if (phase === 'saved') return;
    const parsed = parseHttpUrl(url);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setError('');
    setPhase('saving');
    submittedRef.current = true;
    try {
      const res = await api.post('/api/bookmarks', {
        url: parsed.url,
        title: title.trim(),
        note: note.trim(),
        groupIds: selectedGroups,
        tags: splitTags(tags),
        pinned,
      });
      setSavedBookmark(res?.data?.bookmark || null);
      setPhase('saved');
    } catch (err) {
      submittedRef.current = false;
      setError(err?.message || '收藏失败，请确认 Orbit 本地服务正在运行后重试。');
      setPhase('form');
    }
  }, [note, phase, pinned, selectedGroups, tags, title, url]);

  const cancel = useCallback(() => {
    if (window.opener || window.history.length <= 2) window.close();
    else window.location.href = '/#bookmarks';
  }, []);

  // ⌘/Ctrl + Enter submits from anywhere; Esc closes when idle.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        void submit();
        return;
      }
      if (e.key === 'Escape' && phase === 'form') {
        e.preventDefault();
        cancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancel, phase, submit]);

  // Auto-close the popup 950ms after a successful save when it has an opener.
  useEffect(() => {
    if (phase !== 'saved') return undefined;
    const timer = setTimeout(() => {
      if (window.opener || window.history.length <= 2) window.close();
    }, 950);
    return () => clearTimeout(timer);
  }, [phase]);

  const closeNow = () => {
    window.close();
    setTimeout(() => {
      if (!window.closed) window.location.href = '/#bookmarks';
    }, 120);
  };

  if (phase === 'saved') {
    const savedTitle = savedBookmark?.title || title || savedBookmark?.url || url;
    const savedUrl = savedBookmark?.url || url;
    return (
      <ClipFrame>
        <div className="flex min-h-0 flex-1 items-center justify-center px-4">
          <section className="w-full rounded-xl border border-success/35 bg-success/10 px-5 py-7 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-success/30 bg-card/90 text-success">
              <CheckCircle2 size={24} />
            </div>
            <h1 className="mt-3 text-lg font-semibold tracking-tight text-foreground">已成功收藏到 Orbit!</h1>
            <p className="mt-1.5 line-clamp-2 break-words text-md font-medium leading-relaxed text-foreground/90">{savedTitle}</p>
            {savedUrl ? (
              <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{savedUrl}</p>
            ) : null}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <Button variant="outline" size="sm" onClick={closeNow}>
                关闭窗口
              </Button>
              <a
                href="/#bookmarks"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-brand px-3 text-sm font-medium text-brand-foreground transition-colors hover:bg-brand-hover"
              >
                <Bookmark size={13} /> 打开书签库
              </a>
            </div>
          </section>
        </div>
      </ClipFrame>
    );
  }

  const shortcutLabel = isMac ? '⌘+Enter' : 'Ctrl+Enter';
  const hasValidUrl = !!String(url || '').trim() && !parseHttpUrl(url).error;

  return (
    <ClipFrame>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="orbit-scroll min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5">
          {duplicate ? (
            <div
              role="alert"
              className="mb-2.5 rounded-[10px] border border-warning/35 bg-warning/10 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-warning">
                  <AlertTriangle size={12} className="shrink-0" /> 该网址已在你的书签库中
                </span>
                <a
                  href="/#bookmarks"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-0.5 font-medium text-warning underline-offset-2 hover:underline"
                >
                  查看 <ArrowUpRight size={10} />
                </a>
              </div>
              <div className="mt-1 break-words">
                已有标题：{duplicate.title || '未命名'}
                <span className="mx-1 opacity-50">·</span>
                分组：{duplicateGroupLabels.length > 0 ? duplicateGroupLabels.join('、') : '未分组'}
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            <label className="block">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">网址（URL）</span>
                {checking ? (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Spinner size={10} /> 检查重复…
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5">
                <div className="relative min-w-0 flex-1">
                  <GlobeIcon />
                  <input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://…"
                    aria-label="网址（URL）"
                    spellCheck={false}
                    className="h-8 w-full rounded-[9px] border border-border bg-card/70 pl-7 pr-2.5 font-mono text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-brand/60 focus:ring-2 focus:ring-brand/15"
                  />
                </div>
                <button
                  type="button"
                  onClick={fetchMeta}
                  disabled={!hasValidUrl || fetchingMeta}
                  title="自动抓取网页标题与简介"
                  aria-label="自动抓取网页标题"
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[9px] border border-border bg-card/70 px-2 text-xs font-medium text-muted-foreground transition-colors hover:border-brand/40 hover:text-foreground disabled:pointer-events-none disabled:opacity-45"
                >
                  {fetchingMeta ? <Spinner size={11} /> : <Sparkles size={11} />}
                  <span className="hidden sm:inline">抓取</span>
                </button>
              </div>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">标题</span>
              <input
                ref={titleRef}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="网页标题…"
                aria-label="标题"
                className="h-8 w-full rounded-[9px] border border-border bg-card/70 px-2.5 text-sm font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-brand/60 focus:ring-2 focus:ring-brand/15"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">全局标签（逗号分隔）</span>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="devops, docs, reading"
                aria-label="全局标签（逗号分隔）"
                className="h-8 w-full rounded-[9px] border border-border bg-card/70 px-2.5 font-mono text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-brand/60 focus:ring-2 focus:ring-brand/15"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">摘录 / 备注（可选）</span>
                {note.length > 0 ? (
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">{note.length}/400</span>
                ) : null}
              </div>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="网页选中的前 400 字会自动填在这里…"
                aria-label="摘录 / 备注（可选）"
                className="orbit-scroll w-full resize-none rounded-[9px] border border-border bg-card/70 px-2.5 py-1.5 text-sm leading-snug text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-brand/60 focus:ring-2 focus:ring-brand/15"
              />
            </label>
          </div>

          <div className="mt-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex min-w-0 items-center gap-1 text-xs font-medium text-muted-foreground">
                <Folder size={11} className="shrink-0" /> 选择分组
                {selectedGroups.length > 0 ? <span className="text-brand">（已选 {selectedGroups.length}）</span> : null}
              </span>
              <button
                type="button"
                onClick={() => setPinned((v) => !v)}
                aria-pressed={pinned}
                title="常用置顶"
                className={cn(
                  'inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-xs font-medium transition-colors',
                  pinned ? 'border-brand/40 bg-brand/15 text-brand' : 'border-border text-muted-foreground hover:text-foreground',
                )}
              >
                <Pin size={11} className={pinned ? 'fill-current' : ''} /> 常用置顶
              </button>
            </div>
            <div className="relative mt-1.5">
              <Search size={11} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                value={groupSearch}
                onChange={(e) => setGroupSearch(e.target.value)}
                placeholder="筛选分组…"
                aria-label="筛选分组"
                className="h-7 w-full rounded-[8px] border border-border bg-card/60 pl-6 pr-2 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-brand/60"
              />
            </div>
            <div className="orbit-scroll mt-1.5 max-h-32 overflow-y-auto rounded-[9px] border border-border/80 bg-card/50 p-1.5">
              {groups.length === 0 ? (
                <p className="px-1.5 py-2.5 text-center text-xs text-muted-foreground">还没有分组，保存后可以在书签工作区继续整理</p>
              ) : filteredGroups.length === 0 ? (
                <p className="px-1.5 py-2.5 text-center text-xs text-muted-foreground">没有匹配的分组</p>
              ) : (
                <div className="grid grid-cols-2 gap-1">
                  {filteredGroups.map((group) => {
                    const selected = selectedGroups.includes(group.id);
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() => toggleGroup(group.id)}
                        aria-pressed={selected}
                        title={group.pathLabel}
                        className={cn(
                          'flex h-7 min-w-0 items-center gap-1.5 rounded-md border px-2 text-left text-xs transition-colors',
                          selected
                            ? 'border-brand/35 bg-brand/15 font-medium text-brand'
                            : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
                        )}
                      >
                        <Folder size={11} className="shrink-0" />
                        <span className="min-w-0 flex-1 truncate">{group.pathLabel}</span>
                        {selected ? <Check size={11} className="shrink-0" /> : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {error ? (
            <div
              role="alert"
              className="mt-2.5 rounded-[9px] border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs leading-relaxed text-destructive"
            >
              {error}
            </div>
          ) : null}
        </div>

        <div className="flex h-12 shrink-0 items-center gap-2 border-t border-border bg-surface px-3.5">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <kbd className="kbd-cap">{shortcutLabel}</kbd> 快速保存
          </span>
          <span className="min-w-0 flex-1" />
          <Button variant="ghost" size="sm" type="button" onClick={cancel} disabled={phase === 'saving'}>
            取消
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={phase === 'saving'}>
            {phase === 'saving' ? <Spinner size={13} /> : <Bookmark size={13} />}
            {phase === 'saving' ? '保存中…' : '收藏到 Orbit'}
          </Button>
        </div>
      </form>
    </ClipFrame>
  );
}

function GlobeIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      aria-hidden="true"
      className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground"
    >
      <circle cx="8" cy="8" r="6" />
      <path d="M2 8h12M8 2c1.8 1.8 2.6 3.8 2.6 6S9.8 12.2 8 14c-1.8-1.8-2.6-3.8-2.6-6S6.2 3.8 8 2Z" />
    </svg>
  );
}

export default function ClipPage() {
  return (
    <Suspense fallback={<ClipLoading />}>
      <ClipClient />
    </Suspense>
  );
}
