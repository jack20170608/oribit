'use client';

import { useId, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bookmark as BookmarkIcon,
  CalendarDays,
  CircleCheckBig,
  Clock3,
  Database,
  FileText,
  FolderTree,
  Globe2,
  HardDrive,
  Images,
  Layers,
  ListChecks,
  Sparkles,
  StickyNote,
  Tags,
  TrendingUp,
  UsersRound,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import { Button, EmptyState, SectionTitle } from '@/components/ui/index.js';
import { formatBytes, relativeTime } from '@/lib/api.js';
import { cn } from '@/lib/utils.js';

function StatTile({ icon: Icon, label, value, sub, tone = 'text-muted-foreground' }) {
  return (
    <div className="min-w-0 rounded-[16px] border border-border/70 bg-card/55 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[10.5px] font-medium text-muted-foreground">{label}</span>
        <span className={cn('shrink-0', tone)}>
          <Icon size={13} />
        </span>
      </div>
      <div className="mt-1.5 truncate text-[19px] font-semibold leading-tight tracking-tight text-foreground tabular-nums" title={String(value)}>
        {value}
      </div>
      <div className="mt-0.5 h-3.5 truncate text-[10px] leading-[14px] text-muted-foreground">{sub || ''}</div>
    </div>
  );
}

function ActivityChart({ trend }) {
  const gradientId = useId().replace(/:/g, '');
  const [hover, setHover] = useState(-1);
  const data = Array.isArray(trend) ? trend : [];
  const W = 640;
  const H = 248;
  const pad = { l: 34, r: 16, t: 16, b: 30 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const n = data.length;

  const maxVal = Math.max(0, ...data.map((d) => Math.max(Number(d.updated) || 0, Number(d.created) || 0)));
  const step = Math.max(1, Math.ceil(maxVal / 4));
  const yMax = step * 4;
  const xAt = (i) => (n <= 1 ? pad.l + innerW / 2 : pad.l + (innerW * i) / (n - 1));
  const yAt = (v) => pad.t + innerH - (innerH * Math.min(Math.max(Number(v) || 0, 0), yMax)) / yMax;
  const linePath = (key) =>
    data.map((d, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)} ${yAt(d[key]).toFixed(1)}`).join(' ');
  const updatedPath = linePath('updated');
  const createdPath = linePath('created');
  const baseline = (pad.t + innerH).toFixed(1);
  const areaPath =
    n > 0 ? `${updatedPath} L${xAt(n - 1).toFixed(1)} ${baseline} L${xAt(0).toFixed(1)} ${baseline} Z` : '';
  const ticks = [0, 1, 2, 3, 4].map((k) => k * step);
  const hoverData = hover >= 0 && hover < n ? data[hover] : null;
  const labelStep = n > 10 ? 2 : 1;
  const lastParity = n > 0 ? (n - 1) % labelStep : 0;

  const bands = data.map((d, i) => {
    const left = i === 0 ? pad.l : (xAt(i - 1) + xAt(i)) / 2;
    const right = i === n - 1 ? W - pad.r : (xAt(i) + xAt(i + 1)) / 2;
    return { left, right };
  });

  const tooltipW = 128;
  let tooltipX = hover >= 0 ? xAt(hover) + 10 : 0;
  if (hover >= 0 && tooltipX + tooltipW > W - 4) tooltipX = xAt(hover) - 10 - tooltipW;
  tooltipX = Math.max(pad.l, tooltipX);

  const ariaLabel =
    n > 0
      ? `近 14 天笔记活跃度折线图。${data.map((d) => `${String(d.date || '').slice(5)} 更新 ${d.updated} 新建 ${d.created}`).join('；')}`
      : '近 14 天笔记活跃度折线图（暂无数据）';

  return (
    <div className="min-w-0">
      <div className="w-full min-w-0">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="xMidYMid meet"
          className="h-auto w-full min-w-0"
          role="img"
          aria-label={ariaLabel}
          onMouseLeave={() => setHover(-1)}
        >
          <defs>
            <linearGradient id={`orbit-ins-area-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brand)" stopOpacity="0.3" />
              <stop offset="100%" stopColor="var(--brand)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={pad.l}
                x2={W - pad.r}
                y1={yAt(tick)}
                y2={yAt(tick)}
                stroke="var(--border)"
                strokeOpacity="0.75"
                strokeDasharray={tick === 0 ? undefined : '3 5'}
              />
              <text x={pad.l - 8} y={yAt(tick) + 3.5} textAnchor="end" fontSize="10" fill="var(--muted-foreground)">
                {tick}
              </text>
            </g>
          ))}

          {data.map((d, i) =>
            i % labelStep === lastParity ? (
              <text
                key={d.date}
                x={xAt(i)}
                y={H - 8}
                textAnchor="middle"
                fontSize="10"
                fill="var(--muted-foreground)"
              >
                {String(d.date || '').slice(5)}
              </text>
            ) : null,
          )}

          {areaPath ? <path d={areaPath} fill={`url(#orbit-ins-area-${gradientId})`} /> : null}
          {createdPath ? (
            <path
              d={createdPath}
              fill="none"
              stroke="var(--success)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="5 4"
            />
          ) : null}
          {updatedPath ? (
            <path
              d={updatedPath}
              fill="none"
              stroke="var(--brand)"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {n > 1 ? (
            <>
              <circle
                cx={xAt(n - 1)}
                cy={yAt(data[n - 1].updated)}
                r="3.2"
                fill="var(--brand)"
                stroke="var(--card)"
                strokeWidth="1.5"
              />
              <circle
                cx={xAt(n - 1)}
                cy={yAt(data[n - 1].created)}
                r="3"
                fill="var(--success)"
                stroke="var(--card)"
                strokeWidth="1.5"
              />
            </>
          ) : null}

          {hoverData ? (
            <g pointerEvents="none">
              <line
                x1={xAt(hover)}
                x2={xAt(hover)}
                y1={pad.t}
                y2={pad.t + innerH}
                stroke="var(--brand)"
                strokeOpacity="0.35"
                strokeWidth="1"
              />
              <circle
                cx={xAt(hover)}
                cy={yAt(hoverData.updated)}
                r="4"
                fill="var(--brand)"
                stroke="var(--card)"
                strokeWidth="1.5"
              />
              <circle
                cx={xAt(hover)}
                cy={yAt(hoverData.created)}
                r="3.6"
                fill="var(--success)"
                stroke="var(--card)"
                strokeWidth="1.5"
              />
              <rect
                x={tooltipX}
                y={pad.t + 2}
                width={tooltipW}
                height="44"
                rx="9"
                fill="var(--surface-elevated)"
                stroke="var(--border)"
              />
              <text x={tooltipX + 10} y={pad.t + 19} fontSize="10.5" fontWeight="600" fill="var(--foreground)">
                {String(hoverData.date || '')}
              </text>
              <text x={tooltipX + 10} y={pad.t + 35} fontSize="10" fill="var(--muted-foreground)">
                更新 {hoverData.updated} · 新建 {hoverData.created}
              </text>
            </g>
          ) : null}

          {/* Hover bands last so they sit above the strokes and areas. */}
          {data.map((d, i) => (
            <rect
              key={`band-${d.date}`}
              x={bands[i].left}
              y={pad.t}
              width={Math.max(0, bands[i].right - bands[i].left)}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onTouchStart={() => setHover(i)}
            />
          ))}
        </svg>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-brand" /> 更新
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-success" /> 新建
        </span>
        <span className="text-[10.5px] opacity-70">悬停查看每日明细</span>
      </div>

      <details className="mt-2">
        <summary className="cursor-pointer select-none text-[11px] text-muted-foreground transition-colors hover:text-foreground">
          查看数据表
        </summary>
        <div className="orbit-scroll mt-2 max-h-56 overflow-x-auto rounded-[10px] border border-border/60">
          <table className="w-full min-w-[240px] text-left text-[11px]">
            <thead className="text-muted-foreground">
              <tr>
                <th scope="col" className="px-2.5 py-1.5 font-medium">日期</th>
                <th scope="col" className="px-2.5 py-1.5 text-right font-medium">更新</th>
                <th scope="col" className="px-2.5 py-1.5 text-right font-medium">新建</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.date} className="border-t border-border/50">
                  <td className="px-2.5 py-1.5 text-foreground/85">{d.date}</td>
                  <td className="px-2.5 py-1.5 text-right tabular-nums text-foreground/85">{d.updated}</td>
                  <td className="px-2.5 py-1.5 text-right tabular-nums text-foreground/85">{d.created}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

const ACTIVITY_META = {
  note: { label: '笔记', icon: FileText, tone: 'text-brand' },
  bookmark: { label: '书签', icon: BookmarkIcon, tone: 'text-warning' },
  task: { label: '待办', icon: ListChecks, tone: 'text-success' },
  sticky: { label: '便利贴', icon: StickyNote, tone: 'text-brand' },
};

export default function InsightsView() {
  const { insights, navigate, openNote } = useWorkbench();
  const counts = insights?.counts || {};
  const trend = insights?.trend || [];
  const tags = insights?.tags || [];
  const series = insights?.series || [];
  const folders = insights?.folders || [];
  const recentActivity = insights?.recentActivity || [];
  const tasks = insights?.tasks || {};

  const totalItems =
    (counts.notes || 0) +
    (counts.bookmarks || 0) +
    (counts.tasks || 0) +
    (counts.stickies || 0) +
    (counts.contacts || 0) +
    (counts.assets || 0);

  const tasksTotal = tasks.total ?? counts.tasks ?? 0;
  const tasksDone = tasks.done ?? counts.tasksDone ?? 0;
  const tasksOpen = tasks.open ?? counts.tasksOpen ?? 0;
  const tasksOverdue = tasks.overdue ?? counts.tasksOverdue ?? 0;
  const tasksInProgress = tasks.inProgress || 0;
  const tasksToday = tasks.today || 0;
  const openCalm = Math.max(0, tasksOpen - tasksOverdue);
  const completionRate = tasksTotal > 0 ? Math.round((tasksDone / tasksTotal) * 100) : null;

  const taskSegments = [
    { key: 'done', label: '已完成', value: tasksDone, className: 'bg-success' },
    { key: 'open', label: '未逾期待办', value: openCalm, className: 'bg-brand' },
    { key: 'overdue', label: '已逾期', value: tasksOverdue, className: 'bg-destructive' },
  ].filter((seg) => seg.value > 0);

  const stats = [
    { label: '笔记总数', value: counts.notes || 0, icon: FileText, tone: 'text-brand' },
    { label: '公开笔记', value: counts.publicNotes || 0, icon: Globe2, tone: 'text-success' },
    { label: '书签', value: counts.bookmarks || 0, icon: BookmarkIcon, tone: 'text-warning' },
    {
      label: '任务完成率',
      value: completionRate === null ? '—' : `${completionRate}%`,
      sub: tasksTotal > 0 ? `${tasksDone}/${tasksTotal}` : '暂无任务',
      icon: CircleCheckBig,
      tone: 'text-success',
    },
    { label: '便利贴', value: counts.stickies || 0, icon: StickyNote, tone: 'text-brand' },
    { label: '联络人', value: counts.contacts || 0, icon: UsersRound, tone: 'text-warning' },
    { label: '资源', value: counts.assets || 0, icon: Images, tone: 'text-brand' },
    { label: '磁盘占用', value: formatBytes(counts.diskBytes || 0), icon: HardDrive, tone: 'text-muted-foreground' },
  ];

  const trendTotal = trend.reduce((sum, day) => sum + (day.updated || 0) + (day.created || 0), 0);
  const topTags = [...tags].sort((a, b) => b.count - a.count).slice(0, 30);
  const maxTagCount = Math.max(1, ...topTags.map((t) => t.count));
  const topSeries = [...series].sort((a, b) => b.count - a.count).slice(0, 10);
  const maxSeriesCount = Math.max(1, ...topSeries.map((s) => s.count));

  const folderRows = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const pathOf = (folder) => {
      const parts = [];
      let current = folder;
      let guard = 0;
      while (current && guard < 10) {
        parts.unshift(current.name || '未命名目录');
        current = current.parentId ? byId.get(current.parentId) : null;
        guard += 1;
      }
      return parts.join(' / ');
    };
    return folders
      .filter((f) => (f.noteCount || 0) > 0)
      .map((f) => ({ ...f, path: pathOf(f) || f.name || '未命名目录', noteCount: f.noteCount || 0 }))
      .sort((a, b) => b.noteCount - a.noteCount);
  }, [folders]);
  const topFolders = folderRows.slice(0, 8);
  const maxFolderCount = Math.max(1, ...topFolders.map((f) => f.noteCount));

  const recent = recentActivity.slice(0, 10);
  const openActivity = (item) => {
    if (item.type === 'note') openNote(item.id);
    else if (item.type === 'bookmark') navigate('bookmarks', { bookmarkId: item.id });
    else if (item.type === 'task') navigate('tasks', { taskId: item.id });
    else if (item.type === 'sticky') navigate('stickies', { stickyId: item.id });
  };

  return (
    <div className="orbit-scroll h-full">
      <div className="mx-auto w-full max-w-[1400px] px-4 pb-12 pt-5 sm:px-6 lg:px-8 lg:pt-7">
        {/* Header */}
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/60 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
              <BarChart3 size={11} /> Orbit Insights
            </div>
            <h2 className="text-balance text-[22px] font-semibold tracking-tight text-foreground sm:text-[26px]">数据统计</h2>
            <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted-foreground">
              不制造虚荣 KPI。这里只是把你写下的笔记、收藏的链接与完成的事情，安静地摊开来看。
            </p>
          </div>
          <div className="hidden items-center gap-2 text-[11px] text-muted-foreground sm:flex">
            <CalendarDays size={12} /> 近 14 天活跃度 · 随数据更新
          </div>
        </div>

        {/* Zero-state nudge */}
        {totalItems === 0 ? (
          <section className="orbit-panel mb-4 p-4 sm:p-5">
            <EmptyState
              icon={<Sparkles size={18} />}
              title="还没有可统计的内容"
              description="写第一篇笔记、收藏一个链接，或者添加一项待办，这里就会开始记录你的节奏。"
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button variant="primary" size="sm" onClick={() => navigate('notes')}>
                    <FileText size={13} /> 去写笔记
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => navigate('bookmarks')}>
                    <BookmarkIcon size={13} /> 添加书签
                  </Button>
                </div>
              }
            />
          </section>
        ) : null}

        {/* Overview tiles */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8">
          {stats.map((tile) => (
            <StatTile key={tile.label} {...tile} />
          ))}
        </div>

        {/* Activity + tasks */}
        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section className="orbit-panel min-w-0 p-4 sm:p-5">
            <SectionTitle sub="最近 14 天每天有更新的笔记与新建的笔记数量">
              <span className="inline-flex items-center gap-1.5">
                <TrendingUp size={13} className="text-brand" /> 活跃趋势
              </span>
            </SectionTitle>
            {trendTotal === 0 ? (
              <EmptyState
                compact
                icon={<TrendingUp size={17} />}
                title="这 14 天还没有笔记活动"
                description="写下或更新一篇笔记，趋势图就会从这里开始生长。"
                action={
                  <Button variant="outline" size="sm" onClick={() => navigate('notes')}>
                    <FileText size={13} /> 去写笔记
                  </Button>
                }
              />
            ) : (
              <ActivityChart trend={trend} />
            )}
          </section>

          <section className="orbit-panel min-w-0 p-4 sm:p-5">
            <SectionTitle sub="已完成、未逾期待办与逾期任务">
              <span className="inline-flex items-center gap-1.5">
                <ListChecks size={13} className="text-success" /> 待办状态
              </span>
            </SectionTitle>
            {tasksTotal === 0 ? (
              <EmptyState
                compact
                icon={<ListChecks size={17} />}
                title="还没有待办"
                description="添加一项任务，这里会显示完成与逾期的分布。"
                action={
                  <Button variant="outline" size="sm" onClick={() => navigate('tasks')}>
                    <ListChecks size={13} /> 去添加待办
                  </Button>
                }
              />
            ) : (
              <>
                <div
                  className="flex h-2.5 w-full overflow-hidden rounded-full bg-foreground/8"
                  role="img"
                  aria-label={`任务状态分布：已完成 ${tasksDone}，未逾期待办 ${openCalm}，逾期 ${tasksOverdue}`}
                >
                  {taskSegments.map((seg) => (
                    <div
                      key={seg.key}
                      className={cn('h-full first:rounded-l-full last:rounded-r-full', seg.className)}
                      style={{ width: `${(seg.value / Math.max(1, tasksTotal)) * 100}%` }}
                      title={`${seg.label} ${seg.value}`}
                    />
                  ))}
                </div>
                <div className="mt-3.5 space-y-2">
                  {[
                    { label: '已完成', value: tasksDone, dot: 'bg-success' },
                    { label: '未逾期待办', value: openCalm, dot: 'bg-brand' },
                    { label: '已逾期', value: tasksOverdue, dot: 'bg-destructive' },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center gap-2 text-[11.5px]">
                      <span className={cn('h-2 w-2 shrink-0 rounded-full', row.dot)} />
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">{row.label}</span>
                      <span className="shrink-0 tabular-nums text-foreground/85">{row.value}</span>
                      <span className="w-10 shrink-0 text-right text-[10.5px] tabular-nums text-muted-foreground">
                        {Math.round((row.value / Math.max(1, tasksTotal)) * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-3.5 flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card/60 px-2.5 py-1 text-[10.5px] text-muted-foreground">
                    总数 <span className="font-medium text-foreground/85">{tasksTotal}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card/60 px-2.5 py-1 text-[10.5px] text-muted-foreground">
                    进行中 <span className="font-medium text-foreground/85">{tasksInProgress}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card/60 px-2.5 py-1 text-[10.5px] text-muted-foreground">
                    今日到期 <span className="font-medium text-foreground/85">{tasksToday}</span>
                  </span>
                </div>
              </>
            )}
          </section>
        </div>

        {/* Tags + series */}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className="orbit-panel min-w-0 p-4 sm:p-5">
            <SectionTitle sub="按使用频次缩放字号，点击标签可跳到笔记搜索">
              <span className="inline-flex items-center gap-1.5">
                <Tags size={13} className="text-brand" /> 标签云
              </span>
            </SectionTitle>
            {topTags.length === 0 ? (
              <EmptyState
                compact
                icon={<Tags size={17} />}
                title="还没有标签"
                description="给笔记加上标签，它们会在这里聚成一朵云。"
              />
            ) : (
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
                {topTags.map((tag) => {
                  const ratio = tag.count / maxTagCount;
                  const fontSize = Math.round(11 + ratio * 10);
                  const isTop = ratio >= 0.65;
                  return (
                    <button
                      key={tag.tag}
                      type="button"
                      title={`#${tag.tag} · ${tag.count} 篇笔记`}
                      onClick={() => navigate('notes', { search: tag.tag })}
                      style={{ fontSize }}
                      className={cn(
                        'max-w-full truncate rounded-full px-1.5 py-0.5 font-medium leading-snug transition-colors hover:bg-brand/10 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
                        isTop ? 'text-brand' : 'text-foreground/80',
                      )}
                    >
                      #{tag.tag}
                      <span className="ml-1 align-middle text-[10px] font-normal text-muted-foreground">{tag.count}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {tags.length > 30 ? (
              <p className="mt-3 text-[10.5px] text-muted-foreground">仅显示使用最多的 30 个标签（共 {tags.length} 个）。</p>
            ) : null}
          </section>

          <section className="orbit-panel min-w-0 p-4 sm:p-5">
            <SectionTitle sub="按系列汇聚的笔记数量">
              <span className="inline-flex items-center gap-1.5">
                <Layers size={13} className="text-brand" /> 系列专栏
              </span>
            </SectionTitle>
            {topSeries.length === 0 ? (
              <EmptyState
                compact
                icon={<Layers size={17} />}
                title="还没有系列"
                description="在笔记里填写「系列」，同一主题的写作进度会在这里汇总。"
              />
            ) : (
              <div className="space-y-2.5">
                {topSeries.map((item) => (
                  <div key={item.name} className="min-w-0">
                    <div className="flex items-center justify-between gap-2 text-[11.5px]">
                      <span className="min-w-0 truncate font-medium text-foreground/90" title={item.name}>
                        {item.name}
                      </span>
                      <span className="shrink-0 text-[10.5px] tabular-nums text-muted-foreground">
                        {item.count} 篇
                        {item.publicCount ? ` · 公开 ${item.publicCount}` : ''}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-foreground/8">
                      <div
                        className="h-full rounded-full bg-brand transition-[width] duration-500"
                        style={{ width: `${Math.max(4, Math.round((item.count / maxSeriesCount) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
                {series.length > topSeries.length ? (
                  <p className="pt-1 text-[10.5px] text-muted-foreground">
                    仅显示前 {topSeries.length} 个系列（共 {series.length} 个）。
                  </p>
                ) : null}
              </div>
            )}
          </section>
        </div>

        {/* Folders + recent activity */}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className="orbit-panel min-w-0 p-4 sm:p-5">
            <SectionTitle sub={folderRows.length ? `共 ${folderRows.length} 个有笔记的目录` : '按目录分布的笔记数量'}>
              <span className="inline-flex items-center gap-1.5">
                <FolderTree size={13} className="text-warning" /> 目录分布
              </span>
            </SectionTitle>
            {topFolders.length === 0 ? (
              <EmptyState
                compact
                icon={<FolderTree size={17} />}
                title="还没有带笔记的目录"
                description="把笔记归入目录后，这里会显示知识库的分布形状。"
              />
            ) : (
              <div className="space-y-2.5">
                {topFolders.map((folder) => (
                  <div key={folder.id} className="min-w-0">
                    <div className="flex items-center justify-between gap-2 text-[11.5px]">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ background: folder.color || 'var(--brand)' }}
                        />
                        <span className="min-w-0 truncate font-medium text-foreground/90" title={folder.path}>
                          {folder.path}
                        </span>
                      </span>
                      <span className="shrink-0 text-[10.5px] tabular-nums text-muted-foreground">{folder.noteCount} 篇</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-foreground/8">
                      <div
                        className="h-full rounded-full transition-[width] duration-500"
                        style={{
                          width: `${Math.max(4, Math.round((folder.noteCount / maxFolderCount) * 100))}%`,
                          background: folder.color || 'var(--brand)',
                        }}
                      />
                    </div>
                  </div>
                ))}
                {folderRows.length > topFolders.length ? (
                  <p className="pt-1 text-[10.5px] text-muted-foreground">
                    仅显示笔记最多的 {topFolders.length} 个目录。
                  </p>
                ) : null}
              </div>
            )}
          </section>

          <section className="orbit-panel min-w-0 p-4 sm:p-5">
            <SectionTitle sub="最近被修改的笔记、书签、待办与便利贴">
              <span className="inline-flex items-center gap-1.5">
                <Clock3 size={13} className="text-brand" /> 最近动态
              </span>
            </SectionTitle>
            {recent.length === 0 ? (
              <EmptyState
                compact
                icon={<Clock3 size={17} />}
                title="暂无动态"
                description="开始记录之后，最近的修改会在这里按时间排列。"
              />
            ) : (
              <div className="-mx-1.5 space-y-0.5">
                {recent.map((item) => {
                  const meta = ACTIVITY_META[item.type] || ACTIVITY_META.note;
                  const Icon = meta.icon;
                  return (
                    <button
                      key={`${item.type}:${item.id}`}
                      type="button"
                      onClick={() => openActivity(item)}
                      title={item.title || '未命名'}
                      className="group flex w-full items-center gap-2.5 rounded-[11px] px-2.5 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                    >
                      <span
                        className={cn(
                          'flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] border border-border/70 bg-card/60',
                          meta.tone,
                        )}
                      >
                        <Icon size={13} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-medium text-foreground group-hover:text-brand">
                          {item.title || '未命名'}
                        </span>
                        <span className="mt-0.5 block truncate text-[10.5px] text-muted-foreground">
                          {meta.label} · {relativeTime(item.updatedAt)}
                        </span>
                      </span>
                      <ArrowRight size={12} className="shrink-0 text-muted-foreground/0 transition-colors group-hover:text-muted-foreground" />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Storage */}
        <section className="orbit-panel mt-4 min-w-0 p-4 sm:p-5">
          <SectionTitle
            sub="全部数据都以纯文本与原始文件保存在本机磁盘，随时可以打包带走"
            action={
              <Button variant="outline" size="sm" onClick={() => navigate('settings')}>
                <Database size={13} /> 存储与备份
              </Button>
            }
          >
            <span className="inline-flex items-center gap-1.5">
              <HardDrive size={13} className="text-brand" /> 本地存储与数据结构
            </span>
          </SectionTitle>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">本地数据占用</div>
              <div className="mt-1 text-[26px] font-semibold leading-none tracking-tight text-foreground tabular-nums">
                {formatBytes(counts.diskBytes || 0)}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-muted-foreground">
              <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card/60 px-2.5 py-1">
                <FileText size={11} /> {counts.folders || 0} 个目录
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card/60 px-2.5 py-1">
                <BookmarkIcon size={11} /> {counts.bookmarkGroups || 0} 个书签分组
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card/60 px-2.5 py-1">
                <Layers size={11} /> {counts.series || 0} 个系列
              </span>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: '笔记', value: counts.notes || 0, icon: FileText },
              { label: '书签', value: counts.bookmarks || 0, icon: BookmarkIcon },
              { label: '待办', value: counts.tasks || 0, icon: ListChecks },
              { label: '便利贴', value: counts.stickies || 0, icon: StickyNote },
              { label: '联络', value: counts.contacts || 0, icon: UsersRound },
              { label: '资源', value: counts.assets || 0, icon: Images },
            ].map((row) => {
              const Icon = row.icon;
              return (
                <div
                  key={row.label}
                  className="flex min-w-0 items-center gap-2 rounded-[12px] border border-border/70 bg-card/45 px-2.5 py-2"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-brand/10 text-brand">
                    <Icon size={13} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[10px] text-muted-foreground">{row.label}</span>
                    <span className="block truncate text-[13px] font-semibold tabular-nums text-foreground">{row.value}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
