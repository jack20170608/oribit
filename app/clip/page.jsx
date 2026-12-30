'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  FileText,
  Globe,
  Link2,
  RefreshCw,
} from 'lucide-react';
import { Button, Spinner } from '@/components/ui/index.js';
import { api } from '@/lib/api.js';

const PRIMARY_LINK =
  'inline-flex h-9 w-full items-center justify-center gap-2 rounded-[11px] border border-transparent bg-brand px-3.5 text-[13px] font-medium text-brand-foreground shadow-[0_8px_24px_-10px_color-mix(in_srgb,var(--brand)_70%,transparent)] transition-colors hover:bg-brand-hover sm:w-auto';
const OUTLINE_LINK =
  'inline-flex h-9 w-full items-center justify-center gap-2 rounded-[11px] border border-border bg-transparent px-3.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted sm:w-auto';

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

function OrbitRing({ size = 36 }) {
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
        <ellipse
          className="orbit-ring-a"
          cx="20"
          cy="20"
          rx="17"
          ry="7.6"
          stroke="url(#clip-orbit-grad)"
          strokeWidth="1.7"
          transform="rotate(-28 20 20)"
        />
        <ellipse
          cx="20"
          cy="20"
          rx="17"
          ry="7.6"
          stroke="currentColor"
          strokeOpacity="0.28"
          strokeWidth="1.2"
          transform="rotate(42 20 20)"
        />
        <circle cx="34.5" cy="11.5" r="1.9" fill="var(--brand)" />
      </svg>
    </span>
  );
}

export default function ClipPage() {
  const [rawUrl, setRawUrl] = useState('');
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState('');
  const [host, setHost] = useState('');
  const [phase, setPhase] = useState('loading'); // loading | saved | error
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState('');
  const [bookmark, setBookmark] = useState(null);
  const [clip, setClip] = useState('idle'); // idle | running | done
  const [clipError, setClipError] = useState('');
  const [note, setNote] = useState(null);
  const startedRef = useRef(false);

  const save = useCallback(async (url, pageTitle) => {
    setPhase('loading');
    setError('');
    try {
      const res = await api.post('/api/bookmarks', {
        url,
        title: pageTitle || undefined,
        source: 'bookmarklet',
      });
      setBookmark(res.data?.bookmark || null);
      setPhase('saved');
    } catch (err) {
      setError(err?.message || '无法保存书签，请确认 Orbit 本地服务正在运行后重试。');
      setPhase('error');
    }
  }, []);

  // Auto-save exactly once (StrictMode runs effects twice in development).
  useEffect(() => {
    if (typeof document !== 'undefined') document.title = '收藏到 Orbit';
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const nextUrl = params.get('url') || '';
    const nextTitle = (params.get('title') || '').trim();
    setRawUrl(nextUrl);
    setTitle(nextTitle);

    const parsed = parseHttpUrl(nextUrl);
    if (parsed.error) {
      setInvalid(true);
      setError(parsed.error);
      setPhase('error');
      return;
    }
    setTarget(parsed.url);
    try {
      setHost(new URL(parsed.url).hostname.replace(/^www\./i, ''));
    } catch {
      setHost('');
    }
    if (startedRef.current) return;
    startedRef.current = true;
    save(parsed.url, nextTitle);
  }, [save]);

  const retrySave = () => {
    if (!target) return;
    save(target, title);
  };

  const clipToNote = async () => {
    if (!target || clip === 'running') return;
    setClip('running');
    setClipError('');
    try {
      const res = await api.post('/api/bookmarks/clip-note', { url: target, title: title || undefined });
      setNote(res.data?.note || null);
      setClip('done');
    } catch (err) {
      setClip('idle');
      setClipError(err?.message || '剪藏失败，请确认网页可以公开访问后重试。');
    }
  };

  const displayTitle = bookmark?.title || title || host || '未命名网页';
  const displayUrl = bookmark?.url || target || rawUrl || '未提供链接';
  const savedState = phase === 'saved';

  return (
    <div className="orbit-scroll orbit-ambient relative h-dvh w-full overflow-x-hidden bg-background">
      <div className="orbit-noise pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative flex min-h-full w-full items-center justify-center px-3 py-8 sm:px-5 sm:py-12">
        <div className="w-full max-w-[540px]">
          <div className="mb-5 flex items-center justify-center gap-2.5">
            <OrbitRing size={34} />
            <div className="leading-tight">
              <div className="text-[16px] font-semibold tracking-tight text-foreground">Orbit</div>
              <div className="text-[9.5px] font-medium uppercase tracking-[0.16em] text-muted-foreground/60">
                Local-first workspace
              </div>
            </div>
          </div>

          <section
            className="orbit-panel relative overflow-hidden p-5 shadow-[0_30px_80px_-40px_var(--shadow-color)] sm:p-7"
            aria-live="polite"
            aria-busy={phase === 'loading' || clip === 'running'}
          >
            <div
              className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full opacity-30 blur-3xl"
              style={{ background: 'radial-gradient(circle, var(--brand), transparent 68%)' }}
              aria-hidden="true"
            />

            <div className="relative flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/70">
                <Bookmark size={12} className="text-brand" /> Bookmarklet
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/60 px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" /> 本地收藏
              </span>
            </div>

            <h1 className="relative mt-4 text-balance text-[22px] font-semibold leading-tight tracking-tight text-foreground sm:text-[26px]">
              收藏到 Orbit
            </h1>
            <p className="relative mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
              把当前网页收进你的本地书签库，数据只保存在这台设备上。
            </p>

            {/* Page preview */}
            <div className="relative mt-5 flex items-start gap-3 rounded-[14px] border border-border/70 bg-card/50 p-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-brand/12 text-brand">
                <Globe size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 break-words text-[13px] font-semibold leading-snug text-foreground">
                  {displayTitle}
                </div>
                <div className="mt-1 flex min-w-0 items-center gap-1 text-[10.5px] text-muted-foreground">
                  <Link2 size={10} className="shrink-0" />
                  <span className="truncate" title={displayUrl}>
                    {displayUrl}
                  </span>
                </div>
              </div>
            </div>

            <div className="relative mt-4 space-y-3">
              {/* Loading */}
              {phase === 'loading' ? (
                <div className="flex flex-col items-center gap-2 rounded-[14px] border border-border/70 bg-background/30 px-4 py-6 text-center">
                  <Spinner size={20} />
                  <div className="text-[12.5px] font-medium text-foreground">正在收藏到 Orbit…</div>
                  <p className="max-w-xs text-[11px] leading-relaxed text-muted-foreground">
                    正在保存网页标题与链接，请稍候。
                  </p>
                </div>
              ) : null}

              {/* Error */}
              {phase === 'error' ? (
                <>
                  <div role="alert" className="rounded-[14px] border border-destructive/30 bg-destructive/10 p-4">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-destructive" />
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-destructive">收藏没有成功</div>
                        <p className="mt-1 break-words text-[11.5px] leading-relaxed text-destructive/90">
                          {error || '发生了未知错误，请稍后重试。'}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    {!invalid && target ? (
                      <Button variant="outline" size="md" className="w-full sm:w-auto" onClick={retrySave}>
                        <RefreshCw size={13} /> 重试
                      </Button>
                    ) : null}
                    <a href="/#bookmarks" className={`${PRIMARY_LINK} sm:ml-auto`}>
                      打开 Orbit 工作台 <ArrowRight size={14} />
                    </a>
                  </div>
                </>
              ) : null}

              {/* Saved */}
              {savedState ? (
                <>
                  <div className="rounded-[14px] border border-success/30 bg-success/10 p-4">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-success">
                      <CheckCircle2 size={16} /> 已收藏到 Orbit
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                      书签已保存到本地。可以继续把它剪藏成笔记，或打开工作台整理分组和标签。
                    </p>
                  </div>

                  {clip === 'done' ? (
                    <div className="rounded-[14px] border border-success/30 bg-success/10 p-4">
                      <div className="flex items-center gap-2 text-[13px] font-semibold text-success">
                        <FileText size={15} /> 已剪藏为笔记
                      </div>
                      <div className="mt-1.5 break-words text-[12px] font-medium text-foreground">
                        {note?.title || '剪藏笔记'}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                        正文已转为 Markdown，保存到笔记模块，可继续编辑。
                      </p>
                    </div>
                  ) : null}

                  {clipError ? (
                    <p
                      role="alert"
                      className="rounded-[12px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-[11.5px] leading-relaxed text-destructive"
                    >
                      {clipError}
                    </p>
                  ) : null}

                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    {clip !== 'done' ? (
                      <Button
                        variant="outline"
                        size="md"
                        className="w-full sm:w-auto"
                        onClick={clipToNote}
                        disabled={clip === 'running'}
                      >
                        {clip === 'running' ? <Spinner size={13} /> : <FileText size={14} />}
                        {clip === 'running' ? '正在剪藏正文…' : '剪藏为笔记'}
                      </Button>
                    ) : (
                      <a href="/#notes" className={OUTLINE_LINK}>
                        <FileText size={14} /> 查看笔记
                      </a>
                    )}
                    <a href="/#bookmarks" className={`${PRIMARY_LINK} sm:ml-auto`}>
                      打开 Orbit 工作台 <ArrowRight size={14} />
                    </a>
                  </div>
                </>
              ) : null}
            </div>
          </section>

          <p className="mt-5 text-center text-[10.5px] leading-relaxed text-muted-foreground/60">
            Orbit · 本地优先的个人知识与效率工作台 · 链接仅保存在本机
          </p>
        </div>
      </div>
    </div>
  );
}
