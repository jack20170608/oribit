'use client';

import { useId, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Clock,
  Folder as FolderIcon,
  Globe,
  Lock,
  Pin,
} from 'lucide-react';
import { formatDate, relativeTime } from '@/lib/api.js';
import { cn } from '@/lib/utils.js';

/* -------------------------------------------------------------------------- */
/*  Design primitives                                                          */
/* -------------------------------------------------------------------------- */

/** Editorial serif for display type, independent of the user's UI body font. */
export const SERIF = { fontFamily: 'var(--font-content-serif)' };

/** The six sticky colours Orbit ships, used for spark cards and series spines. */
export const SPARK_TONES = {
  amber: { dot: 'var(--sem-amber)' },
  sky: { dot: 'var(--sem-sky)' },
  emerald: { dot: 'var(--sem-emerald)' },
  rose: { dot: 'var(--sem-rose)' },
  violet: { dot: 'var(--sem-violet)' },
  slate: { dot: 'var(--sem-slate)' },
};

const SERIES_TONES = ['var(--sem-amber)', 'var(--sem-sky)', 'var(--sem-emerald)', 'var(--sem-rose)', 'var(--sem-violet)', 'var(--sem-slate)', 'var(--sem-teal)', 'var(--sem-orange)'];

export function sparkTone(color) {
  return SPARK_TONES[color] || SPARK_TONES.slate;
}

export function seriesTone(name) {
  const text = String(name || '');
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return { dot: SERIES_TONES[hash % SERIES_TONES.length] };
}

function toneSurface(tone) {
  return {
    backgroundColor: `color-mix(in srgb, ${tone.dot} 10%, var(--card))`,
    borderColor: `color-mix(in srgb, ${tone.dot} 26%, var(--border))`,
  };
}

function padOrder(value, fallback) {
  const n = Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback;
  return String(n).padStart(2, '0');
}

/* -------------------------------------------------------------------------- */
/*  Brand mark & headings                                                      */
/* -------------------------------------------------------------------------- */

export function GardenMark({ size = 28, className }) {
  const rawId = useId();
  const gradientId = `garden-mark-${String(rawId).replace(/[^a-zA-Z0-9_-]/g, '') || 'g'}`;
  return (
    <span
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--brand)" />
            <stop offset="1" stopColor="var(--brand-hover)" stopOpacity="0.72" />
          </linearGradient>
        </defs>
        <circle cx="20" cy="20" r="5.2" fill={`url(#${gradientId})`} />
        <ellipse
          cx="20"
          cy="20"
          rx="17"
          ry="7.6"
          stroke={`url(#${gradientId})`}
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

export function SectionHeading({ eyebrow, title, description, action, className }) {
  return (
    <div className={cn('mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-6', className)}>
      <div className="min-w-0">
        {eyebrow ? (
          <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
            {eyebrow}
          </div>
        ) : null}
        <h2
          className="text-balance break-words text-[22px] font-semibold leading-tight tracking-[-0.01em] text-foreground sm:text-[26px]"
          style={SERIF}
        >
          {title}
        </h2>
        {description ? (
          <p className="mt-1.5 max-w-[62ch] text-[12.5px] leading-relaxed text-muted-foreground sm:text-[13px]">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Article cards                                                              */
/* -------------------------------------------------------------------------- */

function NoteFlags({ note, className }) {
  return (
    <>
      {note.pinned ? (
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full border border-brand/25 bg-brand/10 px-2 py-0.5 text-[10px] font-medium text-brand',
            className,
          )}
        >
          <Pin size={10} className="fill-current" />
          置顶
        </span>
      ) : null}
      {note.isPublic === false ? (
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 text-[10px] font-medium text-muted-foreground',
            className,
          )}
        >
          <Lock size={10} />
          草稿
        </span>
      ) : null}
    </>
  );
}

/** Grid card used in the article archive. The whole card is one accessible button. */
export function EssayCard({ note, folderPath, author, onOpen }) {
  if (!note) return null;
  const tags = (note.tags || []).slice(0, 4);
  const more = Math.max(0, (note.tags || []).length - tags.length);
  return (
    <article className="group relative flex h-full w-full min-w-0 flex-col rounded-2xl border border-border/80 bg-card p-5 text-left transition-[border-color,box-shadow,transform] duration-200 hover:border-brand/40 hover:shadow-[0_24px_50px_-32px_var(--shadow-color)] motion-safe:hover:-translate-y-0.5 sm:p-6">
      <button
        type="button"
        onClick={() => onOpen?.(note.id)}
        aria-label={`阅读《${note.title || '未命名文章'}》`}
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-inset"
      />
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-muted-foreground">
        <NoteFlags note={note} />
        {folderPath ? (
          <span className="inline-flex min-w-0 max-w-full items-center gap-1">
            <FolderIcon size={11} className="shrink-0" />
            <span className="truncate">{folderPath}</span>
          </span>
        ) : null}
      </div>

      <h3
        className="mt-3 line-clamp-2 break-words text-[19px] font-semibold leading-snug tracking-[-0.01em] text-foreground transition-colors duration-200 group-hover:text-brand sm:text-[20px]"
        style={SERIF}
      >
        {note.title || '未命名文章'}
      </h3>
      {note.excerpt ? (
        <p className="mt-2 line-clamp-3 break-words text-[13px] leading-relaxed text-muted-foreground">{note.excerpt}</p>
      ) : null}

      <div className="mt-auto pt-5">
        {tags.length ? (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <span
                key={tag}
                className="max-w-full truncate rounded-full border border-border/70 bg-surface px-2 py-0.5 text-[10.5px] text-muted-foreground"
              >
                #{tag}
              </span>
            ))}
            {more > 0 ? <span className="px-1 text-[10.5px] text-muted-foreground/70">+{more}</span> : null}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="tabular-nums">{formatDate(note.updatedAt)}</span>
          <span className="inline-flex items-center gap-1">
            <Clock size={11} />
            {note.readingMinutes || 1} 分钟
          </span>
          {author ? <span className="max-w-full truncate">{author}</span> : null}
        </div>
      </div>
    </article>
  );
}

/** Editorial row used in the "latest articles" list on the home page. */
export function EssayRow({ note, index = 0, seriesName, folderPath, onOpen }) {
  if (!note) return null;
  return (
    <button
      type="button"
      onClick={() => onOpen?.(note.id)}
      className="group flex w-full min-w-0 items-start gap-3 rounded-xl px-2 py-5 text-left transition-colors hover:bg-surface/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45 sm:gap-5 sm:px-3"
    >
      <span
        className="mt-1 hidden w-8 shrink-0 text-right text-[20px] font-medium leading-none text-muted-foreground/45 transition-colors group-hover:text-brand/70 sm:block"
        style={SERIF}
        aria-hidden="true"
      >
        {String(index + 1).padStart(2, '0')}
      </span>
      <span className="min-w-0 flex-1">
        <span className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-muted-foreground">
          <NoteFlags note={note} />
          {seriesName ? (
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
              <BookOpen size={11} className="text-brand" />
              {seriesName}
            </span>
          ) : folderPath ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <FolderIcon size={11} className="shrink-0" />
              <span className="truncate">{folderPath}</span>
            </span>
          ) : null}
        </span>
        <span className="block">
          <span
            className="block break-words text-[18px] font-semibold leading-snug tracking-[-0.01em] text-foreground transition-colors group-hover:text-brand sm:text-[20px]"
            style={SERIF}
          >
            {note.title || '未命名文章'}
          </span>
        </span>
        {note.excerpt ? (
          <span className="mt-1.5 line-clamp-2 break-words text-[12.5px] leading-relaxed text-muted-foreground">
            {note.excerpt}
          </span>
        ) : null}
        <span className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="tabular-nums">{formatDate(note.updatedAt)}</span>
          <span className="inline-flex items-center gap-1">
            <Clock size={11} />
            {note.readingMinutes || 1} 分钟
          </span>
          {(note.tags || []).slice(0, 3).map((tag) => (
            <span key={tag} className="max-w-full truncate text-muted-foreground/80">
              #{tag}
            </span>
          ))}
          {note.tags && note.tags.length > 3 ? (
            <span className="text-muted-foreground/60">+{note.tags.length - 3}</span>
          ) : null}
        </span>
      </span>
      <ArrowRight
        size={16}
        className="mt-1.5 hidden shrink-0 text-muted-foreground/30 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-brand sm:block"
        aria-hidden="true"
      />
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/*  Series "book spine" card                                                   */
/* -------------------------------------------------------------------------- */

export function SeriesBookCard({ series, onOpen, limit = 0 }) {
  if (!series) return null;
  const tone = seriesTone(series.name);
  const chapters = Array.isArray(series.notes) ? series.notes : [];
  const shown = limit > 0 ? chapters.slice(0, limit) : chapters;
  const rest = Math.max(0, chapters.length - shown.length);

  return (
    <article className="relative flex h-full min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-card transition-[border-color,box-shadow] duration-200 hover:border-border hover:shadow-[0_24px_50px_-34px_var(--shadow-color)]">
      <div
        aria-hidden="true"
        className="w-[5px] shrink-0 self-stretch"
        style={{ background: `linear-gradient(180deg, ${tone.dot}, color-mix(in srgb, ${tone.dot} 28%, transparent))` }}
      />
      <div className="flex min-w-0 flex-1 flex-col p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              专题 · 共 {chapters.length} 章
            </div>
            <h3
              className="mt-1.5 line-clamp-2 break-words text-[20px] font-semibold leading-snug tracking-[-0.01em] text-foreground"
              style={SERIF}
            >
              {series.name || '未命名专题'}
            </h3>
          </div>
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/70 bg-surface text-muted-foreground"
            aria-hidden="true"
          >
            <BookOpen size={15} />
          </span>
        </div>

        {chapters.length ? (
          <ol className="mt-4 min-w-0 space-y-0.5">
            {shown.map((chapter, idx) => (
              <li key={chapter.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => onOpen?.(chapter.id)}
                  className="group/ch flex w-full min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-2 text-left transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                >
                  <span
                    className="w-6 shrink-0 text-right font-mono text-[10.5px] tabular-nums text-muted-foreground/70"
                    aria-hidden="true"
                  >
                    {padOrder(chapter.seriesOrder, idx + 1)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-foreground/85 transition-colors group-hover/ch:text-brand">
                    {chapter.title || '未命名章节'}
                  </span>
                  <ArrowRight
                    size={13}
                    className="shrink-0 text-muted-foreground/25 transition-all duration-200 group-hover/ch:translate-x-0.5 group-hover/ch:text-brand"
                    aria-hidden="true"
                  />
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 text-[12.5px] text-muted-foreground">这个专题下暂时没有可读的章节。</p>
        )}

        {rest > 0 ? (
          <div className="mt-1 pl-2 text-[11.5px] text-muted-foreground">还有 {rest} 章未展开</div>
        ) : null}

        <div className="mt-auto pt-4">
          {chapters.length ? (
            <button
              type="button"
              onClick={() => onOpen?.(chapters[0].id)}
              className="inline-flex items-center gap-1.5 rounded-md text-[12.5px] font-medium text-brand transition-opacity hover:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              从第一章开始
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/*  Spark (sticky note) card                                                   */
/* -------------------------------------------------------------------------- */

export function SparkCard({ spark, compact = false }) {
  if (!spark) return null;
  const tone = sparkTone(spark.color);
  const tags = Array.isArray(spark.tags) ? spark.tags : [];
  const when = relativeTime(spark.updatedAt || spark.createdAt);
  return (
    <article
      className="relative min-w-0 overflow-hidden rounded-2xl border p-4 sm:p-5"
      style={toneSurface(tone)}
    >
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[2px]"
        style={{ background: `linear-gradient(90deg, ${tone.dot}, transparent 88%)`, opacity: 0.8 }}
      />
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: tone.dot }} aria-hidden="true" />
          <span className="truncate">{when || '闪念'}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {spark.isPublic === false ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-background/40 px-1.5 py-0.5 text-[9.5px] text-muted-foreground">
              <Lock size={9} />
              私密
            </span>
          ) : null}
          {spark.pinned ? (
            <span className="inline-flex items-center text-brand" title="置顶">
              <Pin size={11} className="fill-current" aria-hidden="true" />
              <span className="sr-only">置顶</span>
            </span>
          ) : null}
        </span>
      </div>

      <p
        className={cn(
          'whitespace-pre-wrap break-words text-[13.5px] leading-[1.75] text-foreground/90',
          compact && 'line-clamp-4',
        )}
      >
        {spark.content || ''}
      </p>

      {tags.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="max-w-full truncate rounded-full px-2 py-0.5 text-[10.5px] text-muted-foreground"
              style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 6%, transparent)' }}
            >
              #{tag}
            </span>
          ))}
        </div>
      ) : null}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/*  Tag cloud                                                                  */
/* -------------------------------------------------------------------------- */

export function TagCloud({ tags = [], onTag, activeTag, limit = 0 }) {
  const list = limit > 0 ? tags.slice(0, limit) : tags;
  if (!list.length) return null;
  const counts = list.map((item) => Number(item.count) || 1);
  const max = Math.max(...counts);
  const min = Math.min(...counts);
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
      {list.map(({ tag, count }) => {
        const weight = max === min ? 0.4 : ((Number(count) || 1) - min) / (max - min);
        const size = 12 + Math.round(weight * 6);
        const active = activeTag === tag;
        return (
          <button
            key={tag}
            type="button"
            onClick={() => onTag?.(tag)}
            title={`${count} 篇相关内容`}
            className={cn(
              'inline-flex max-w-full items-baseline gap-1 rounded-md px-0.5 text-left leading-snug transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
              active ? 'text-brand' : 'text-foreground/75',
            )}
            style={{ fontSize: `${size}px`, ...SERIF }}
          >
            <span className="break-words">#{tag}</span>
            <span className="shrink-0 font-sans text-[9.5px] tabular-nums text-muted-foreground/70">{count}</span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Featured bookmark                                                          */
/* -------------------------------------------------------------------------- */

function siteHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function FeaturedLink({ item, compact = false }) {
  const [iconFailed, setIconFailed] = useState(false);
  if (!item) return null;
  const rawUrl = String(item.url || '');
  const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
  const host = siteHost(href);
  const tags = (item.tags || []).slice(0, compact ? 2 : 4);

  const favicon = (
    <span
      className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-surface"
      aria-hidden="true"
    >
      <Globe size={15} className="text-muted-foreground" />
      {item.favicon && !iconFailed ? (
        <img
          src={item.favicon}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full object-contain p-1.5"
          onError={() => setIconFailed(true)}
        />
      ) : null}
    </span>
  );

  const body = (
    <>
      <span className="flex min-w-0 flex-1 items-start gap-3">
        {favicon}
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'block break-words text-[14.5px] font-semibold leading-snug text-foreground transition-colors group-hover:text-brand',
              compact ? 'line-clamp-1' : 'line-clamp-2',
            )}
            style={SERIF}
          >
            {item.title || host || '未命名收藏'}
          </span>
          {!compact && item.description ? (
            <span className="mt-1.5 line-clamp-2 break-words text-[12px] leading-relaxed text-muted-foreground">
              {item.description}
            </span>
          ) : null}
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-muted-foreground">
            {host ? <span className="max-w-full truncate">{host}</span> : null}
            {tags.map((tag) => (
              <span key={tag} className="max-w-full truncate text-muted-foreground/70">
                #{tag}
              </span>
            ))}
          </span>
        </span>
        <ArrowUpRight
          size={14}
          className="mt-1 shrink-0 text-muted-foreground/40 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand"
          aria-hidden="true"
        />
      </span>
    </>
  );

  const shellClass = cn(
    'group flex w-full min-w-0 items-start rounded-2xl border border-border/70 bg-card text-left transition-[border-color,background-color] duration-200',
    compact ? 'px-3 py-2.5 hover:border-brand/35 hover:bg-surface/60' : 'p-4 hover:border-brand/40 hover:bg-surface/50',
  );

  if (!href) {
    return <div className={shellClass}>{body}</div>;
  }

  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={shellClass} title={item.description || item.title || href}>
      {body}
    </a>
  );
}
