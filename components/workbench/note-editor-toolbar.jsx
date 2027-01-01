'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Heading1,
  Type,
  Heading2,
  Heading3,
  Bold,
  Italic,
  Strikethrough,
  Highlighter,
  Code,
  FileCode2,
  Sigma,
  GitBranch,
  Quote,
  List,
  ListOrdered,
  CheckSquare,
  Minus,
  ImagePlus,
  Paperclip,
  Table2,
  Lightbulb,
  Link2,
  Search,
  Hash,
  ListTree,
  Download,
  Pencil,
  Columns2,
  Eye,
  Maximize2,
  Minimize2,
  LayoutTemplate,
  Loader2,
  ChevronDown,
  Info,
  AlertCircle,
  AlertTriangle,
  ShieldAlert,
  ChevronRight,
  Bookmark as BookmarkIcon,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import { NOTE_TEMPLATES } from '@/lib/note-templates.js';
import { cn } from '@/lib/utils.js';

const CALLOUTS = [
  { type: 'note', label: 'NOTE', desc: '说明 / 备注', icon: Info, color: 'text-sky-400' },
  { type: 'tip', label: 'TIP', desc: '技巧与建议', icon: Lightbulb, color: 'text-emerald-400' },
  { type: 'important', label: 'IMPORTANT', desc: '重要信息', icon: AlertCircle, color: 'text-violet-400' },
  { type: 'warning', label: 'WARNING', desc: '警告', icon: AlertTriangle, color: 'text-amber-400' },
  { type: 'caution', label: 'CAUTION', desc: '危险 / 谨慎', icon: ShieldAlert, color: 'text-rose-400' },
  { type: 'note', folded: true, label: '折叠详情', desc: '默认折叠的 NOTE 块', icon: ChevronRight, color: 'text-muted-foreground' },
];

function ToolButton({ icon: Icon, iconClassName, title, onClick, active, className, children, disabled }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active ? true : undefined}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-45',
        active && 'bg-brand/15 text-brand hover:bg-brand/20 hover:text-brand',
        className,
      )}
    >
      {Icon ? <Icon size={15} strokeWidth={1.75} className={cn('shrink-0', iconClassName)} /> : null}
      {children}
    </button>
  );
}

function HeadingChip({ level, title, onClick, active }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active ? true : undefined}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-sans text-xs font-bold tracking-tight transition-colors',
        active
          ? 'bg-brand/15 text-brand hover:bg-brand/20'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
      )}
    >
      <span>H</span>
      <span className="mt-0.5 text-[9px] font-bold leading-none">{level}</span>
    </button>
  );
}

function Divider({ className }) {
  return <span className={cn('mx-1 h-4 w-px shrink-0 bg-border/85', className)} />;
}

/**
 * relative z-30 Markdown toolbar. Every button prevents mousedown focus theft so
 * the CodeMirror selection stays intact while formatting. Dropdowns are anchored
 * in their own `relative` wrapper with `top-8 z-40`.
 */
export default function NoteEditorToolbar({
  viewMode,
  onChangeViewMode,
  zen,
  onToggleZen,
  lineNumbers,
  onToggleLineNumbers,
  onFind,
  onOpenOutline,
  outlineOpen = false,
  outlineCount,
  activeFormats = {},
  onFormat,
  onInsertTable,
  onInsertCallout,
  onInsertBookmark,
  onApplyTemplate,
  onUploadImage,
  onUploadAttachment,
  onOpenAssets,
  onExportMd,
  onExportZip,
  uploading = false,
}) {
  const { bookmarks } = useWorkbench();
  const [openMenu, setOpenMenu] = useState(null);
  const [tableHover, setTableHover] = useState({ rows: 0, cols: 0 });
  const [bookmarkQuery, setBookmarkQuery] = useState('');
  const rootRef = useRef(null);
  const bookmarkInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const attachInputRef = useRef(null);

  // Close any open dropdown on outside mousedown or Escape.
  useEffect(() => {
    if (!openMenu) return undefined;
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpenMenu(null);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  useEffect(() => {
    if (openMenu === 'bookmark') {
      setBookmarkQuery('');
      const t = setTimeout(() => bookmarkInputRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [openMenu]);

  const toggleMenu = (key) => setOpenMenu((cur) => (cur === key ? null : key));

  const filteredBookmarks = useMemo(() => {
    const q = bookmarkQuery.trim().toLowerCase();
    return (bookmarks || [])
      .filter((b) => !q || `${b.title} ${b.url}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [bookmarks, bookmarkQuery]);

  const format = (kind) => {
    onFormat?.(kind);
  };

  return (
    <div
      ref={rootRef}
      className="editor-tools relative z-30 flex shrink-0 flex-wrap items-center gap-y-1 gap-x-0.5 border-b border-border bg-surface/65 px-2.5 py-1.5"
    >
      {/* ---- Ultra-narrow compact formatting dropdown (visible <= 520px container width) ---- */}
      <div className="tool-popup tool-compact-format relative">
        <ToolButton
          icon={Type}
          title="文本格式"
          active={openMenu === 'format' || Object.values(activeFormats).some(Boolean)}
          onClick={() => toggleMenu('format')}
        >
          <span className="tool-label">格式</span><ChevronDown size={10} />
        </ToolButton>
        {openMenu === 'format' && (
          <div className="animate-pop absolute left-0 top-8 z-40 grid w-[270px] grid-cols-2 gap-0.5 rounded-lg border border-border bg-popover p-1.5 shadow-xl">
            {[
              ['h1', '一级标题', Heading1], ['h2', '二级标题', Heading2], ['h3', '三级标题', Heading3],
              ['bold', '粗体 (⌘B)', Bold], ['italic', '斜体 (⌘I)', Italic],
              ['strike', '删除线', Strikethrough], ['highlight', '重点高亮', Highlighter], ['inlineCode', '行内代码', Code],
              ['codeBlock', '代码块', FileCode2], ['math', '数学公式', Sigma], ['mermaid', 'Mermaid 流程图', GitBranch],
              ['quote', '引用', Quote], ['ul', '无序列表', List], ['ol', '有序列表', ListOrdered],
              ['todo', '待办复选框 (- [ ])', CheckSquare], ['hr', '分割线', Minus],
            ].map(([action, label, icon]) => (
              <ToolButton
                key={action}
                icon={icon}
                active={!!activeFormats[action]}
                className="h-(--control-height) justify-start gap-2 text-md"
                title={label}
                onClick={() => { format(action); setOpenMenu(null); }}
              >
                {label}
              </ToolButton>
            ))}
          </div>
        )}
      </div>

      {/* ---- Desktop flat Markdown toolbar (matches reference screenshot) ---- */}
      <div className="tool-flat-group">
        {/* Group 1: Headings */}
        <HeadingChip level={1} title="一级标题 (# )" active={!!activeFormats.h1} onClick={() => format('h1')} />
        <HeadingChip level={2} title="二级标题 (## )" active={!!activeFormats.h2} onClick={() => format('h2')} />
        <HeadingChip level={3} title="三级标题 (### )" active={!!activeFormats.h3} onClick={() => format('h3')} />
        <Divider />

        {/* Group 2: Inline styles */}
        <ToolButton icon={Bold} title="粗体 (⌘B)" active={!!activeFormats.bold} onClick={() => format('bold')} />
        <ToolButton icon={Italic} title="斜体 (⌘I)" active={!!activeFormats.italic} onClick={() => format('italic')} />
        <ToolButton icon={Strikethrough} title="删除线 (~~)" active={!!activeFormats.strike} onClick={() => format('strike')} />
        <ToolButton icon={Highlighter} title="重点高亮 (==)" active={!!activeFormats.highlight} onClick={() => format('highlight')} />
        <ToolButton icon={Code} title="行内代码 (`)" active={!!activeFormats.inlineCode} onClick={() => format('inlineCode')} />
        <Divider />

        {/* Group 3: Blocks, math, mermaid & lists */}
        <ToolButton icon={FileCode2} title="代码块 (```)" active={!!activeFormats.codeBlock} onClick={() => format('codeBlock')} />
        <ToolButton icon={Sigma} title="数学公式 (KaTeX)" onClick={() => format('math')} />
        <ToolButton icon={GitBranch} title="Mermaid 流程图" onClick={() => format('mermaid')} />
        <ToolButton icon={Quote} title="引用 (> )" active={!!activeFormats.quote} onClick={() => format('quote')} />
        <ToolButton icon={List} title="无序列表 (- )" active={!!activeFormats.ul} onClick={() => format('ul')} />
        <ToolButton icon={ListOrdered} title="有序列表 (1. )" active={!!activeFormats.ol} onClick={() => format('ol')} />
        <ToolButton icon={CheckSquare} title="待办复选框 (- [ ])" active={!!activeFormats.todo} onClick={() => format('todo')} />
        <ToolButton icon={Minus} title="分割线 (---)" onClick={() => format('hr')} />
        <Divider />
      </div>

      {/* ---- Group 4: Media & Rich inserts ---- */}
      <ToolButton icon={ImagePlus} title="上传图片（或 ⌘V 粘贴截图）" onClick={() => imageInputRef.current?.click()} disabled={uploading} />
      <ToolButton icon={Paperclip} title="上传附件（PDF / 文档 / 压缩包）" onClick={() => attachInputRef.current?.click()} disabled={uploading} />
      {uploading ? <Loader2 size={13} className="mx-1 animate-spin-slow text-brand" /> : null}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length) onUploadImage?.(files);
        }}
      />
      <input
        ref={attachInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length) onUploadAttachment?.(files);
        }}
      />

      {/* ---- Table picker ---- */}
      <div className="tool-popup relative">
        <ToolButton icon={Table2} title="插入 GFM 表格（6×6 网格）" active={openMenu === 'table'} onClick={() => toggleMenu('table')} className="px-2">
          <span className="tool-action-label">表格</span>
        </ToolButton>
        {openMenu === 'table' ? (
          <div className="animate-pop absolute left-0 top-8 z-40 w-52 rounded-lg border border-border bg-popover p-2.5 shadow-xl">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">插入表格</span>
              <span className="font-mono text-xs tabular-nums">
                {tableHover.rows ? `表头×${tableHover.rows}行 × ${tableHover.cols}列` : '表头×行 × 列'}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1" role="grid" aria-label="表格大小选择器" onMouseLeave={() => setTableHover({ rows: 0, cols: 0 })}>
              {Array.from({ length: 6 }).map((_, r) =>
                Array.from({ length: 6 }).map((__, c) => {
                  const active = r < tableHover.rows && c < tableHover.cols;
                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      aria-label={`插入 ${r + 1} 行 ${c + 1} 列表格`}
                      title={`${r + 1} 行 × ${c + 1} 列`}
                      onMouseEnter={() => setTableHover({ rows: r + 1, cols: c + 1 })}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onInsertTable?.(r + 1, c + 1);
                        setOpenMenu(null);
                        setTableHover({ rows: 0, cols: 0 });
                      }}
                      className={cn(
                        'h-5 rounded-[3px] border transition-colors',
                        active ? 'border-brand/70 bg-brand/55' : 'border-border/80 bg-card hover:border-brand/50 hover:bg-brand/15',
                      )}
                    />
                  );
                }),
              )}
            </div>
            <div className="mt-2 text-sm leading-relaxed text-muted-foreground">点击网格即插入标准 GFM 表格（自动补空行）</div>
          </div>
        ) : null}
      </div>

      {/* ---- Callout picker ---- */}
      <div className="tool-popup relative">
        <ToolButton icon={Lightbulb} title="插入 Callout 提示框" active={openMenu === 'callout'} onClick={() => toggleMenu('callout')} className="px-2">
          <span className="tool-action-label">Callout</span>
        </ToolButton>
        {openMenu === 'callout' ? (
          <div className="animate-pop absolute left-0 top-8 z-40 w-48 rounded-lg border border-border bg-popover p-1 shadow-xl">
            {CALLOUTS.map((item, idx) => (
              <button
                key={`${item.type}-${idx}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onInsertCallout?.(item.type, !!item.folded);
                  setOpenMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent"
              >
                <item.icon size={13} strokeWidth={1.75} className={cn('shrink-0', item.color)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-foreground">{item.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{item.desc}</span>
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* ---- Insert bookmark ---- */}
      <div className="tool-popup relative">
        <ToolButton icon={Link2} title="插入书签链接" active={openMenu === 'bookmark'} onClick={() => toggleMenu('bookmark')} className="px-2">
          <span className="tool-action-label">插书签</span>
        </ToolButton>
        {openMenu === 'bookmark' ? (
          <div className="animate-pop absolute left-0 top-8 z-40 w-72 rounded-lg border border-border bg-popover p-1.5 shadow-xl">
            <div className="relative mb-1">
              <Search size={12} strokeWidth={1.75} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={bookmarkInputRef}
                value={bookmarkQuery}
                onChange={(e) => setBookmarkQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setOpenMenu(null);
                  if (e.key === 'Enter' && filteredBookmarks[0]) {
                    e.preventDefault();
                    onInsertBookmark?.(filteredBookmarks[0].title, filteredBookmarks[0].url);
                    setOpenMenu(null);
                  }
                }}
                placeholder="搜索书签标题 / URL…"
                aria-label="搜索书签"
                className="h-7 w-full rounded-md border border-border bg-card pl-6 pr-2 text-xs text-foreground outline-none focus:border-brand/60"
              />
            </div>
            <div className="orbit-scroll max-h-56 overflow-y-auto">
              {filteredBookmarks.length === 0 ? (
                <div className="px-2 py-3 text-center text-xs text-muted-foreground">没有匹配的书签</div>
              ) : (
                filteredBookmarks.map((bm) => (
                  <button
                    key={bm.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onInsertBookmark?.(bm.title, bm.url);
                      setOpenMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent"
                  >
                    <BookmarkIcon size={12} strokeWidth={1.75} className="shrink-0 text-sky-400" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-foreground">{bm.title}</span>
                      <span className="block truncate font-mono text-xs text-muted-foreground">{bm.url}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* ---- Asset library quick insert (brand-tinted icon just like reference) ---- */}
      <ToolButton
        icon={ImagePlus}
        iconClassName="text-brand"
        title="打开资源库速插"
        onClick={onOpenAssets}
        className="px-2 text-foreground/85 hover:text-brand"
      >
        <span className="tool-action-label">资源库</span>
      </ToolButton>

      {/* ---- Templates ---- */}
      <div className="tool-popup relative">
        <ToolButton icon={LayoutTemplate} title="从模板插入" active={openMenu === 'template'} onClick={() => toggleMenu('template')}>
          <span className="tool-label">模板</span>
          <ChevronDown size={10} strokeWidth={1.75} />
        </ToolButton>
        {openMenu === 'template' ? (
          <div className="animate-pop absolute left-0 top-8 z-40 w-[280px] rounded-lg border border-border bg-popover p-1 shadow-xl">
            <div className="px-2.5 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              从模板插入 · {NOTE_TEMPLATES.length} 套
            </div>
            <div className="orbit-scroll max-h-[320px]">
              {NOTE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onApplyTemplate?.(tpl);
                    setOpenMenu(null);
                  }}
                  className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent"
                >
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded bg-brand/10 text-brand">
                    <LayoutTemplate size={12} strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">{tpl.name}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{tpl.description}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* ---- Right controls ---- */}
      <div className="tool-options ml-auto flex flex-wrap items-center gap-0.5">
        <ToolButton icon={Search} title="文内查找替换 (⌘F)" onClick={onFind} />
        <ToolButton icon={Hash} title={lineNumbers ? '隐藏行号' : '显示行号'} active={lineNumbers} onClick={onToggleLineNumbers} />
        <ToolButton
          icon={ListTree}
          title={outlineOpen ? '收起文档大纲' : '展开文档大纲（TOC）'}
          active={outlineOpen}
          onClick={onOpenOutline}
        >
          <span className="tool-label">大纲</span>
          {outlineCount ? <span className="font-mono text-xs tabular-nums">{outlineCount}</span> : null}
        </ToolButton>
        <div className="relative">
          <ToolButton icon={Download} title="导出" active={openMenu === 'export'} onClick={() => toggleMenu('export')}>
            <span className="tool-label">导出</span>
            <ChevronDown size={10} strokeWidth={1.75} />
          </ToolButton>
          {openMenu === 'export' ? (
            <div className="animate-pop absolute right-0 top-8 z-40 w-44 rounded-lg border border-border bg-popover p-1 shadow-xl">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onExportMd?.();
                  setOpenMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent"
              >
                <Download size={12} strokeWidth={1.75} className="text-muted-foreground" /> 导出 Markdown (.md)
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onExportZip?.();
                  setOpenMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent"
              >
                <Download size={12} strokeWidth={1.75} className="text-muted-foreground" /> 导出 ZIP（含附件）
              </button>
            </div>
          ) : null}
        </div>
        <span className="mx-0.5 h-4 w-px shrink-0 bg-border" />
        <div
          role="tablist"
          aria-label="编辑模式"
          className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-border/80 bg-muted/55 p-0.5"
        >
          {[
            { value: 'edit', label: '编辑', icon: Pencil },
            { value: 'split', label: '分屏', icon: Columns2 },
            { value: 'preview', label: '预览', icon: Eye },
          ].map((opt) => {
            const OptIcon = opt.icon;
            const active = viewMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onChangeViewMode?.(opt.value)}
                className={cn(
                  'inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors',
                  active
                    ? 'bg-brand text-brand-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
                )}
              >
                <OptIcon size={12} strokeWidth={1.85} />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onToggleZen}
          title={zen ? '退出禅模式 (Esc)' : '禅模式（Esc 退出）'}
          aria-label={zen ? '退出禅模式 (Esc)' : '禅模式（Esc 退出）'}
          aria-pressed={zen}
          className={cn(
            'tool-zen-btn ml-0.5 inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-all',
            zen
              ? 'border-brand bg-brand text-brand-foreground shadow-xs hover:brightness-105'
              : 'border-border/80 bg-card/75 text-muted-foreground hover:border-brand/35 hover:bg-brand/10 hover:text-brand',
          )}
        >
          {zen ? <Minimize2 size={12} strokeWidth={2} /> : <Maximize2 size={12} strokeWidth={1.85} />}
          <span className="tool-zen-label">{zen ? '退出禅' : '禅模式'}</span>
        </button>
      </div>
    </div>
  );
}
