'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  FileUp,
  Link2,
  MousePointerClick,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Upload,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Label,
  Modal,
  Select,
  Spinner,
  Switch,
  Textarea,
  ToggleChip,
} from '@/components/ui/index.js';
import { api, buildTree, relativeTime } from '@/lib/api.js';
import { cn, readFileAsText } from '@/lib/utils.js';
import { useWorkbench } from './workbench-context.jsx';

/* -------------------------------------------------------------------------- */
/* Shared helpers (also imported by bookmarks-view.jsx)                        */
/* -------------------------------------------------------------------------- */

/** Flatten a flat groups/folders list into a depth-annotated list for <select>. */
export function flattenOptions(items = []) {
  const tree = buildTree(items || []);
  const out = [];
  const walk = (nodes, depth) => {
    for (const node of nodes) {
      const { children, ...rest } = node;
      out.push({ ...rest, depth });
      if (children?.length) walk(children, depth + 1);
    }
  };
  walk(tree, 0);
  return out;
}

/** Client-side URL guard mirroring the server's normalization rules. */
export function normalizeHttpUrl(raw) {
  let value = String(raw ?? '').trim();
  if (!value) return { error: '请输入链接地址' };
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) value = `https://${value}`;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { error: '链接格式不正确，请检查后重试' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { error: '仅支持 http / https 链接' };
  return { url: parsed.toString() };
}

/** Clipboard with a legacy fallback for non-secure contexts. */
export async function copyText(text) {
  const value = String(text ?? '');
  if (!value) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* fall through to execCommand */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return String(url || '');
  }
}

function splitTags(value) {
  return [...new Set(String(value || '').split(/[,，;；]/).map((s) => s.trim()).filter(Boolean))];
}

const SELECT_ARROW_SVG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238d919b' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")";

/**
 * Inline style for <Select>. The shared Select relies on Tailwind classes for the
 * arrow geometry, but `.orbit-input` (unlayered) wins over utilities for padding
 * and background utilities aren't emitted for the v3-style arbitrary values, so the
 * arrow is re-declared inline here.
 */
export const SELECT_STYLE = {
  paddingRight: 30,
  backgroundImage: SELECT_ARROW_SVG,
  backgroundRepeat: 'no-repeat',
  backgroundPosition: 'right 10px center',
  backgroundSize: '12px',
};

const EMPTY_FORM = {
  url: '',
  title: '',
  description: '',
  tags: '',
  groupId: '',
  pinned: false,
  linkedNoteIds: [],
  favicon: '',
};

/* -------------------------------------------------------------------------- */
/* 1. Add / Edit bookmark                                                      */
/* -------------------------------------------------------------------------- */

export function BookmarkEditorDialog({ open, bookmark = null, groups = [], notes = [], defaultGroupId = '', onClose, onSaved }) {
  const { toast } = useWorkbench();
  const editing = !!bookmark;
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [noteQuery, setNoteQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setNoteQuery('');
    setSaving(false);
    setFetching(false);
    if (bookmark) {
      setForm({
        url: bookmark.url || '',
        title: bookmark.title || '',
        description: bookmark.description || '',
        tags: (bookmark.tags || []).join(', '),
        groupId: bookmark.groupId || '',
        pinned: !!bookmark.pinned,
        linkedNoteIds: [...(bookmark.linkedNoteIds || [])],
        favicon: bookmark.favicon || '',
      });
    } else {
      setForm({ ...EMPTY_FORM, groupId: defaultGroupId || '' });
    }
    // Only reset when the dialog opens or switches to another bookmark; background
    // list refreshes must not wipe what the user is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bookmark?.id]);

  const groupOptions = useMemo(() => flattenOptions(groups), [groups]);
  const noteMap = useMemo(() => new Map((notes || []).map((n) => [n.id, n])), [notes]);

  const candidates = useMemo(() => {
    const kw = noteQuery.trim().toLowerCase();
    return (notes || [])
      .filter((n) => !n.trashedAt && (!kw || String(n.title || '').toLowerCase().includes(kw)))
      .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
      .slice(0, 50);
  }, [notes, noteQuery]);

  const patch = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const toggleNote = (id) =>
    setForm((prev) => ({
      ...prev,
      linkedNoteIds: prev.linkedNoteIds.includes(id)
        ? prev.linkedNoteIds.filter((x) => x !== id)
        : [...prev.linkedNoteIds, id],
    }));

  async function fetchMeta() {
    if (fetching || saving) return;
    const parsed = normalizeHttpUrl(form.url);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setError('');
    setFetching(true);
    try {
      const res = await api.post('/api/bookmarks/metadata', { url: parsed.url });
      const d = res.data || {};
      const nextFavicon = d.favicon
        ? d.favicon.startsWith('/api/favicon')
          ? d.favicon
          : `/api/favicon?url=${encodeURIComponent(d.favicon)}`
        : '';
      setForm((prev) => ({
        ...prev,
        url: d.url || prev.url,
        title: d.title || prev.title,
        description: d.description || prev.description,
        favicon: nextFavicon || prev.favicon,
      }));
      if (d.title || d.description) toast.success('已抓取网页标题与描述');
      else toast.message('没有抓取到标题或描述，可以手动填写');
    } catch (err) {
      toast.error(err?.message || '抓取网页元数据失败，请手动填写');
    } finally {
      setFetching(false);
    }
  }

  async function submit() {
    if (saving) return;
    const parsed = normalizeHttpUrl(form.url);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setError('');
    setSaving(true);
    const payload = {
      url: parsed.url,
      title: form.title.trim(),
      description: form.description.trim(),
      tags: splitTags(form.tags),
      pinned: !!form.pinned,
      groupId: form.groupId || null,
      linkedNoteIds: form.linkedNoteIds,
    };
    if (form.favicon) payload.favicon = form.favicon;
    else if (editing) payload.favicon = bookmark?.favicon || '';
    try {
      if (editing) await api.put(`/api/bookmarks/${bookmark.id}`, payload);
      else await api.post('/api/bookmarks', payload);
      toast.success(editing ? '书签已更新' : '书签已添加');
      await onSaved?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.message || '保存书签失败，请稍后重试');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      title={editing ? '编辑书签' : '新建书签'}
      description={editing ? '修改标题、描述、标签、分组或关联笔记。' : '收藏一个链接，可一键抓取网页标题与描述。'}
      size="lg"
      headerIcon={<BookmarkPlus size={17} />}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            取消
          </Button>
          <Button variant="primary" onClick={submit} disabled={saving || fetching}>
            {saving ? <Spinner size={13} /> : <Check size={14} />}
            {saving ? '保存中…' : editing ? '保存修改' : '添加书签'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="链接地址" htmlFor="bm-url">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="bm-url"
              value={form.url}
              onChange={(e) => {
                patch('url', e.target.value);
                if (error) setError('');
              }}
              placeholder="https://example.com/article"
              autoComplete="off"
              spellCheck={false}
              data-autofocus
              aria-invalid={!!error}
              className="h-9"
              style={error ? { borderColor: 'var(--destructive)' } : undefined}
            />
            <Button variant="outline" size="md" onClick={fetchMeta} disabled={fetching || saving} className="sm:shrink-0">
              {fetching ? <Spinner size={13} /> : <Sparkles size={13} />}
              {fetching ? '抓取中…' : '抓取网页元数据'}
            </Button>
          </div>
          {error ? (
            <p role="alert" className="mt-1.5 text-sm leading-relaxed text-destructive">
              {error}
            </p>
          ) : null}
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            仅支持 http / https，未填写协议时会自动补全 https://。
          </p>
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="标题" htmlFor="bm-title">
            <Input
              id="bm-title"
              value={form.title}
              onChange={(e) => patch('title', e.target.value)}
              placeholder="留空则使用域名"
              className="h-9"
            />
          </Field>
          <Field label="所属分组" htmlFor="bm-group">
            <Select id="bm-group" value={form.groupId} onChange={(e) => patch('groupId', e.target.value)} className="h-9" style={SELECT_STYLE}>
              <option value="">未分组</option>
              {groupOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {`${'\u3000'.repeat(o.depth)}${o.name}`}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label="描述" htmlFor="bm-desc" hint="卡片最多展示 3 行">
          <Textarea
            id="bm-desc"
            rows={3}
            value={form.description}
            onChange={(e) => patch('description', e.target.value)}
            placeholder="一句话说明这个链接为什么值得收藏…"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Field label="标签" htmlFor="bm-tags" hint="用逗号分隔">
            <Input
              id="bm-tags"
              value={form.tags}
              onChange={(e) => patch('tags', e.target.value)}
              placeholder="设计, 工具, 待读"
              className="h-9"
            />
          </Field>
          <div>
            <div className="mb-1.5 text-sm font-medium text-muted-foreground">置顶</div>
            <div className="flex h-9 items-center gap-2 rounded-[10px] border border-border/70 bg-card/50 px-3">
              <Switch checked={form.pinned} onChange={(v) => patch('pinned', v)} label="置顶书签" size="sm" />
              <span className="whitespace-nowrap text-sm text-muted-foreground">置顶优先显示</span>
            </div>
          </div>
        </div>

        <div>
          <Label htmlFor="bm-note-search" hint={`${form.linkedNoteIds.length} 篇已关联`}>
            关联笔记（可选）
          </Label>
          {form.linkedNoteIds.length > 0 ? (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {form.linkedNoteIds.map((id) => {
                const note = noteMap.get(id);
                return (
                  <span
                    key={id}
                    className="inline-flex max-w-full items-center gap-1 rounded-full border border-brand/25 bg-brand/10 py-1 pl-2.5 pr-1 text-xs text-foreground"
                  >
                    <FileText size={11} className="shrink-0 text-brand" />
                    <span className="max-w-[180px] truncate">{note?.title || '未知笔记'}</span>
                    <button
                      type="button"
                      onClick={() => toggleNote(id)}
                      aria-label={`取消关联 ${note?.title || '这篇笔记'}`}
                      className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-brand/15 hover:text-foreground"
                    >
                      <X size={10} />
                    </button>
                  </span>
                );
              })}
            </div>
          ) : null}
          <div className="relative">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="bm-note-search"
              value={noteQuery}
              onChange={(e) => setNoteQuery(e.target.value)}
              placeholder="搜索要关联的笔记标题…"
              className="h-8"
              style={{ paddingLeft: 32 }}
            />
          </div>
          <div className="orbit-scroll mt-1.5 max-h-40 rounded-[10px] border border-border/70 bg-background/40 p-1">
            {candidates.length === 0 ? (
              <div className="px-2 py-4 text-center text-xs text-muted-foreground">
                {notes?.length ? '没有匹配的笔记' : '还没有可关联的笔记'}
              </div>
            ) : (
              candidates.map((note) => (
                <label
                  key={note.id}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-md transition-colors hover:bg-muted/60"
                >
                  <input
                    type="checkbox"
                    checked={form.linkedNoteIds.includes(note.id)}
                    onChange={() => toggleNote(note.id)}
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ accentColor: 'var(--brand)' }}
                  />
                  <FileText size={12} className="shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{note.title || '未命名笔记'}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{relativeTime(note.updatedAt)}</span>
                </label>
              ))
            )}
            {candidates.length >= 50 ? (
              <div className="px-2 pb-1 pt-1.5 text-xs text-muted-foreground">
                仅显示前 50 篇，输入关键词可缩小范围
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Create / rename (and move) a group                                       */
/* -------------------------------------------------------------------------- */

export function GroupDialog({ open, mode = 'create', group = null, groups = [], defaultParentId = '', onClose, onSaved }) {
  const { toast } = useWorkbench();
  const editing = mode === 'edit' && !!group;
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSaving(false);
    setName(editing ? group?.name || '' : '');
    setParentId(editing ? group?.parentId || '' : defaultParentId || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, group?.id]);

  const options = useMemo(() => {
    const banned = new Set();
    if (editing && group?.id) {
      banned.add(group.id);
      let grew = true;
      while (grew) {
        grew = false;
        for (const g of groups || []) {
          if (g.parentId && banned.has(g.parentId) && !banned.has(g.id)) {
            banned.add(g.id);
            grew = true;
          }
        }
      }
    }
    return flattenOptions(groups || []).filter((o) => !banned.has(o.id));
  }, [groups, editing, group]);

  async function submit() {
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('请输入分组名称');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const payload = { name: trimmed, parentId: parentId || null };
      const res = editing
        ? await api.put(`/api/groups/${group.id}`, payload)
        : await api.post('/api/groups', payload);
      toast.success(editing ? '分组已更新' : '分组已创建');
      await onSaved?.(res.data?.group || null, { mode: editing ? 'edit' : 'create' });
      onClose?.();
    } catch (err) {
      setError(err?.message || '保存分组失败，请稍后重试');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      title={editing ? '编辑分组' : '新建分组'}
      description={editing ? '重命名分组，或把它移动到其他分组下。' : '分组可以嵌套，用来按主题整理书签。'}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            取消
          </Button>
          <Button variant="primary" onClick={submit} disabled={saving}>
            {saving ? <Spinner size={13} /> : <Check size={14} />}
            {saving ? '保存中…' : editing ? '保存修改' : '创建分组'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="分组名称" htmlFor="grp-name">
          <Input
            id="grp-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            placeholder="例如：设计灵感"
            maxLength={40}
            data-autofocus
            aria-invalid={!!error}
            className="h-9"
            style={error ? { borderColor: 'var(--destructive)' } : undefined}
          />
          {error ? (
            <p role="alert" className="mt-1.5 text-sm leading-relaxed text-destructive">
              {error}
            </p>
          ) : null}
        </Field>
        <Field label="上级分组" htmlFor="grp-parent" hint="可选">
          <Select id="grp-parent" value={parentId} onChange={(e) => setParentId(e.target.value)} className="h-9" style={SELECT_STYLE}>
            <option value="">顶层</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {`${'\u3000'.repeat(o.depth)}${o.name}`}
              </option>
            ))}
          </Select>
        </Field>
        {editing ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            移动分组只会改变它在分组树中的位置，分组内的书签保持不变。
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Import browser bookmarks (HTML)                                          */
/* -------------------------------------------------------------------------- */

export function ImportBookmarksDialog({ open, groups = [], defaultGroupId = '', onClose, onImported }) {
  const { toast } = useWorkbench();
  const fileRef = useRef(null);
  const [html, setHtml] = useState('');
  const [fileName, setFileName] = useState('');
  const [groupId, setGroupId] = useState('');
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setHtml('');
    setFileName('');
    setGroupId(defaultGroupId || '');
    setReading(false);
    setImporting(false);
    setResult(null);
    setError('');
    if (fileRef.current) fileRef.current.value = '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const groupOptions = useMemo(() => flattenOptions(groups), [groups]);

  async function onPickFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setReading(true);
    setError('');
    setResult(null);
    try {
      const text = await readFileAsText(file);
      const value = String(text || '');
      if (!value.trim()) {
        setHtml('');
        setFileName('');
        setError('这个文件是空的，请重新选择浏览器导出的书签 HTML 文件');
      } else {
        setHtml(value);
        setFileName(file.name || '书签文件');
      }
    } catch (err) {
      setError(err?.message || '读取文件失败，请重试');
    } finally {
      setReading(false);
      if (e.target) e.target.value = '';
    }
  }

  function resetForNext() {
    setHtml('');
    setFileName('');
    setResult(null);
    setError('');
    if (fileRef.current) fileRef.current.value = '';
  }

  async function submit() {
    if (importing || reading) return;
    if (!html.trim()) {
      setError('请选择浏览器导出的书签 HTML 文件，或直接粘贴 HTML 内容');
      return;
    }
    setImporting(true);
    setError('');
    try {
      const res = await api.post('/api/bookmarks/import-html', { html, groupId: groupId || null });
      const d = res.data || {};
      const summary = {
        added: Number(d.added) || 0,
        skipped: Number(d.skipped) || 0,
        foldersCreated: Number(d.foldersCreated) || 0,
        total: Number(d.total) || 0,
      };
      setResult(summary);
      toast.success(`导入完成：新增 ${summary.added} 条，跳过 ${summary.skipped} 条重复`);
      await onImported?.();
    } catch (err) {
      setError(err?.message || '导入失败，请确认文件是浏览器导出的书签 HTML');
    } finally {
      setImporting(false);
    }
  }

  const footer = result ? (
    <>
      <Button variant="ghost" onClick={resetForNext}>
        继续导入
      </Button>
      <Button variant="primary" onClick={onClose}>
        完成
      </Button>
    </>
  ) : (
    <>
      <Button variant="ghost" onClick={onClose} disabled={importing}>
        取消
      </Button>
      <Button variant="primary" onClick={submit} disabled={importing || reading}>
        {importing ? <Spinner size={13} /> : <Upload size={14} />}
        {importing ? '导入中…' : '开始导入'}
      </Button>
    </>
  );

  return (
    <Modal
      open={open}
      onClose={importing ? undefined : onClose}
      title="导入浏览器书签"
      description="从 Chrome、Edge、Firefox 或 Safari 导出的 HTML 书签文件导入，重复链接会自动跳过。"
      size="md"
      headerIcon={<Upload size={17} />}
      footer={footer}
    >
      {result ? (
        <div className="space-y-4">
          <div className="rounded-[14px] border border-success/30 bg-success/10 p-4">
            <div className="flex items-center gap-2 text-base font-semibold text-success">
              <CheckCircle2 size={15} /> 导入完成
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ['新增书签', result.added],
                ['跳过重复', result.skipped],
                ['新建分组', result.foldersCreated],
                ['书签总数', result.total],
              ].map(([label, value]) => (
                <div key={label} className="rounded-[10px] border border-border/70 bg-card/60 px-3 py-2.5">
                  <div className="text-xl font-semibold leading-none tabular-nums text-foreground">{value}</div>
                  <div className="mt-1.5 text-xs text-muted-foreground">{label}</div>
                </div>
              ))}
            </div>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            书签的分组树会按浏览器里的文件夹结构重建；已存在的相同网址会被跳过，不会覆盖原有备注和标签。
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 text-sm font-medium text-muted-foreground">书签文件</div>
            <input
              ref={fileRef}
              type="file"
              accept=".html,.htm,text/html"
              className="hidden"
              onChange={onPickFile}
              aria-label="选择浏览器导出的书签 HTML 文件"
            />
            <button
              type="button"
              data-autofocus
              onClick={() => fileRef.current?.click()}
              disabled={reading || importing}
              className="flex w-full items-center gap-3 rounded-[12px] border border-dashed border-border bg-card/40 px-3.5 py-3 text-left transition-colors hover:border-brand/40 hover:bg-brand/5 disabled:opacity-60"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-brand/10 text-brand">
                <FileUp size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-md font-medium text-foreground">
                  {fileName || (reading ? '正在读取文件…' : '选择书签 HTML 文件')}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {fileName
                    ? `${Math.max(1, Math.round(html.length / 1024))} KB · 点击可更换文件`
                    : '支持 .html / .htm，文件只在本机读取'}
                </span>
              </span>
              {reading ? <Spinner size={14} /> : <Upload size={14} className="shrink-0 text-muted-foreground" />}
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-border/70" />
            <span className="text-xs uppercase tracking-[0.14em] text-muted-foreground">或粘贴 HTML</span>
            <div className="h-px flex-1 bg-border/70" />
          </div>

          <Field label="书签 HTML 内容" htmlFor="imp-html" hint="可只粘贴部分">
            <Textarea
              id="imp-html"
              rows={5}
              value={html}
              onChange={(e) => {
                setHtml(e.target.value);
                setFileName('');
                setResult(null);
                if (error) setError('');
              }}
              placeholder="<!DOCTYPE NETSCAPE-Bookmark-file-1> …"
              spellCheck={false}
              className="font-mono text-xs"
            />
          </Field>

          <Field label="导入到分组" htmlFor="imp-group" hint="可选">
            <Select id="imp-group" value={groupId} onChange={(e) => setGroupId(e.target.value)} className="h-9" style={SELECT_STYLE}>
              <option value="">不指定（按书签文件里的文件夹结构）</option>
              {groupOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {`${'\u3000'.repeat(o.depth)}${o.name}`}
                </option>
              ))}
            </Select>
          </Field>

          {error ? (
            <p role="alert" className="rounded-[10px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm leading-relaxed text-destructive">
              {error}
            </p>
          ) : null}

          <p className="rounded-[12px] border border-border/60 bg-card/40 px-3 py-2.5 text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground/80">怎么导出？</span> Chrome / Edge：书签管理器 → 右上角 ⋮ → 导出书签；Firefox：书签 → 管理书签 → 导入和备份 → 导出书签为 HTML。
          </p>
        </div>
      )}
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Duplicate links                                                          */
/* -------------------------------------------------------------------------- */

export function DuplicatesDialog({ open, onClose, onMerged }) {
  const { toast } = useWorkbench();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [groups, setGroups] = useState([]);
  const [tick, setTick] = useState(0);
  const [pending, setPending] = useState(null);
  const [merging, setMerging] = useState(false);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++reqRef.current;
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/bookmarks/duplicates');
      if (seq !== reqRef.current) return;
      setGroups(Array.isArray(res.data?.groups) ? res.data.groups : []);
    } catch (err) {
      if (seq !== reqRef.current) return;
      setError(err?.message || '扫描重复链接失败，请稍后重试');
    } finally {
      if (seq === reqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    load();
  }, [open, tick, load]);

  useEffect(() => {
    if (!open) {
      setPending(null);
      setMerging(false);
    }
  }, [open]);

  async function confirmMerge() {
    if (!pending || merging) return;
    const { group, keep } = pending;
    const duplicateIds = (group.bookmarks || []).filter((b) => b.id !== keep.id).map((b) => b.id);
    if (!duplicateIds.length) {
      setPending(null);
      return;
    }
    setMerging(true);
    try {
      const res = await api.post('/api/bookmarks/duplicates', { keepId: keep.id, duplicateIds });
      const removed = Number(res.data?.removed) || duplicateIds.length;
      toast.success(`已合并：保留「${keep.title || hostOf(keep.url)}」，移除 ${removed} 条重复`);
      setPending(null);
      await onMerged?.();
      setTick((t) => t + 1);
    } catch (err) {
      toast.error(err?.message || '合并失败，请稍后重试');
    } finally {
      setMerging(false);
    }
  }

  const totalDupes = groups.reduce((sum, g) => sum + (g.bookmarks?.length || 0), 0);

  return (
    <>
      <Modal
        open={open}
        onClose={merging ? undefined : onClose}
        title="重复链接"
        description="相同网址的书签会归为一组。合并时保留所选书签，并把其他重复项的标签、描述与关联笔记并过去。"
        size="lg"
        headerIcon={<Copy size={17} />}
        footer={
          <>
            <Button variant="outline" onClick={() => setTick((t) => t + 1)} disabled={loading || merging}>
              <RefreshCw size={13} className={cn(loading && 'animate-spin-slow')} /> 重新扫描
            </Button>
            <Button variant="primary" onClick={onClose} disabled={merging}>
              关闭
            </Button>
          </>
        }
      >
        {loading && groups.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <Spinner size={18} />
            <div className="text-md text-muted-foreground">正在扫描重复链接…</div>
          </div>
        ) : error && groups.length === 0 ? (
          <EmptyState
            compact
            icon={<AlertTriangle size={17} />}
            title="扫描失败"
            description={error}
            action={
              <Button variant="outline" size="sm" onClick={() => setTick((t) => t + 1)}>
                <RefreshCw size={13} /> 重试
              </Button>
            }
          />
        ) : groups.length === 0 ? (
          <EmptyState
            compact
            icon={<Copy size={17} />}
            title="没有发现重复链接"
            description="同一网址出现多次时会在这里列出，可以无损合并为一条。"
          />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Badge tone="warning" dot>
                发现 {groups.length} 组重复
              </Badge>
              <span>共 {totalDupes} 条书签，合并后只保留每组 1 条</span>
              {loading ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Spinner size={10} /> 刷新中…
                </span>
              ) : null}
            </div>
            <div className="space-y-3">
              {groups.map((g, gi) => (
                <div key={g.url || gi} className="orbit-card overflow-hidden">
                  <div className="flex items-center gap-2 border-b border-border/70 bg-muted/25 px-3 py-2">
                    <Link2 size={12} className="shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground" title={g.url}>
                      {g.url}
                    </span>
                    <Badge tone="warning">{g.count ?? g.bookmarks?.length ?? 0} 条</Badge>
                  </div>
                  <div className="divide-y divide-border/50">
                    {(g.bookmarks || []).map((b) => (
                      <div key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                        <div className="min-w-0 flex-1 basis-[150px]">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-md font-medium text-foreground">
                              {b.title || hostOf(b.url) || '未命名书签'}
                            </span>
                            {b.pinned ? (
                              <Star size={11} className="shrink-0 text-warning" fill="currentColor" aria-label="已置顶" />
                            ) : null}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                            <span>添加于 {relativeTime(b.createdAt)}</span>
                            {b.tags?.length ? <span className="truncate">· {b.tags.slice(0, 4).join('、')}</span> : null}
                            {b.linkedNoteIds?.length ? <span>· 关联 {b.linkedNoteIds.length} 篇笔记</span> : null}
                            {b.groupId ? <span>· 已分组</span> : <span>· 未分组</span>}
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => setPending({ group: g, keep: b })}
                          disabled={merging}
                        >
                          <Check size={12} /> 合并保留此项
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!pending}
        onClose={() => {
          if (!merging) setPending(null);
        }}
        onConfirm={confirmMerge}
        title="合并重复书签"
        description={
          pending
            ? `将保留「${pending.keep.title || hostOf(pending.keep.url)}」，并移除另外 ${(pending.group.bookmarks?.length || 1) - 1} 条重复链接。它们的标签、描述与关联笔记会合并到保留项，此操作不可撤销。`
            : ''
        }
        confirmLabel="合并并移除重复项"
        busy={merging}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Dead-link checker                                                        */
/* -------------------------------------------------------------------------- */

export function DeadLinksDialog({ open, ids = [], visibleCount = 0, onClose }) {
  const { toast } = useWorkbench();
  const [running, setRunning] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const startedRef = useRef(false);
  const seqRef = useRef(0);

  const targets = useMemo(() => [...new Set(ids || [])].slice(0, 60), [ids]);

  const run = useCallback(async () => {
    const seq = ++seqRef.current;
    if (!targets.length) {
      setData({ results: [], total: 0, broken: 0 });
      setError('');
      return;
    }
    setRunning(true);
    setError('');
    try {
      const res = await api.post('/api/bookmarks/check-links', { ids: targets });
      if (seq !== seqRef.current) return;
      const d = res.data || {};
      const results = Array.isArray(d.results) ? d.results : [];
      const broken = Number.isFinite(Number(d.broken)) ? Number(d.broken) : results.filter((r) => !r.ok).length;
      setData({ results, total: Number(d.total) || results.length, broken });
      setFilter('all');
      toast.success(`死链体检完成：${results.length} 条中 ${broken} 条失效`);
    } catch (err) {
      if (seq !== seqRef.current) return;
      setError(err?.message || '检测失败，请检查本地服务后重试');
    } finally {
      if (seq === seqRef.current) setRunning(false);
    }
  }, [targets, toast]);

  useEffect(() => {
    if (!open) {
      startedRef.current = false;
      seqRef.current += 1;
      setRunning(false);
      return;
    }
    if (startedRef.current) return;
    startedRef.current = true;
    setData(null);
    setError('');
    setFilter('all');
    run();
  }, [open, run]);

  const results = data?.results || [];
  const shown = filter === 'broken' ? results.filter((r) => !r.ok) : results;
  const capNote = visibleCount > targets.length ? `当前筛选下共 ${visibleCount} 条书签，本次检测前 ${targets.length} 条（单次上限 60 条）。` : '';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="死链体检"
      description="逐条检查当前筛选结果中的链接是否还能访问（单次最多 60 条）。"
      size="lg"
      headerIcon={<AlertTriangle size={17} />}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            关闭
          </Button>
          <Button
            variant="primary"
            onClick={run}
            disabled={running || targets.length === 0}
          >
            {running ? <Spinner size={13} /> : <RefreshCw size={13} />}
            {running ? '检测中…' : '重新检测'}
          </Button>
        </>
      }
    >
      {targets.length === 0 ? (
        <EmptyState
          compact
          icon={<Search size={17} />}
          title="没有可检测的书签"
          description="当前搜索或分组筛选下没有结果，调整筛选后再试。"
        />
      ) : running && !data ? (
        <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <Spinner size={20} />
          <div className="text-md font-medium text-foreground">正在检测 {targets.length} 条链接…</div>
          <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
            需要逐条请求目标网站，链接较多时可能要几十秒。可以先关闭此窗口，检测会继续完成并提示结果。
          </p>
        </div>
      ) : error ? (
        <EmptyState
          compact
          icon={<AlertTriangle size={17} />}
          title="检测失败"
          description={error}
          action={
            <Button variant="outline" size="sm" onClick={run}>
              <RefreshCw size={13} /> 重试
            </Button>
          }
        />
      ) : data ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-border/70 bg-card/50 px-3 py-2.5">
            <span className="text-md font-medium text-foreground">
              已检测 {data.total} 条 · {data.broken} 条失效
            </span>
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
              <Badge tone="success" dot>
                正常 {Math.max(0, data.total - data.broken)}
              </Badge>
              <Badge tone={data.broken ? 'danger' : 'neutral'} dot>
                失效 {data.broken}
              </Badge>
              {running ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Spinner size={10} /> 重新检测中…
                </span>
              ) : null}
            </span>
          </div>
          {capNote ? <p className="text-sm leading-relaxed text-muted-foreground">{capNote}</p> : null}
          {data.broken > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <ToggleChip active={filter === 'all'} onClick={() => setFilter('all')}>
                全部 {results.length}
              </ToggleChip>
              <ToggleChip active={filter === 'broken'} onClick={() => setFilter('broken')}>
                仅失效 {data.broken}
              </ToggleChip>
            </div>
          ) : null}
          {shown.length === 0 ? (
            <EmptyState
              compact
              icon={<CheckCircle2 size={17} />}
              title={data.broken === 0 ? '全部链接都可以访问' : '没有失效的链接'}
              description={data.broken === 0 ? '这次体检没有发现死链，可以放心继续收藏。' : ''}
            />
          ) : (
            <div className="space-y-1.5">
              {shown.map((r) => (
                <a
                  key={r.id}
                  href={r.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  title={`在新标签页打开 ${r.url}`}
                  className={cn(
                    'flex flex-wrap items-start gap-x-2.5 gap-y-1 rounded-[11px] border px-3 py-2 transition-colors',
                    r.ok
                      ? 'border-border/70 bg-card/40 hover:border-brand/30'
                      : 'border-destructive/30 bg-destructive/[0.06] hover:border-destructive/50',
                  )}
                >
                  {r.ok ? (
                    <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-success" />
                  ) : (
                    <XCircle size={14} className="mt-0.5 shrink-0 text-destructive" />
                  )}
                  <span className="min-w-0 flex-1 basis-[160px]">
                    <span className="block truncate text-md font-medium text-foreground">
                      {r.title || hostOf(r.url) || r.url}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-xs text-muted-foreground">{r.url}</span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                    {!r.ok && r.status ? <Badge tone="danger">HTTP {r.status}</Badge> : null}
                    {r.ok && r.status ? <Badge tone="neutral">HTTP {r.status}</Badge> : null}
                    {!r.ok && r.error ? (
                      <span className="max-w-[150px] truncate text-xs text-destructive" title={r.error}>
                        {r.error}
                      </span>
                    ) : null}
                    <Badge tone={r.ok ? 'success' : 'danger'}>{r.ok ? '正常' : '失效'}</Badge>
                  </span>
                </a>
              ))}
            </div>
          )}
          <p className="text-sm leading-relaxed text-muted-foreground">
            失效可能是对方网站临时故障、做了反爬限制或需要登录；确认无法访问后，可以在书签卡片上删除或编辑地址。
          </p>
        </div>
      ) : null}
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Bookmarklet                                                              */
/* -------------------------------------------------------------------------- */

/** Browser bookmarklet payload: URL + page title + current selection (≤400 chars). */
export function buildBookmarkletCode(origin) {
  const safeOrigin = String(origin || 'http://localhost:5800').replace(/\/+$/, '');
  return (
    `javascript:(function(){` +
    `var u=encodeURIComponent(location.href);` +
    `var t=encodeURIComponent(document.title||'');` +
    `var s=encodeURIComponent((window.getSelection()?String(window.getSelection()):'').trim().slice(0,400));` +
    `window.open('${safeOrigin}/clip?url='+u+'&title='+t+'&note='+s,` +
    `'orbit_clip','width=480,height=600,menubar=no,toolbar=no,location=no,status=no');` +
    `})();`
  );
}

function useIsMac() {
  const [isMac, setIsMac] = useState(false);
  useEffect(() => {
    setIsMac(typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || ''));
  }, []);
  return isMac;
}

export function BookmarkletInstallBox({ active = true, showActions = true, className }) {
  const { toast } = useWorkbench();
  const isMac = useIsMac();
  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState(false);
  const anchorRef = useRef(null);

  useEffect(() => {
    if (active && typeof window !== 'undefined') setOrigin(window.location.origin);
  }, [active]);

  const code = useMemo(() => (origin ? buildBookmarkletCode(origin) : ''), [origin]);

  // React 19 warns about literal javascript: href props. Attach the real payload
  // to the DOM node after mount so native bookmark dragging still works.
  useEffect(() => {
    if (!active || !code) return;
    const el = anchorRef.current;
    if (el) el.setAttribute('href', code);
  }, [active, code]);

  const barShortcut = isMac ? '⌘+Shift+B' : 'Ctrl+Shift+B';
  const saveShortcut = isMac ? '⌘+Enter' : 'Ctrl+Enter';

  async function copyCode() {
    if (!code) return;
    const ok = await copyText(code);
    if (ok) {
      setCopied(true);
      toast.success('已复制 Bookmarklet 代码');
      setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error('复制失败，请手动选择代码复制');
    }
  }

  function previewClip() {
    if (typeof window === 'undefined') return;
    const base = origin || window.location.origin;
    const demo = `${base}/clip?url=${encodeURIComponent('https://example.com/')}&title=${encodeURIComponent('Example Domain')}&note=${encodeURIComponent('预览：这是一条从网页摘录的示例文字')}`;
    window.open(demo, 'orbit_clip', 'width=480,height=600,menubar=no,toolbar=no,location=no,status=no');
  }

  return (
    <div className={cn('space-y-3', className)}>
      <div className="rounded-[12px] border border-dashed border-brand/45 bg-brand/8 px-4 py-5 text-center">
        <a
          ref={anchorRef}
          href="#"
          draggable
          onClick={(e) => {
            e.preventDefault();
            toast.message('请直接按住此按钮拖拽到浏览器顶部的书签栏');
          }}
          onDragStart={(e) => {
            try {
              e.dataTransfer.setData('text/uri-list', code);
              e.dataTransfer.setData('text/plain', code);
              e.dataTransfer.effectAllowed = 'copy';
            } catch {
              /* ignore */
            }
          }}
          title="按住拖到浏览器书签栏"
          className="inline-flex cursor-grab select-none items-center gap-2 rounded-[11px] border border-brand/50 bg-brand px-5 py-2.5 text-base font-semibold text-brand-foreground shadow-[0_12px_28px_-14px_color-mix(in_srgb,var(--brand)_65%,transparent)] transition-transform duration-150 hover:scale-[1.03] active:cursor-grabbing active:scale-[0.98]"
        >
          <BookmarkPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
          收藏到 Orbit
        </a>
        <p className="mt-2.5 text-xs text-muted-foreground">按住按钮，拖到浏览器顶部的书签栏松手</p>
        {origin ? (
          <p className="mt-1 font-mono text-xs text-muted-foreground/80">
            目标服务：{origin}/clip
          </p>
        ) : null}
      </div>

      <div className="rounded-[12px] border border-border/70 bg-card/50 p-3.5">
        <ol className="space-y-2.5">
          <li className="flex items-start gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/12 text-xs font-semibold text-brand">1</span>
            <p className="min-w-0 flex-1 text-sm leading-relaxed text-muted-foreground">
              展开浏览器书签栏：<kbd className="kbd-cap">{barShortcut}</kbd>
            </p>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/12 text-xs font-semibold text-brand">2</span>
            <p className="min-w-0 flex-1 text-sm leading-relaxed text-muted-foreground">
              按住上面的 <span className="font-medium text-foreground">「收藏到 Orbit」</span> 按钮，拖到书签栏松手即完成安装，无需插件商店。
            </p>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/12 text-xs font-semibold text-brand">3</span>
            <p className="min-w-0 flex-1 text-sm leading-relaxed text-muted-foreground">
              在任意网页点击该书签；选中文字自动带入摘录，按 <kbd className="kbd-cap">{saveShortcut}</kbd> 快速保存并自动关闭。
            </p>
          </li>
        </ol>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        受限浏览器无法拖拽时，可点击「复制 Bookmarklet 代码」，手动新建书签并把代码粘贴为网址。
      </p>

      {showActions ? (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={previewClip}>
            <MousePointerClick size={13} /> 预览 /clip 弹窗
          </Button>
          <Button variant="primary" size="sm" onClick={copyCode} disabled={!code}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? '已复制代码' : '复制 Bookmarklet 代码'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function BookmarkletDialog({ open, onClose }) {
  const { toast } = useWorkbench();
  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open && typeof window !== 'undefined') {
      setOrigin(window.location.origin);
      setCopied(false);
    }
  }, [open]);

  const code = useMemo(() => (origin ? buildBookmarkletCode(origin) : ''), [origin]);

  async function copyCode() {
    if (!code) return;
    const ok = await copyText(code);
    if (ok) {
      setCopied(true);
      toast.success('已复制 Bookmarklet 代码');
      setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error('复制失败，请手动选择代码复制');
    }
  }

  function previewClip() {
    if (typeof window === 'undefined') return;
    const base = origin || window.location.origin;
    const demo = `${base}/clip?url=${encodeURIComponent('https://example.com/')}&title=${encodeURIComponent('Example Domain')}&note=${encodeURIComponent('预览：这是一条从网页摘录的示例文字')}`;
    window.open(demo, 'orbit_clip', 'width=480,height=600,menubar=no,toolbar=no,location=no,status=no');
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="浏览器免安装一键收藏"
      description="免插件商店、免权限审批：拖进书签栏，随时一键将任意网页收入 Orbit。"
      size="md"
      width="464px"
      headerIcon={<Zap size={17} />}
      footer={
        <>
          <Button variant="ghost" size="md" onClick={previewClip}>
            <MousePointerClick size={13} /> 预览 /clip 弹窗
          </Button>
          <Button variant="primary" size="md" onClick={copyCode} disabled={!code}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? '已复制代码' : '复制 Bookmarklet 代码'}
          </Button>
        </>
      }
    >
      <BookmarkletInstallBox active={open} showActions={false} />
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* 7. Clip an arbitrary web page into a note                                   */
/* -------------------------------------------------------------------------- */

export function ClipNoteDialog({ open, folders = [], onClose, onClipped }) {
  const { toast, openNote } = useWorkbench();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [folderId, setFolderId] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!open) return;
    setUrl('');
    setTitle('');
    setFolderId('');
    setRunning(false);
    setError('');
    setResult(null);
  }, [open]);

  const folderOptions = useMemo(() => flattenOptions(folders), [folders]);

  async function submit() {
    if (running) return;
    const parsed = normalizeHttpUrl(url);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setError('');
    setRunning(true);
    try {
      const res = await api.post('/api/bookmarks/clip-note', {
        url: parsed.url,
        title: title.trim() || undefined,
        folderId: folderId || null,
      });
      const d = res.data || {};
      setResult(d);
      toast.success('已剪藏为笔记');
      await onClipped?.(d.note);
    } catch (err) {
      setError(err?.message || '剪藏失败，请确认网页可以公开访问后重试');
    } finally {
      setRunning(false);
    }
  }

  function openClippedNote() {
    const noteId = result?.note?.id;
    if (noteId) openNote(noteId);
    onClose?.();
  }

  const footer = result ? (
    <>
      <Button variant="ghost" onClick={onClose}>
        关闭
      </Button>
      <Button variant="primary" onClick={openClippedNote} disabled={!result?.note?.id}>
        <FileText size={14} /> 打开笔记
      </Button>
    </>
  ) : (
    <>
      <Button variant="ghost" onClick={onClose} disabled={running}>
        取消
      </Button>
      <Button variant="primary" onClick={submit} disabled={running}>
        {running ? <Spinner size={13} /> : <FileText size={14} />}
        {running ? '正在抓取正文…' : '开始剪藏'}
      </Button>
    </>
  );

  return (
    <Modal
      open={open}
      onClose={running ? undefined : onClose}
      title="剪藏网页为笔记"
      description="抓取网页正文并转换成 Markdown 笔记，保存到本地知识库。已有书签也可以直接在卡片上点击剪藏。"
      size="md"
      headerIcon={<FileText size={17} />}
      footer={footer}
    >
      {result ? (
        <div className="space-y-3">
          <div className="rounded-[14px] border border-success/30 bg-success/10 p-4">
            <div className="flex items-center gap-2 text-base font-semibold text-success">
              <CheckCircle2 size={15} /> 已剪藏为笔记
            </div>
            <div className="mt-2 break-words text-md font-medium text-foreground">
              {result.note?.title || '剪藏笔记'}
            </div>
            {result.page?.url ? (
              <div className="mt-1 break-all font-mono text-xs text-muted-foreground">{result.page.url}</div>
            ) : null}
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              正文已转为 Markdown，并打好 <code className="rounded bg-muted px-1 py-0.5 text-xs">clipped</code> 标签，可以在笔记模块里继续编辑。
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="网页地址" htmlFor="clip-url">
            <Input
              id="clip-url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (error) setError('');
              }}
              placeholder="https://example.com/article"
              autoComplete="off"
              spellCheck={false}
              data-autofocus
              aria-invalid={!!error}
              className="h-9"
              style={error ? { borderColor: 'var(--destructive)' } : undefined}
            />
            {error ? (
              <p role="alert" className="mt-1.5 rounded-[10px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm leading-relaxed text-destructive">
                {error}
              </p>
            ) : null}
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="笔记标题" htmlFor="clip-title" hint="可选">
              <Input
                id="clip-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="默认使用网页标题"
                className="h-9"
              />
            </Field>
            <Field label="保存到笔记本" htmlFor="clip-folder" hint="可选">
              <Select id="clip-folder" value={folderId} onChange={(e) => setFolderId(e.target.value)} className="h-9" style={SELECT_STYLE}>
                <option value="">未分类</option>
                {folderOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {`${'\u3000'.repeat(o.depth)}${o.name}`}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <p className="rounded-[12px] border border-border/60 bg-card/40 px-3 py-2.5 text-sm leading-relaxed text-muted-foreground">
            仅支持 http / https 链接。抓取正文需要网页可以公开访问，可能需要几秒钟；付费墙、登录页或纯动态渲染的页面可能只能剪藏到很少的内容。
          </p>
        </div>
      )}
    </Modal>
  );
}
