'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Heading1,
  Heading2,
  Heading3,
  Bold,
  Italic,
  Strikethrough,
  Highlighter,
  Code,
  Braces,
  Sigma,
  Workflow,
  Quote,
  List,
  ListOrdered,
  ListChecks,
  Minus,
  Image as ImageIcon,
  Paperclip,
  Table2,
  Lightbulb,
  BookmarkPlus,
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
import { Segmented } from '@/components/ui/index.js';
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

function ToolButton({ icon: Icon, title, onClick, active, className, children, disabled }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-45',
        active && 'bg-accent text-foreground',
        className,
      )}
    >
      {Icon ? <Icon size={14} strokeWidth={1.75} className="shrink-0" /> : null}
      {children}
    </button>
  );
}

function Divider() {
  return <span className="mx-0.5 h-4 w-px shrink-0 bg-border" />;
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
  outlineCount,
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
      className="relative z-30 flex shrink-0 flex-wrap items-center gap-0.5 border-b border-border bg-surface/65 px-2 py-1 backdrop-blur-xs"
    >
      {/* ---- Formatting group ---- */}
      <ToolButton icon={Heading1} title="一级标题" onClick={() => format('h1')} />
      <ToolButton icon={Heading2} title="二级标题" onClick={() => format('h2')} />
      <ToolButton icon={Heading3} title="三级标题" onClick={() => format('h3')} />
      <Divider />
      <ToolButton icon={Bold} title="粗体 (⌘B)" onClick={() => format('bold')} />
      <ToolButton icon={Italic} title="斜体 (⌘I)" onClick={() => format('italic')} />
      <ToolButton icon={Strikethrough} title="删除线" onClick={() => format('strike')} />
      <ToolButton icon={Highlighter} title="重点高亮 ==text== (⌘⇧H)" onClick={() => format('highlight')} />
      <ToolButton icon={Code} title="行内代码 (⌘E)" onClick={() => format('inlineCode')} />
      <Divider />
      <ToolButton icon={Braces} title="代码块（语法高亮）" onClick={() => format('codeBlock')} />
      <ToolButton icon={Sigma} title="KaTeX 数学公式 ($$)" onClick={() => format('math')} />
      <ToolButton icon={Workflow} title="Mermaid 流程图" onClick={() => format('mermaid')} />
      <ToolButton icon={Quote} title="引用 (>)" onClick={() => format('quote')} />
      <ToolButton icon={List} title="无序列表 (-)" onClick={() => format('ul')} />
      <ToolButton icon={ListOrdered} title="有序列表 (1.)" onClick={() => format('ol')} />
      <ToolButton icon={ListChecks} title="待办复选框 (- [ ])" onClick={() => format('todo')} />
      <ToolButton icon={Minus} title="分割线 (---)" onClick={() => format('hr')} />
      <Divider />
      {/* ---- Media group ---- */}
      <ToolButton icon={ImageIcon} title="上传图片（或 ⌘V 粘贴截图）" onClick={() => imageInputRef.current?.click()} disabled={uploading} />
      <ToolButton icon={Paperclip} title="上传附件（PDF / 文档 / 压缩包）" onClick={() => attachInputRef.current?.click()} disabled={uploading} />
      <ToolButton icon={LayoutTemplate} title="打开资源库速插" onClick={onOpenAssets}>
        <span className="hidden xl:inline">资源</span>
      </ToolButton>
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
      <Divider />

      {/* ---- Table picker ---- */}
      <div className="relative">
        <ToolButton icon={Table2} title="插入 GFM 表格（6×6 网格）" active={openMenu === 'table'} onClick={() => toggleMenu('table')}>
          <span className="hidden lg:inline">表格</span>
          <ChevronDown size={10} strokeWidth={1.75} />
        </ToolButton>
        {openMenu === 'table' ? (
          <div className="animate-pop absolute left-0 top-8 z-40 w-52 rounded-lg border border-border bg-popover p-2.5 shadow-xl">
            <div className="mb-2 flex items-center justify-between gap-2 text-[10.5px] text-muted-foreground">
              <span className="font-medium text-foreground">插入表格</span>
              <span className="font-mono text-[9.5px] tabular-nums">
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
            <div className="mt-2 text-[9.5px] leading-relaxed text-muted-foreground/70">点击网格即插入标准 GFM 表格（自动补空行）</div>
          </div>
        ) : null}
      </div>

      {/* ---- Callout picker ---- */}
      <div className="relative">
        <ToolButton icon={Lightbulb} title="插入 Callout 提示框" active={openMenu === 'callout'} onClick={() => toggleMenu('callout')}>
          <span className="hidden lg:inline">Callout</span>
          <ChevronDown size={10} strokeWidth={1.75} />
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
                  <span className="block truncate text-[11px] font-medium text-foreground">{item.label}</span>
                  <span className="block truncate text-[9.5px] text-muted-foreground">{item.desc}</span>
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* ---- Insert bookmark ---- */}
      <div className="relative">
        <ToolButton icon={BookmarkPlus} title="插入书签链接" active={openMenu === 'bookmark'} onClick={() => toggleMenu('bookmark')}>
          <span className="hidden xl:inline">书签</span>
          <ChevronDown size={10} strokeWidth={1.75} />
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
                className="h-7 w-full rounded-md border border-border bg-card pl-6 pr-2 text-[11px] text-foreground outline-none focus:border-brand/60"
              />
            </div>
            <div className="orbit-scroll max-h-56 overflow-y-auto">
              {filteredBookmarks.length === 0 ? (
                <div className="px-2 py-3 text-center text-[10.5px] text-muted-foreground">没有匹配的书签</div>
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
                      <span className="block truncate text-[11px] font-medium text-foreground">{bm.title}</span>
                      <span className="block truncate font-mono text-[9.5px] text-muted-foreground">{bm.url}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* ---- Templates ---- */}
      <div className="relative">
        <ToolButton icon={LayoutTemplate} title="从模板插入" active={openMenu === 'template'} onClick={() => toggleMenu('template')}>
          <span className="hidden xl:inline">模板</span>
          <ChevronDown size={10} strokeWidth={1.75} />
        </ToolButton>
        {openMenu === 'template' ? (
          <div className="animate-pop absolute left-0 top-8 z-40 w-[280px] rounded-lg border border-border bg-popover p-1 shadow-xl">
            <div className="px-2.5 pb-1 pt-1.5 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/60">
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
                    <span className="block truncate text-[11.5px] font-medium text-foreground">{tpl.name}</span>
                    <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">{tpl.description}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* ---- Right controls ---- */}
      <div className="ml-auto flex shrink-0 flex-wrap items-center gap-0.5">
        <ToolButton icon={Search} title="文内查找替换 (⌘F)" onClick={onFind} />
        <ToolButton icon={Hash} title={lineNumbers ? '隐藏行号' : '显示行号'} active={lineNumbers} onClick={onToggleLineNumbers} />
        <ToolButton icon={ListTree} title="文档大纲（TOC）" onClick={onOpenOutline}>
          <span className="hidden xl:inline">大纲</span>
          {outlineCount ? <span className="font-mono text-[9px] tabular-nums opacity-60">{outlineCount}</span> : null}
        </ToolButton>
        <div className="relative">
          <ToolButton icon={Download} title="导出" active={openMenu === 'export'} onClick={() => toggleMenu('export')}>
            <span className="hidden xl:inline">导出</span>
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
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] text-foreground transition-colors hover:bg-accent"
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
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] text-foreground transition-colors hover:bg-accent"
              >
                <Download size={12} strokeWidth={1.75} className="text-muted-foreground" /> 导出 ZIP（含附件）
              </button>
            </div>
          ) : null}
        </div>
        <span className="mx-0.5 h-4 w-px shrink-0 bg-border" />
        <Segmented
          size="sm"
          value={viewMode}
          onChange={onChangeViewMode}
          ariaLabel="编辑模式"
          options={[
            { value: 'edit', label: '编辑', icon: <Pencil size={12} strokeWidth={1.75} /> },
            { value: 'split', label: '分屏', icon: <Columns2 size={12} strokeWidth={1.75} /> },
            { value: 'preview', label: '预览', icon: <Eye size={12} strokeWidth={1.75} /> },
          ]}
        />
        <ToolButton
          icon={zen ? Minimize2 : Maximize2}
          title={zen ? '退出禅模式 (Esc)' : '禅模式（Esc 退出）'}
          active={zen}
          onClick={onToggleZen}
        />
      </div>
    </div>
  );
}
