'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Clock,
  Eye,
  EyeOff,
  Feather,
  FolderOpen,
  Hash,
  Info,
  Layers,
  Lock,
  LockOpen,
  Pin,
  RefreshCw,
  Search,
  SearchX,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { apiGetCached, formatDate, relativeTime } from '@/lib/api.js';
import { applyTheme, themeById } from '@/lib/themes.js';
import { cn } from '@/lib/utils.js';
import {
  EssayCard,
  EssayRow,
  FeaturedLink,
  GardenMark,
  SERIF,
  SectionHeading,
  SeriesBookCard,
  SparkCard,
  TagCloud,
} from '@/components/garden/garden-cards.jsx';
import GardenArticleReader from '@/components/garden/garden-article-reader.jsx';
import ThemeSwitcher from '@/components/theme-switcher.jsx';

/* -------------------------------------------------------------------------- */
/*  Constants & tiny helpers                                                   */
/* -------------------------------------------------------------------------- */

const TABS = [
  { id: 'home', label: '首页' },
  { id: 'articles', label: '文章专栏' },
  { id: 'sparks', label: '随想闪念' },
  { id: 'featured', label: '精选收藏' },
];

const TAB_IDS = TABS.map((tab) => tab.id);
// Legacy hash route: #series is still addressable from home's "全部专题" button.
const LEGACY_TAB_IDS = [...TAB_IDS, 'series'];

const DASHED = { borderColor: 'color-mix(in srgb, var(--border) 85%, transparent)' };

function formatCharacters(value) {
  const n = Number(value) || 0;
  if (n >= 100000) return `${(n / 10000).toFixed(1)} 万`;
  return n.toLocaleString('zh-CN');
}

function seriesKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

/* -------------------------------------------------------------------------- */
/*  Header / footer / chrome                                                   */
/* -------------------------------------------------------------------------- */

function GardenHeader({ garden, updatedLabel, tab, onTab, themeId, onThemeChange, showPrivate, onTogglePrivate }) {
  const title = garden?.title || 'Orbit Garden';
  const author = garden?.author || '';
  return (
    <header
      className="sticky top-0 z-40 border-b"
      style={{
        borderColor: 'color-mix(in srgb, var(--border) 80%, transparent)',
        background: 'color-mix(in srgb, var(--background) 86%, transparent)',
        backdropFilter: 'saturate(1.3) blur(18px)',
        WebkitBackdropFilter: 'saturate(1.3) blur(18px)',
      }}
    >
      <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 md:h-14 md:flex-nowrap md:py-0">
          <button
            type="button"
            onClick={() => onTab('home')}
            className="flex min-w-0 items-center gap-2.5 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45"
            aria-label={`${title} 首页`}
          >
            <GardenMark size={30} />
            <span className="min-w-0">
              <span className="flex items-baseline gap-1.5">
                <span
                  className="whitespace-nowrap text-[16px] font-semibold tracking-[-0.01em] text-foreground sm:text-[17px]"
                  style={SERIF}
                >
                  Orbit Garden
                </span>
                <span className="hidden text-[9.5px] font-semibold uppercase tracking-[0.2em] text-muted-foreground/70 lg:inline">
                  Journal
                </span>
              </span>
              <span className="block max-w-[52vw] truncate text-[11px] leading-tight text-muted-foreground sm:max-w-[260px]">
                {title}
                {author ? ` · ${author}` : ''}
              </span>
            </span>
          </button>

          <nav
            className="no-scrollbar order-3 -mx-1 flex w-full min-w-0 items-center gap-1 overflow-x-auto px-1 md:order-none md:mx-0 md:w-auto md:flex-1 md:justify-center md:overflow-visible md:px-0"
            aria-label="花园导航"
            role="tablist"
          >
            {TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  id={`garden-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls="garden-main"
                  onClick={() => onTab(item.id)}
                  className={cn(
                    'relative shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45',
                    active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {item.label}
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute inset-x-3 -bottom-px h-[2px] rounded-full bg-brand transition-opacity duration-200',
                      active ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
            {updatedLabel ? (
              <span className="hidden items-center gap-1.5 text-[11px] text-muted-foreground xl:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-brand/70" aria-hidden="true" />
                {updatedLabel}
              </span>
            ) : null}
            <ThemeSwitcher
              theme={themeId}
              onChange={onThemeChange}
              width={368}
              label="切换花园主题（仅本机）"
              buttonLabel={null}
            />
            <button
              type="button"
              onClick={onTogglePrivate}
              aria-pressed={!!showPrivate}
              title={showPrivate ? '隐藏私密草稿（仅本机设置）' : '显示私密草稿（仅本机设置）'}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45',
                showPrivate
                  ? 'border-brand/45 bg-brand/10 text-brand'
                  : 'border-border bg-surface text-muted-foreground hover:border-brand/40 hover:text-foreground',
              )}
            >
              {showPrivate ? <LockOpen size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />}
              <span className="hidden sm:inline">显示私密</span>
            </button>
            <Link
              href="/"
              aria-label="返回工作台"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-[12px] font-medium text-foreground/85 transition-colors hover:border-brand/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45 sm:px-3"
            >
              <ArrowLeft size={13} aria-hidden="true" />
              <span className="hidden sm:inline">返回工作台</span>
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}

function GardenFooter({ stats, garden }) {
  const values = [
    { label: '文章数', value: Number(stats?.publicNotes) || 0, suffix: '篇' },
    { label: '系列数', value: Number(stats?.series) || 0, suffix: '个' },
    { label: '字数', value: formatCharacters(stats?.characters), suffix: '字' },
  ];
  return (
    <footer className="mt-16 border-t sm:mt-20" style={{ borderColor: 'var(--border)' }}>
      <div className="mx-auto w-full max-w-[1280px] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <GardenMark size={24} />
              <span className="break-words text-[15px] font-semibold tracking-[-0.01em] text-foreground sm:text-[16px]" style={SERIF}>
                Orbit · Local-first digital garden
              </span>
            </div>
            <p className="mt-2 max-w-[56ch] text-[12px] leading-relaxed text-muted-foreground">
              {garden?.subtitle || '沉淀思考、技术架构与精选资源的个人数字花园'}
            </p>
          </div>
          <dl className="flex flex-wrap items-start gap-x-8 gap-y-4">
            {values.map((item) => (
              <div key={item.label} className="min-w-0">
                <dt className="text-[10.5px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                  {item.label}
                </dt>
                <dd className="mt-0.5 whitespace-nowrap text-[21px] font-semibold leading-tight tracking-[-0.01em] text-foreground" style={SERIF}>
                  {item.value}
                  <span className="ml-1 text-[11px] font-normal text-muted-foreground">{item.suffix}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div
          className="mt-8 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-5 text-[11px] text-muted-foreground"
          style={{ borderColor: 'color-mix(in srgb, var(--border) 70%, transparent)' }}
        >
          <span className="min-w-0 truncate">
            {garden?.author || 'Orbit'} · 由 Orbit 本地生成
          </span>
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45"
          >
            打开工作台
            <ArrowUpRight size={11} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </footer>
  );
}

function PreviewBar() {
  return (
    <div
      className="border-b"
      style={{
        borderColor: 'color-mix(in srgb, var(--brand) 18%, transparent)',
        background: 'color-mix(in srgb, var(--brand) 7%, transparent)',
      }}
    >
      <div className="mx-auto flex w-full max-w-[1280px] items-center gap-2 px-4 py-1.5 text-[11px] sm:px-6 lg:px-8">
        <Eye size={12} className="shrink-0 text-brand" aria-hidden="true" />
        <span className="shrink-0 font-medium text-brand">预览模式 · 含私密草稿</span>
        <span className="min-w-0 truncate text-muted-foreground">仅本机可见，访客只会看到公开内容</span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Loading / error / empty states                                            */
/* -------------------------------------------------------------------------- */

function LoadingSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 sm:px-6 sm:py-12 lg:px-8"
      aria-busy="true"
      role="status"
    >
      <span className="sr-only">正在加载花园内容…</span>
      <div className="orbit-skeleton h-[300px] w-full rounded-[28px] sm:h-[340px]" />
      <div className="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="orbit-skeleton h-[190px] rounded-2xl" />
        ))}
      </div>
      <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="orbit-skeleton h-[92px] rounded-2xl" />
          ))}
        </div>
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="orbit-skeleton h-[110px] rounded-2xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

function ErrorState({ message, onRetry }) {
  return (
    <div className="mx-auto flex w-full max-w-[600px] flex-1 flex-col items-center justify-center px-6 py-20 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground">
        <AlertTriangle size={22} aria-hidden="true" />
      </span>
      <p className="mt-6 text-[10.5px] font-semibold uppercase tracking-[0.24em] text-muted-foreground">Offline</p>
      <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.01em] text-foreground sm:text-[30px]" style={SERIF}>
        花园的门暂时打不开
      </h1>
      <p role="alert" className="mt-3 max-w-[44ch] break-words text-[13px] leading-relaxed text-muted-foreground">
        {message || '无法读取花园内容，请确认 Orbit 工作台正在运行，然后再试一次。'}
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-4 text-[13px] font-medium text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <RefreshCw size={14} aria-hidden="true" />
          重新加载
        </button>
        <Link
          href="/"
          className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-[13px] font-medium text-foreground/85 transition-colors hover:border-brand/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          返回工作台
        </Link>
      </div>
    </div>
  );
}

function EmptyGarden() {
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col items-center justify-center px-6 py-20 text-center">
      <GardenMark size={54} />
      <p className="mt-6 text-[10.5px] font-semibold uppercase tracking-[0.24em] text-muted-foreground">
        Nothing here yet
      </p>
      <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.01em] text-foreground sm:text-[30px]" style={SERIF}>
        花园里还没有公开的内容
      </h1>
      <p className="mt-3 max-w-[46ch] text-[13px] leading-relaxed text-muted-foreground">
        在 Orbit 工作台里把想要分享的笔记设为「公开」，它们就会出现在这里。
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
        <Link
          href="/#notes"
          className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-4 text-[13px] font-medium text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          去公开笔记
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
        <Link
          href="/"
          className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-[13px] font-medium text-foreground/85 transition-colors hover:border-brand/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          返回工作台
        </Link>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Small shared bits                                                          */
/* -------------------------------------------------------------------------- */

function MoreButton({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex shrink-0 items-center gap-1 rounded-md text-[12px] font-medium text-muted-foreground transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
    >
      {children}
      <ArrowRight size={12} aria-hidden="true" />
    </button>
  );
}

function AsideCard({ title, icon: Icon, action, children }) {
  return (
    <section
      className="min-w-0 rounded-2xl border p-5"
      style={{ borderColor: 'color-mix(in srgb, var(--border) 80%, transparent)', background: 'var(--card)' }}
    >
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <h2
          className="flex min-w-0 items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-foreground"
          style={SERIF}
        >
          {Icon ? <Icon size={14} className="shrink-0 text-brand" aria-hidden="true" /> : null}
          <span className="truncate">{title}</span>
        </h2>
        {action || null}
      </div>
      {children}
    </section>
  );
}

function EmptyHint({ icon: Icon, title, description, action }) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-12 text-center"
      style={DASHED}
    >
      {Icon ? (
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border/70 bg-card text-muted-foreground">
          <Icon size={19} aria-hidden="true" />
        </span>
      ) : null}
      <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-foreground" style={SERIF}>
        {title}
      </h3>
      {description ? (
        <p className="mt-1.5 max-w-[46ch] text-[12.5px] leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Home                                                                       */
/* -------------------------------------------------------------------------- */

function HeroCard({ note, seriesName, folderPath, author, onOpen }) {
  if (!note) return null;
  const tags = (note.tags || []).slice(0, 3);
  return (
    <article
      className="relative overflow-hidden rounded-[28px] border"
      style={{
        borderColor: 'color-mix(in srgb, var(--border) 90%, transparent)',
        background:
          'linear-gradient(135deg, color-mix(in srgb, var(--brand) 15%, var(--card)) 0%, var(--card) 46%, color-mix(in srgb, var(--brand) 7%, var(--surface)) 100%)',
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-32 h-[440px] w-[440px] rounded-full"
        style={{
          background: 'radial-gradient(circle, color-mix(in srgb, var(--brand) 26%, transparent) 0%, transparent 68%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-36 -left-24 h-[340px] w-[340px] rounded-full"
        style={{
          background: 'radial-gradient(circle, color-mix(in srgb, var(--brand) 12%, transparent) 0%, transparent 70%)',
        }}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 520 320"
        className="pointer-events-none absolute right-[-40px] top-[18px] hidden h-[280px] w-[460px] opacity-40 md:block"
        fill="none"
      >
        <ellipse cx="260" cy="160" rx="240" ry="96" stroke="var(--border)" strokeWidth="1" transform="rotate(-18 260 160)" />
        <ellipse cx="260" cy="160" rx="180" ry="72" stroke="var(--border)" strokeWidth="1" transform="rotate(26 260 160)" />
        <circle cx="260" cy="160" r="28" stroke="var(--brand)" strokeOpacity="0.4" strokeWidth="1.2" />
        <circle cx="446" cy="86" r="5" fill="var(--brand)" fillOpacity="0.75" />
      </svg>

      <div className="relative flex min-h-[300px] flex-col p-6 sm:min-h-[340px] sm:p-9 lg:p-11">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {note.pinned ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/12 px-2.5 py-1 font-medium text-brand">
              <Pin size={11} className="fill-current" aria-hidden="true" />
              置顶
            </span>
          ) : null}
          {seriesName ? (
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/80 bg-surface/70 px-2.5 py-1 font-medium text-foreground/85">
              <BookOpen size={11} className="shrink-0 text-brand" aria-hidden="true" />
              <span className="truncate">专题 · {seriesName}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-surface/70 px-2.5 py-1 font-medium text-foreground/85">
              <Feather size={11} className="text-brand" aria-hidden="true" />
              随笔
            </span>
          )}
          {folderPath ? (
            <span className="hidden min-w-0 items-center gap-1.5 text-muted-foreground sm:inline-flex">
              <FolderOpen size={11} className="shrink-0" aria-hidden="true" />
              <span className="max-w-[220px] truncate">{folderPath}</span>
            </span>
          ) : null}
        </div>

        <h1
          id="garden-hero-title"
          className="mt-5 max-w-[24ch] break-words text-balance text-[30px] font-semibold leading-[1.14] tracking-[-0.02em] text-foreground sm:text-[42px] lg:text-[50px]"
          style={SERIF}
        >
          {note.title || '未命名文章'}
        </h1>

        {note.excerpt ? (
          <p className="mt-4 max-w-[62ch] break-words text-[13.5px] leading-[1.85] text-muted-foreground sm:text-[15px]">
            {note.excerpt}
          </p>
        ) : null}

        {tags.length ? (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
            {tags.map((tag) => (
              <span key={tag} className="max-w-full truncate text-muted-foreground">
                #{tag}
              </span>
            ))}
          </div>
        ) : null}

        <div className="mt-auto flex flex-wrap items-end justify-between gap-4 pt-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
            {author ? <span className="font-medium text-foreground/80">{author}</span> : null}
            <span className="tabular-nums">{formatDate(note.updatedAt)}</span>
            <span className="inline-flex items-center gap-1">
              <Clock size={12} aria-hidden="true" />
              {note.readingMinutes || 1} 分钟阅读
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpen?.(note.id)}
            className="group inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-[13px] font-medium text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            阅读全文
            <ArrowRight
              size={15}
              className="transition-transform duration-200 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </article>
  );
}

function HomeTab({
  hero,
  latest,
  series,
  sparks,
  tags,
  featured,
  author,
  activeTag,
  folderPathOf,
  noteSeriesName,
  onOpen,
  onOpenSeries,
  onTag,
  onTab,
}) {
  const heroSeries = hero ? noteSeriesName.get(hero.id) || '' : '';
  const hasAside = sparks.length > 0 || tags.length > 0 || featured.length > 0;

  return (
    <div
      className={cn(
        'grid gap-10 lg:gap-12',
        hasAside && 'lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-14',
      )}
    >
      <div className="min-w-0 space-y-14 sm:space-y-16">
        <section aria-label="精选文章">
        <HeroCard
          note={hero}
          seriesName={heroSeries}
          folderPath={hero ? folderPathOf(hero) : ''}
          author={author}
          onOpen={onOpen}
        />
      </section>

      <section aria-label="专题系列">
        <SectionHeading
          eyebrow="Series"
          title="专题系列"
          description="成册的连载与专栏，循着章节一路读下去。"
          action={
            series.length ? (
              <MoreButton onClick={() => onTab('series')}>全部专题</MoreButton>
            ) : null
          }
        />
        {series.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {series.slice(0, 3).map((item) => (
              <SeriesBookCard key={item.name} series={item} limit={4} onOpen={onOpenSeries} />
            ))}
          </div>
        ) : (
          <EmptyHint
            icon={Layers}
            title="还没有成册的专题"
            description="在工作台为笔记填写「系列」与序号，它们会自动按章节排序并出现在这个书架上。"
          />
        )}
        </section>

        <section aria-label="最新文章" className="min-w-0">
          <SectionHeading
            eyebrow="Latest"
            title="最新文章"
            description="最近更新的思考、笔记与长文。"
            action={<MoreButton onClick={() => onTab('articles')}>全部文章</MoreButton>}
          />
          {latest.length ? (
            <div
              className="divide-y"
              style={{ borderColor: 'color-mix(in srgb, var(--border) 60%, transparent)' }}
            >
              {latest.map((item, idx) => (
                <EssayRow
                  key={item.id}
                  note={item}
                  index={idx}
                  seriesName={noteSeriesName.get(item.id) || ''}
                  folderPath={folderPathOf(item)}
                  onOpen={onOpen}
                />
              ))}
            </div>
          ) : (
            <p
              className="rounded-2xl border border-dashed px-5 py-8 text-center text-[12.5px] text-muted-foreground"
              style={DASHED}
            >
              这是花园里目前唯一的一篇文章，更多内容正在整理中。
            </p>
          )}
        </section>
      </div>

      {hasAside ? (
        <aside aria-label="随手翻阅" className="min-w-0 space-y-5 lg:sticky lg:top-20 lg:self-start">
            {sparks.length ? (
              <AsideCard
                title="随想闪念"
                icon={Sparkles}
                action={<MoreButton onClick={() => onTab('sparks')}>全部</MoreButton>}
              >
                <div className="space-y-3">
                  {sparks.slice(0, 5).map((spark) => (
                    <SparkCard key={spark.id} spark={spark} compact />
                  ))}
                </div>
              </AsideCard>
            ) : null}

            {tags.length ? (
              <AsideCard
                title="主题云"
                icon={Hash}
                action={<MoreButton onClick={() => onTab('articles')}>按标签读</MoreButton>}
              >
                <TagCloud tags={tags} limit={16} onTag={onTag} activeTag={activeTag} />
              </AsideCard>
            ) : null}

            {featured.length ? (
              <AsideCard
                title="精选收藏"
                icon={Star}
                action={<MoreButton onClick={() => onTab('featured')}>全部</MoreButton>}
              >
                <div className="space-y-0.5">
                  {featured.slice(0, 4).map((item) => (
                    <FeaturedLink key={item.id} item={item} compact />
                  ))}
                </div>
              </AsideCard>
            ) : null}
        </aside>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Articles                                                                   */
/* -------------------------------------------------------------------------- */

function SelectField({ label, value, onChange, children }) {
  return (
    <label className="min-w-0">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        className="h-10 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-[12.5px] text-foreground outline-none transition-colors focus:border-brand/60 focus:ring-2 focus:ring-brand/15"
      >
        {children}
      </select>
    </label>
  );
}

function ArticlesTab({
  notes,
  totalCount,
  query,
  onQuery,
  folderFilter,
  onFolder,
  folderOptions,
  seriesFilter,
  onSeries,
  seriesOptions,
  hasNoSeries,
  hasNoFolder,
  tagFilter,
  onTag,
  tagOptions,
  filterCount,
  onClear,
  noteSeriesName,
  folderPathOf,
  author,
  onOpen,
}) {
  return (
    <div className="space-y-7">
      <SectionHeading
        eyebrow="Archive"
        title="文章"
        description="全部公开文章，按更新时间从新到旧排列。"
      />

      <div
        className="rounded-2xl border p-4 sm:p-5"
        style={{ borderColor: 'color-mix(in srgb, var(--border) 80%, transparent)', background: 'var(--card)' }}
      >
        <div className="relative">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder="搜索标题、摘要、正文或标签…"
            aria-label="搜索文章"
            className="h-11 w-full min-w-0 rounded-xl border border-border bg-surface pl-10 pr-10 text-[13px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-brand/60 focus:ring-2 focus:ring-brand/15"
          />
          {query ? (
            <button
              type="button"
              onClick={() => onQuery('')}
              aria-label="清空搜索"
              className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
          <SelectField label="按文件夹筛选" value={folderFilter} onChange={onFolder}>
            <option value="all">全部文件夹</option>
            {hasNoFolder ? <option value="__none__">未分类</option> : null}
            {folderOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}（{option.count}）
              </option>
            ))}
          </SelectField>

          <SelectField label="按专题筛选" value={seriesFilter} onChange={onSeries}>
            <option value="all">全部专题</option>
            {hasNoSeries ? <option value="__none__">未归入专题</option> : null}
            {seriesOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}（{option.count}）
              </option>
            ))}
          </SelectField>

          <SelectField label="按标签筛选" value={tagFilter} onChange={onTag}>
            <option value="all">全部标签</option>
            {tagOptions.map((option) => (
              <option key={option.value} value={option.value}>
                #{option.label}（{option.count}）
              </option>
            ))}
          </SelectField>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12px] text-muted-foreground" role="status" aria-live="polite">
            找到 <span className="font-medium text-foreground">{notes.length}</span> 篇
            {filterCount ? `（共 ${totalCount} 篇）` : ''}
          </p>
          {filterCount ? (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1 rounded-md text-[12px] text-muted-foreground transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <X size={12} aria-hidden="true" />
              清空筛选（{filterCount}）
            </button>
          ) : null}
        </div>
      </div>

      {notes.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {notes.map((item) => (
            <EssayCard
              key={item.id}
              note={item}
              folderPath={folderPathOf(item)}
              author={author}
              onOpen={onOpen}
            />
          ))}
        </div>
      ) : (
        <div
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-16 text-center"
          style={DASHED}
        >
          <SearchX size={26} className="text-muted-foreground" aria-hidden="true" />
          <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-foreground" style={SERIF}>
            没有找到匹配的文章
          </h3>
          <p className="mt-1.5 max-w-[42ch] text-[12.5px] leading-relaxed text-muted-foreground">
            换个关键词，或者减少一些筛选条件再试试。
          </p>
          <button
            type="button"
            onClick={onClear}
            className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-[12.5px] font-medium text-foreground transition-colors hover:border-brand/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45"
          >
            清空筛选
          </button>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Series / Sparks / Featured tabs                                            */
/* -------------------------------------------------------------------------- */

function SeriesTab({ series, onOpenSeries, onTab }) {
  return (
    <div className="space-y-7">
      <SectionHeading
        eyebrow="Collections"
        title="专题系列"
        description="按章节顺序阅读的专栏与连载。点击任意章节进入阅读器，在侧栏继续浏览同一专题。"
      />
      {series.length ? (
        <div className="grid gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-3">
          {series.map((item) => (
            <SeriesBookCard key={item.name} series={item} onOpen={onOpenSeries} />
          ))}
        </div>
      ) : (
        <EmptyHint
          icon={Layers}
          title="还没有专题系列"
          description="在工作台为笔记填写「系列」字段，它们会自动成册并按序号排序。"
          action={
            <button
              type="button"
              onClick={() => onTab('articles')}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-[12.5px] font-medium text-foreground transition-colors hover:border-brand/50"
            >
              先看全部文章
            </button>
          }
        />
      )}
    </div>
  );
}

function SparksTab({ sparks, onTab }) {
  return (
    <div className="space-y-7">
      <SectionHeading
        eyebrow="Sparks"
        title="随想闪念"
        description="零散的想法、片段与灵感，像便利贴一样贴在墙上。"
      />
      {sparks.length ? (
        <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 2xl:columns-4">
          {sparks.map((spark) => (
            <div key={spark.id} className="mb-4 break-inside-avoid">
              <SparkCard spark={spark} />
            </div>
          ))}
        </div>
      ) : (
        <EmptyHint
          icon={Sparkles}
          title="还没有公开的闪念"
          description="在工作台的便利贴里写下想法，并把它设为「公开」，它就会出现在这面墙上。"
          action={
            <button
              type="button"
              onClick={() => onTab('home')}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-[12.5px] font-medium text-foreground transition-colors hover:border-brand/50"
            >
              返回首页
            </button>
          }
        />
      )}
    </div>
  );
}

function FeaturedTab({ featured, onTab }) {
  return (
    <div className="space-y-7">
      <SectionHeading
        eyebrow="Bookmarks"
        title="精选收藏"
        description="值得反复阅读的外部链接与工具，点击会在新标签页打开。"
      />
      {featured.length ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {featured.map((item) => (
            <FeaturedLink key={item.id} item={item} />
          ))}
        </div>
      ) : (
        <EmptyHint
          icon={Star}
          title="还没有精选收藏"
          description="在工作台的收藏链接里把常用站点置顶，它们会作为精选收藏展示在这里。"
          action={
            <button
              type="button"
              onClick={() => onTab('home')}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-[12.5px] font-medium text-foreground transition-colors hover:border-brand/50"
            >
              返回首页
            </button>
          }
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                       */
/* -------------------------------------------------------------------------- */

export default function GardenShowcasePage() {
  const scrollerRef = useRef(null);
  const postCheckedRef = useRef(false);

  // `?private=1` and the local lock toggle only affect the request (and therefore the badge).
  const [privateRequested, setPrivateRequested] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('private') === '1') return true;
      return localStorage.getItem('favhub:showcase-private') === '1';
    } catch {
      return false;
    }
  });
  const [pendingPost] = useState(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return params.get('note') || params.get('post') || '';
  });
  const [themeOverride, setThemeOverride] = useState(() => {
    try {
      return localStorage.getItem('favhub:showcase-theme') || null;
    } catch {
      return null;
    }
  });
  const dataRef = useRef(null);

  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [tab, setTab] = useState('home');

  const [query, setQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState('all');
  const [seriesFilter, setSeriesFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');

  const [readerId, setReaderId] = useState(null);
  const [readerPanel, setReaderPanel] = useState('toc');
  const [missingPost, setMissingPost] = useState(false);

  /* ------------------------------ data fetch ----------------------------- */

  useEffect(() => {
    const controller = new AbortController();
    if (!dataRef.current) setStatus('loading');
    setError('');
    const url = privateRequested ? '/api/showcase?includePrivate=1' : '/api/showcase';
    apiGetCached(url, { signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;
        const payload = response?.data && typeof response.data === 'object' ? response.data : null;
        if (!payload) {
          setError('花园返回了无法识别的内容，请稍后重试。');
          setStatus('error');
          return;
        }
        dataRef.current = payload;
        setData(payload);
        setStatus('ready');
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setError(err?.message || '无法读取花园内容，请确认 Orbit 工作台正在运行，然后再试一次。');
        if (dataRef.current) setStatus('ready');
        else setStatus('error');
      });
    return () => controller.abort();
  }, [privateRequested, reloadKey]);

  /* ------------------------- theme / title / hash ------------------------ */

  // Remember the local-only private preview toggle and mirror it into ?private=1.
  useEffect(() => {
    try {
      localStorage.setItem('favhub:showcase-private', privateRequested ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (privateRequested) url.searchParams.set('private', '1');
    else url.searchParams.delete('private');
    window.history.replaceState(window.history.state, '', url.toString());
  }, [privateRequested]);

  // Theme: the local switcher wins, otherwise follow the theme from settings.
  const effectiveTheme = themeOverride || data?.theme?.defaultTheme || 'linear-dark';
  useEffect(() => {
    if (!data?.theme && !themeOverride) return;
    applyTheme(
      effectiveTheme,
      data?.theme?.accentColor || 'theme',
      data?.theme?.fontStyle || 'sans',
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.theme?.defaultTheme, data?.theme?.accentColor, data?.theme?.fontStyle, effectiveTheme]);

  const themeFamily = useMemo(() => themeById(effectiveTheme).family, [effectiveTheme]);

  const changeGardenTheme = useCallback((nextTheme) => {
    if (!nextTheme) return;
    setThemeOverride(nextTheme);
    try {
      localStorage.setItem('favhub:showcase-theme', nextTheme);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const garden = data?.garden;
    if (!garden) return undefined;
    const previous = document.title;
    document.title = garden.author ? `${garden.title || 'Orbit Garden'} · ${garden.author}` : garden.title || previous;
    return () => {
      document.title = previous;
    };
  }, [data?.garden]);

  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.replace(/^#/, '');
      if (!LEGACY_TAB_IDS.includes(hash)) return;
      setTab(hash);
      const scroller = scrollerRef.current;
      if (scroller) scroller.scrollTop = 0;
    };
    applyHash();
    // Supports links like /showcase#series, including same-document hash navigation.
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);

  /* --------------------------- derived collections ----------------------- */

  const notes = useMemo(() => (Array.isArray(data?.notes) ? data.notes : []), [data]);
  const folders = useMemo(() => (Array.isArray(data?.folders) ? data.folders : []), [data]);
  const allSeries = useMemo(() => (Array.isArray(data?.series) ? data.series : []), [data]);
  const sparks = useMemo(() => (Array.isArray(data?.sparks) ? data.sparks : []), [data]);
  const featured = useMemo(() => (Array.isArray(data?.featured) ? data.featured : []), [data]);
  const garden = data?.garden || {};
  const stats = data?.stats || {};
  const author = garden.author || '';

  const sortedNotes = useMemo(
    () =>
      notes
        .slice()
        .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)),
    [notes],
  );

  const foldersById = useMemo(() => new Map(folders.map((folder) => [folder.id, folder])), [folders]);
  const noteSeriesName = useMemo(() => {
    const map = new Map();
    for (const item of allSeries) {
      for (const chapter of item.notes || []) map.set(chapter.id, item.name);
    }
    return map;
  }, [allSeries]);

  const folderPathOf = useCallback(
    (note) => (note?.folderId ? foldersById.get(note.folderId)?.path || '' : ''),
    [foldersById],
  );

  const heroNote = useMemo(
    () => sortedNotes.find((note) => note.pinned) || sortedNotes[0] || null,
    [sortedNotes],
  );

  const latestNotes = useMemo(
    () => sortedNotes.filter((note) => note.id !== heroNote?.id).slice(0, 6),
    [sortedNotes, heroNote],
  );

  const articleTags = useMemo(() => {
    const counts = new Map();
    for (const note of notes) {
      for (const tag of note.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));
  }, [notes]);

  const folderOptions = useMemo(() => {
    const counts = new Map();
    for (const note of notes) {
      const bucket = note.folderId && foldersById.has(note.folderId) ? note.folderId : '__none__';
      counts.set(bucket, (counts.get(bucket) || 0) + 1);
    }
    return [...counts.entries()]
      .filter(([value]) => value !== '__none__')
      .map(([value, count]) => ({
        value,
        count,
        label: foldersById.get(value)?.path || '未命名目录',
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'));
  }, [notes, foldersById]);

  const hasNoFolder = useMemo(
    () => notes.some((note) => !note.folderId || !foldersById.has(note.folderId)),
    [notes, foldersById],
  );

  const seriesOptions = useMemo(
    () =>
      allSeries
        .map((item) => ({ value: item.name, label: item.name, count: (item.notes || []).length }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-CN')),
    [allSeries],
  );

  const hasNoSeries = useMemo(
    () => notes.some((note) => !noteSeriesName.get(note.id)),
    [notes, noteSeriesName],
  );

  const tagOptions = useMemo(
    () => articleTags.map((item) => ({ value: item.tag, label: item.tag, count: item.count })),
    [articleTags],
  );

  const filteredNotes = useMemo(() => {
    const terms = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    return sortedNotes.filter((note) => {
      if (folderFilter !== 'all') {
        const bucket = note.folderId && foldersById.has(note.folderId) ? note.folderId : '__none__';
        if (bucket !== folderFilter) return false;
      }
      if (seriesFilter !== 'all') {
        const name = noteSeriesName.get(note.id) || '';
        if (seriesFilter === '__none__') {
          if (name) return false;
        } else if (name !== seriesFilter) {
          return false;
        }
      }
      if (tagFilter !== 'all' && !(note.tags || []).includes(tagFilter)) return false;
      if (terms.length) {
        const haystack = `${note.title || ''}\n${note.excerpt || ''}\n${note.content || ''}\n${(note.tags || []).join(' ')}`.toLowerCase();
        if (!terms.every((term) => haystack.includes(term))) return false;
      }
      return true;
    });
  }, [sortedNotes, query, folderFilter, seriesFilter, tagFilter, foldersById, noteSeriesName]);

  const filterCount =
    (query.trim() ? 1 : 0) +
    (folderFilter !== 'all' ? 1 : 0) +
    (seriesFilter !== 'all' ? 1 : 0) +
    (tagFilter !== 'all' ? 1 : 0);

  const noteTitles = useMemo(() => notes.map((note) => note.title || ''), [notes]);
  const readerNote = useMemo(
    () => (readerId ? notes.find((note) => note.id === readerId) || null : null),
    [notes, readerId],
  );

  /* ------------------------------- actions ------------------------------- */

  const setPostParam = useCallback((postId) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (postId) {
      url.searchParams.set('note', postId);
      url.searchParams.delete('post');
    } else {
      url.searchParams.delete('note');
      url.searchParams.delete('post');
    }
    window.history.replaceState(window.history.state, '', url.toString());
  }, []);

  const switchTab = useCallback((nextTab) => {
    if (!LEGACY_TAB_IDS.includes(nextTab)) return;
    setTab(nextTab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextTab === 'home') url.hash = '';
      else url.hash = nextTab;
      window.history.replaceState(window.history.state, '', url.toString());
    }
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = 0;
  }, []);

  const openArticle = useCallback(
    (id, options = {}) => {
      if (!id) return;
      setReaderPanel(options.panel === 'series' ? 'series' : 'toc');
      setReaderId(id);
      setPostParam(id);
    },
    [setPostParam],
  );

  const openSeriesArticle = useCallback((id) => openArticle(id, { panel: 'series' }), [openArticle]);

  const closeReader = useCallback(() => {
    setReaderId(null);
    setPostParam(null);
  }, [setPostParam]);

  const backToList = useCallback(() => {
    setReaderId(null);
    setPostParam(null);
    setTab('articles');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.hash = 'articles';
      window.history.replaceState(window.history.state, '', url.toString());
    }
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = 0;
  }, [setPostParam]);

  const clearFilters = useCallback(() => {
    setQuery('');
    setFolderFilter('all');
    setSeriesFilter('all');
    setTagFilter('all');
  }, []);

  const openTag = useCallback(
    (tag) => {
      if (!tag) return;
      setQuery('');
      setFolderFilter('all');
      setSeriesFilter('all');
      setTagFilter(tag);
      switchTab('articles');
    },
    [switchTab],
  );

  const openTagFromReader = useCallback(
    (tag) => {
      if (!tag) return;
      setReaderId(null);
      setPostParam(null);
      setQuery('');
      setFolderFilter('all');
      setSeriesFilter('all');
      setTagFilter(tag);
      setTab('articles');
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.hash = 'articles';
        window.history.replaceState(window.history.state, '', url.toString());
      }
      const scroller = scrollerRef.current;
      if (scroller) scroller.scrollTop = 0;
    },
    [setPostParam],
  );

  // Deep link: /showcase?note=<noteId> (legacy ?post= is accepted too; &private=1 opens private notes).
  useEffect(() => {
    if (!data || postCheckedRef.current) return;
    postCheckedRef.current = true;
    if (!pendingPost) return;
    const found = notes.find((note) => note.id === pendingPost);
    if (found) {
      setReaderPanel('toc');
      setReaderId(found.id);
    } else {
      setMissingPost(true);
    }
  }, [data, notes, pendingPost]);

  /* -------------------------------- render ------------------------------- */

  const ready = status === 'ready' && !!data;
  const isEmpty = ready && notes.length === 0;
  const showArticleContent = ready && notes.length > 0;
  const updatedLabel = data
    ? `更新于 ${relativeTime(data.stats?.updatedAt || data.generatedAt)}`
    : '';

  return (
    <>
      <div
        ref={scrollerRef}
        className="flex h-dvh min-h-0 flex-col overflow-x-hidden overflow-y-auto"
        style={{ background: 'var(--background)', color: 'var(--foreground)' }}
      >
        <GardenHeader
          garden={garden}
          updatedLabel={updatedLabel}
          tab={tab}
          onTab={switchTab}
          themeId={effectiveTheme}
          onThemeChange={changeGardenTheme}
          showPrivate={privateRequested}
          onTogglePrivate={() => setPrivateRequested((v) => !v)}
        />
        {data?.includePrivate ? <PreviewBar /> : null}
        {missingPost && ready ? (
          <div
            className="border-b"
            style={{
              borderColor: 'color-mix(in srgb, var(--border) 80%, transparent)',
              background: 'var(--surface)',
            }}
          >
            <div className="mx-auto flex w-full max-w-[1280px] items-center gap-2 px-4 py-2 text-[12px] sm:px-6 lg:px-8">
              <Info size={13} className="shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1" role="status">
                未找到链接指向的文章，它可能尚未公开，或已被删除。
              </span>
              <button
                type="button"
                onClick={() => setMissingPost(false)}
                aria-label="关闭提示"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {status === 'loading' && !data ? <LoadingSkeleton /> : null}

        {status === 'error' && !data ? (
          <ErrorState message={error} onRetry={() => setReloadKey((value) => value + 1)} />
        ) : null}

        {isEmpty ? <EmptyGarden /> : null}

        {showArticleContent ? (
          <main
            id="garden-main"
            role="tabpanel"
            aria-labelledby={`garden-tab-${tab}`}
            className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-14"
          >
            {tab === 'home' ? (
              <HomeTab
                hero={heroNote}
                latest={latestNotes}
                series={allSeries}
                sparks={sparks}
                tags={articleTags}
                featured={featured}
                author={author}
                activeTag={tagFilter}
                folderPathOf={folderPathOf}
                noteSeriesName={noteSeriesName}
                onOpen={openArticle}
                onOpenSeries={openSeriesArticle}
                onTag={openTag}
                onTab={switchTab}
              />
            ) : null}

            {tab === 'articles' ? (
              <ArticlesTab
                notes={filteredNotes}
                totalCount={notes.length}
                query={query}
                onQuery={setQuery}
                folderFilter={folderFilter}
                onFolder={setFolderFilter}
                folderOptions={folderOptions}
                seriesFilter={seriesFilter}
                onSeries={setSeriesFilter}
                seriesOptions={seriesOptions}
                hasNoSeries={hasNoSeries}
                hasNoFolder={hasNoFolder}
                tagFilter={tagFilter}
                onTag={setTagFilter}
                tagOptions={tagOptions}
                filterCount={filterCount}
                onClear={clearFilters}
                noteSeriesName={noteSeriesName}
                folderPathOf={folderPathOf}
                author={author}
                onOpen={openArticle}
              />
            ) : null}

            {tab === 'series' ? (
              <SeriesTab series={allSeries} onOpenSeries={openSeriesArticle} onTab={switchTab} />
            ) : null}

            {tab === 'sparks' ? <SparksTab sparks={sparks} onTab={switchTab} /> : null}

            {tab === 'featured' ? <FeaturedTab featured={featured} onTab={switchTab} /> : null}
          </main>
        ) : null}

        {ready ? <GardenFooter stats={stats} garden={garden} /> : null}
      </div>

      {readerNote ? (
        <GardenArticleReader
          note={readerNote}
          notes={notes}
          series={allSeries}
          folders={folders}
          author={author}
          noteTitles={noteTitles}
          themeFamily={themeFamily}
          includePrivate={!!data?.includePrivate}
          initialPanel={readerPanel}
          onClose={closeReader}
          onOpenNote={openArticle}
          onBackToList={backToList}
          onTagClick={openTagFromReader}
        />
      ) : null}
    </>
  );
}
