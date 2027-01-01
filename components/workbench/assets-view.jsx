'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  File as FileIcon,
  FileText,
  Film,
  Image as ImageIcon,
  Images,
  LayoutGrid,
  Library,
  Link2,
  Music,
  Paperclip,
  Pencil,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import ResizeHandle from './resize-handle.jsx';
import {
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  EmptyState,
  IconButton,
  Input,
  Label,
  Modal,
  Textarea,
} from '@/components/ui/index.js';
import { api, downloadBlob, formatBytes, formatDate } from '@/lib/api.js';
import { cn, readFileAsDataUrl } from '@/lib/utils.js';

const KIND_META = {
  image: { label: '图片', icon: ImageIcon },
  pdf: { label: 'PDF 文档', icon: FileText },
  video: { label: '视频', icon: Film },
  audio: { label: '音频', icon: Music },
  file: { label: '文件', icon: FileIcon },
};

const CATEGORIES = [
  { id: 'all', label: '全部', icon: LayoutGrid },
  { id: 'image', label: '图片', icon: ImageIcon },
  { id: 'pdf', label: 'PDF 文档', icon: FileText },
  { id: 'media', label: '视频与音频', icon: Film },
  { id: 'file', label: '其他文件', icon: FileIcon },
  { id: 'library', label: '独立资料库', icon: Library },
  { id: 'note', label: '笔记附件', icon: Paperclip },
];

function matchesCategory(asset, categoryId) {
  if (categoryId === 'all') return true;
  if (categoryId === 'library') return asset.source === 'library';
  if (categoryId === 'note') return asset.source === 'note';
  if (categoryId === 'image') return asset.kind === 'image';
  if (categoryId === 'pdf') return asset.kind === 'pdf';
  if (categoryId === 'media') return asset.kind === 'video' || asset.kind === 'audio';
  if (categoryId === 'file') return asset.kind === 'file';
  return true;
}

/** Avoid display:none overrides on `.orbit-drawer` by choosing the presentation in JS. */
function useMediaQuery(query) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    if (mql.addEventListener) mql.addEventListener('change', update);
    else mql.addListener(update);
    return () => {
      if (mql.removeEventListener) mql.removeEventListener('change', update);
      else mql.removeListener(update);
    };
  }, [query]);
  return matches;
}

async function copyText(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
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

function parseTags(raw) {
  return String(raw || '')
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function hasFiles(event) {
  const types = event.dataTransfer?.types;
  if (!types) return false;
  if (typeof types.includes === 'function') return types.includes('Files');
  return Array.from(types).includes('Files');
}

function AssetCard({ asset, selected, onSelect }) {
  const meta = KIND_META[asset.kind] || KIND_META.file;
  const Icon = meta.icon;
  const tags = asset.tags || [];
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`查看资源：${asset.title || asset.filename}`}
      className={cn(
        'group relative flex min-w-0 flex-col overflow-hidden rounded-[14px] border bg-card/70 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-brand/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
        selected ? 'border-brand/50 ring-2 ring-brand/20' : 'border-border/70',
      )}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted/40">
        {asset.kind === 'image' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={asset.previewUrl || asset.url}
            alt={asset.title || asset.filename || ''}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center"
            style={{ background: 'radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--brand) 20%, transparent), transparent 62%)' }}
          >
            <Icon size={30} className="text-muted-foreground" />
          </div>
        )}
        <span className="absolute left-2 top-2 max-w-[calc(100%-16px)] truncate rounded-full border border-border/60 bg-background/80 px-2 py-[2px] text-xs font-medium text-muted-foreground backdrop-blur">
          {asset.source === 'note' ? '笔记附件' : '资料库'}
        </span>
        {asset.kind === 'pdf' || asset.kind === 'video' || asset.kind === 'audio' ? (
          <span className="absolute right-2 top-2 rounded-md border border-border/70 bg-background/85 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-foreground">
            {asset.kind === 'pdf' ? 'PDF' : asset.kind === 'video' ? 'VIDEO' : 'AUDIO'}
          </span>
        ) : null}
      </div>
      <div className="min-w-0 p-2.5">
        <div className="truncate text-md font-medium text-foreground" title={asset.title || asset.filename}>
          {asset.title || asset.filename}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 truncate">
            {meta.label}
            {asset.source === 'note' && asset.noteTitle ? ` · ${asset.noteTitle}` : ''}
          </span>
          <span className="shrink-0 tabular-nums">{formatBytes(asset.size)}</span>
        </div>
        {asset.source === 'library' && tags.length > 0 ? (
          <div className="mt-1.5 flex flex-wrap gap-1 overflow-hidden" style={{ maxHeight: 20 }}>
            {tags.slice(0, 2).map((tag) => (
              <span
                key={tag}
                className="max-w-[82px] truncate rounded-full border border-border/60 bg-muted/50 px-1.5 py-[1px] text-xs text-muted-foreground"
              >
                #{tag}
              </span>
            ))}
            {tags.length > 2 ? <span className="text-xs leading-5 text-muted-foreground">+{tags.length - 2}</span> : null}
          </div>
        ) : null}
      </div>
    </button>
  );
}

function AssetInspector({
  asset,
  busy,
  onOpenNote,
  onCopyMarkdown,
  onCopyLink,
  onDownload,
  onRename,
  onShrink,
  onDelete,
  onSaveMeta,
}) {
  const uid = useId();
  const [title, setTitle] = useState(asset.title || '');
  const [tags, setTags] = useState((asset.tags || []).join(', '));
  const [description, setDescription] = useState(asset.notes || '');

  useEffect(() => {
    setTitle(asset.title || '');
    setTags((asset.tags || []).join(', '));
    setDescription(asset.notes || '');
  }, [asset.id, asset.title, asset.tags, asset.notes]);

  const meta = KIND_META[asset.kind] || KIND_META.file;
  const Icon = meta.icon;
  const tagList = parseTags(tags);
  const cleanTitle = title.trim();
  const dirty =
    cleanTitle !== (asset.title || '') ||
    tagList.join(',') !== (asset.tags || []).join(',') ||
    description !== (asset.notes || '');
  const refs = asset.usedByNotes || [];
  const isLibrary = asset.source === 'library';

  const infoRows = [
    ['类型', asset.mimeType ? `${meta.label} · ${asset.mimeType}` : meta.label],
    ['大小', formatBytes(asset.size)],
    ['创建时间', formatDate(asset.createdAt, true) || '—'],
    ['更新时间', formatDate(asset.updatedAt, true) || '—'],
    ['位置', isLibrary ? asset.relPath || '—' : asset.relativePath || asset.relPath || '—'],
  ];

  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <div className="break-words text-lg font-semibold leading-snug text-foreground">{asset.title || asset.filename}</div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Badge tone={asset.source === 'note' ? 'warning' : 'brand'}>{asset.source === 'note' ? '笔记附件' : '独立资料库'}</Badge>
          <Badge tone="neutral">{meta.label}</Badge>
          {asset.exists === false ? <Badge tone="danger">文件缺失</Badge> : null}
        </div>
      </div>

      {/* Preview */}
      <div className="flex min-h-[140px] w-full items-center justify-center overflow-hidden rounded-[14px] border border-border/70 bg-muted/30">
        {asset.kind === 'image' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={asset.url} alt={asset.title || asset.filename || ''} className="max-h-[380px] w-full object-contain" />
        ) : asset.kind === 'pdf' ? (
          <iframe
            title={`PDF 预览：${asset.title || asset.filename}`}
            src={asset.url}
            className="h-[340px] w-full border-0 bg-white"
          />
        ) : asset.kind === 'video' ? (
          <video controls playsInline preload="metadata" src={asset.url} className="max-h-[360px] w-full" />
        ) : asset.kind === 'audio' ? (
          <div className="w-full p-4">
            <audio controls preload="metadata" src={asset.url} className="w-full" />
          </div>
        ) : (
          <div className="flex w-full flex-col items-center gap-2 p-6 text-center">
            <Icon size={30} className="text-muted-foreground" />
            <div className="max-w-full break-all text-sm text-muted-foreground">{asset.filename}</div>
            <a href={asset.url} download={asset.filename} className="text-sm font-medium text-brand hover:underline">
              下载文件
            </a>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
        <Button variant="secondary" size="sm" className="min-[400px]:col-span-2" onClick={onCopyMarkdown} disabled={busy}>
          <Copy size={13} /> 复制 Markdown
        </Button>
        <Button variant="outline" size="sm" onClick={onCopyLink} disabled={busy}>
          <Link2 size={13} /> 复制链接
        </Button>
        <Button variant="outline" size="sm" onClick={onDownload} disabled={busy}>
          <Download size={13} /> 下载
        </Button>
        <Button variant="outline" size="sm" onClick={onRename} disabled={busy}>
          <Pencil size={13} /> 重命名
        </Button>
        {asset.kind === 'image' ? (
          <Button variant="subtle" size="sm" onClick={onShrink} disabled={busy}>
            <Sparkles size={13} /> WebP 瘦身
          </Button>
        ) : null}
        <Button
          variant="destructive"
          size="sm"
          className="min-[400px]:col-span-2"
          onClick={onDelete}
          disabled={busy}
        >
          <Trash2 size={13} /> 删除资源
        </Button>
      </div>

      {/* Metadata editor */}
      {isLibrary ? (
        <div className="space-y-2.5 rounded-[14px] border border-border/70 bg-card/50 p-3">
          <div>
            <Label htmlFor={`${uid}-title`}>标题</Label>
            <Input
              id={`${uid}-title`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="给这份资源起个名字"
              maxLength={120}
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-tags`} hint="逗号分隔">
              标签
            </Label>
            <Input
              id={`${uid}-tags`}
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="设计, 截图, 参考"
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-notes`}>备注</Label>
            <Textarea
              id={`${uid}-notes`}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="这份资源的用途、来源或说明"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs text-muted-foreground">
              {dirty ? '有未保存的修改' : '修改已同步'}
            </span>
            <Button
              variant="primary"
              size="sm"
              onClick={() => onSaveMeta({ title: cleanTitle, tags: tagList, notes: description })}
              disabled={busy || !dirty || !cleanTitle}
            >
              保存信息
            </Button>
          </div>
        </div>
      ) : null}

      {/* Reverse references */}
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Link2 size={12} /> 被以下笔记引用
          </span>
          <span className="text-xs tabular-nums">{refs.length} 篇</span>
        </div>
        {refs.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {refs.map((note) => (
              <button
                key={note.noteId}
                type="button"
                onClick={() => onOpenNote(note.noteId)}
                title={`打开笔记：${note.title}`}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/80 bg-card/70 px-2.5 py-1 text-xs text-foreground transition-colors hover:border-brand/40 hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
              >
                <FileText size={11} className="shrink-0 text-brand" />
                <span className="max-w-[190px] truncate">{note.title || '未命名笔记'}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground">
            {isLibrary ? '还没有笔记引用它，可通过「复制 Markdown」插入到笔记中。' : '笔记正文暂未引用这个附件。'}
          </p>
        )}
        {asset.source === 'note' && asset.noteId ? (
          <button
            type="button"
            onClick={() => onOpenNote(asset.noteId)}
            className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full border border-warning/25 bg-warning/10 px-2.5 py-1 text-xs font-medium text-warning transition-colors hover:bg-warning/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
          >
            <FileText size={11} className="shrink-0" />
            <span className="max-w-[210px] truncate">所属笔记：{asset.noteTitle || '打开笔记'}</span>
          </button>
        ) : null}
      </div>

      {/* File info */}
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground">文件信息</div>
        <dl className="space-y-1.5 rounded-[14px] border border-border/70 bg-card/40 p-3">
          {infoRows.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-3 text-sm">
              <dt className="shrink-0 text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-all text-right text-foreground/85">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export default function AssetsView() {
  const { refresh, openNote, toast, storeVersion } = useWorkbench();
  const [assets, setAssets] = useState([]);
  const [stats, setStats] = useState({ total: 0, images: 0, totalSize: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [railWidth, setRailWidth] = useState(208);
  const [dragActive, setDragActive] = useState(false);
  const [uploads, setUploads] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState('');

  const [renameTarget, setRenameTarget] = useState(null);
  const [renameName, setRenameName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [orphanModal, setOrphanModal] = useState(false);
  const [orphans, setOrphans] = useState([]);
  const [orphanScanned, setOrphanScanned] = useState(false);
  const [orphanError, setOrphanError] = useState('');
  const [orphanConfirm, setOrphanConfirm] = useState(false);

  const isXl = useMediaQuery('(min-width: 1280px)');
  const fileInputRef = useRef(null);
  const dragDepthRef = useRef(0);
  const requestSeqRef = useRef(0);
  const loadedOnceRef = useRef(false);

  const loadAssets = useCallback(async ({ silent = false } = {}) => {
    const seq = (requestSeqRef.current += 1);
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/api/assets');
      if (seq !== requestSeqRef.current) return;
      const data = res.data || {};
      const list = Array.isArray(data.assets) ? data.assets : [];
      setAssets(list);
      setStats(
        data.stats || {
          total: list.length,
          images: list.filter((a) => a.kind === 'image').length,
          totalSize: list.reduce((sum, a) => sum + (a.size || 0), 0),
        },
      );
      setLoadError('');
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setLoadError(err?.message || '加载资源库失败');
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAssets({ silent: loadedOnceRef.current });
    loadedOnceRef.current = true;
  }, [loadAssets, storeVersion]);

  const selected = useMemo(() => assets.find((a) => a.id === selectedId) || null, [assets, selectedId]);

  const categoryCounts = useMemo(() => {
    const counts = { all: assets.length };
    for (const cat of CATEGORIES) {
      if (cat.id === 'all') continue;
      counts[cat.id] = assets.filter((a) => matchesCategory(a, cat.id)).length;
    }
    return counts;
  }, [assets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assets.filter((asset) => {
      if (!matchesCategory(asset, category)) return false;
      if (!q) return true;
      const haystack = `${asset.title || ''} ${asset.filename || ''} ${asset.relPath || ''} ${asset.relativePath || ''} ${(asset.tags || []).join(' ')} ${asset.notes || ''} ${asset.noteTitle || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [assets, category, query]);

  const totalSelectedSize = useMemo(
    () => filtered.reduce((sum, a) => sum + (a.size || 0), 0),
    [filtered],
  );

  const uploadFiles = useCallback(
    async (fileList) => {
      const files = Array.from(fileList || []);
      if (!files.length) return;
      if (uploading) {
        toast.info('请等待当前上传完成');
        return;
      }
      const batch = files.map((file, index) => ({
        id: `${Date.now()}-${index}-${file.name}`,
        name: file.name,
        size: file.size,
        status: 'pending',
        error: '',
      }));
      setUploads((prev) => [...batch, ...prev]);
      setUploading(true);
      let okCount = 0;
      let failCount = 0;
      let firstError = '';
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const item = batch[i];
        setUploads((prev) => prev.map((u) => (u.id === item.id ? { ...u, status: 'uploading' } : u)));
        try {
          const form = new FormData();
          form.append('file', file, file.name);
          await api.post('/api/assets', form);
          okCount += 1;
          setUploads((prev) => prev.map((u) => (u.id === item.id ? { ...u, status: 'done' } : u)));
        } catch (err) {
          failCount += 1;
          if (!firstError) firstError = err?.message || '上传失败';
          setUploads((prev) =>
            prev.map((u) => (u.id === item.id ? { ...u, status: 'error', error: err?.message || '上传失败' } : u)),
          );
        }
      }
      setUploading(false);
      if (okCount > 0) {
        toast.success(failCount === 0 ? `已上传 ${okCount} 个文件` : `已上传 ${okCount} 个，${failCount} 个失败`);
        await refresh();
        await loadAssets({ silent: true });
      } else {
        toast.error(failCount === 1 ? `上传失败：${firstError}` : `${failCount} 个文件上传失败：${firstError}`);
      }
    },
    [loadAssets, refresh, toast, uploading],
  );

  const handlePickFiles = (event) => {
    const files = event.target.files;
    if (files?.length) uploadFiles(files);
    event.target.value = '';
  };

  const handleDragEnter = (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragActive(true);
  };
  const handleDragOver = (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };
  const handleDragLeave = () => {
    // dragleave's dataTransfer.types can be empty in protected mode, so rely on the enter counter.
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  };
  const handleDrop = (event) => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    const files = event.dataTransfer?.files;
    if (files?.length) uploadFiles(files);
  };

  async function handleCopyMarkdown(asset) {
    const label = String(asset.title || asset.filename || 'file').replace(/[[\]]/g, '\\$&');
    const md = asset.kind === 'image' ? `![${label}](${asset.url})` : `[${label}](${asset.url})`;
    const ok = await copyText(md);
    if (ok) toast.success('已复制 Markdown 引用');
    else toast.error('复制失败，请检查浏览器的剪贴板权限');
  }

  async function handleCopyLink(asset) {
    let url = asset.url;
    try {
      url = new URL(asset.url, window.location.origin).href;
    } catch {
      /* keep as-is */
    }
    const ok = await copyText(url);
    if (ok) toast.success('已复制资源链接');
    else toast.error('复制失败，请检查浏览器的剪贴板权限');
  }

  async function handleDownload(asset) {
    setBusy('download');
    try {
      const res = await fetch(asset.url, { cache: 'no-store', credentials: 'same-origin' });
      if (!res.ok) throw new Error(`下载失败（HTTP ${res.status}）`);
      const blob = await res.blob();
      downloadBlob(blob, asset.filename || 'download');
    } catch (err) {
      toast.error(err?.message || '下载失败');
    } finally {
      setBusy('');
    }
  }

  async function handleSaveMeta(asset, draft) {
    setBusy('meta');
    try {
      await api.put('/api/assets', {
        relPath: asset.relPath,
        title: draft.title,
        tags: draft.tags,
        notes: draft.notes,
      });
      await refresh();
      await loadAssets({ silent: true });
      toast.success('资源信息已保存');
    } catch (err) {
      toast.error(err?.message || '保存资源信息失败');
    } finally {
      setBusy('');
    }
  }

  function openRename(asset) {
    setRenameTarget(asset);
    setRenameName(asset.filename || '');
  }

  async function handleRename() {
    if (!renameTarget || busy) return;
    const next = renameName.trim();
    if (!next) {
      toast.error('请输入新的文件名');
      return;
    }
    if (next === renameTarget.filename) {
      setRenameTarget(null);
      return;
    }
    setBusy('rename');
    try {
      const body =
        renameTarget.source === 'library'
          ? { relPath: renameTarget.relPath, newFilename: next }
          : { noteId: renameTarget.noteId, filename: renameTarget.filename, newFilename: next };
      const res = await api.put('/api/assets', body);
      const updated = res.data?.asset || {};
      const nextId =
        renameTarget.source === 'library'
          ? `lib:${updated.relPath || renameTarget.relPath}`
          : `note:${updated.noteId || renameTarget.noteId}:${updated.filename || next}`;
      setRenameTarget(null);
      setRenameName('');
      await refresh();
      await loadAssets({ silent: true });
      setSelectedId(nextId);
      toast.success('已重命名，笔记中的引用已同步更新');
    } catch (err) {
      toast.error(err?.message || '重命名失败');
    } finally {
      setBusy('');
    }
  }

  async function handleShrink(asset) {
    if (busy) return;
    setBusy('shrink');
    try {
      const img = new window.Image();
      img.decoding = 'async';
      await new Promise((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('图片加载失败，无法转换'));
        img.src = asset.url;
      });
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      if (!width || !height) throw new Error('图片尺寸无效，无法转换');
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('当前浏览器不支持 Canvas');
      ctx.drawImage(img, 0, 0, width, height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
      if (!blob) throw new Error('WebP 编码失败');
      const base = String(asset.filename || 'image').replace(/\.[^.]+$/, '');
      const newFilename = `${base}.webp`;
      const webpFile = new File([blob], newFilename, { type: 'image/webp' });
      const dataUrl = await readFileAsDataUrl(webpFile);
      // PUT /api/assets expects raw base64; strip the Data URL prefix or the decoded bytes get corrupted.
      const dataBase64 = String(dataUrl).replace(/^data:[^;]+;base64,/, '');
      const body =
        asset.source === 'library'
          ? { relPath: asset.relPath, dataBase64, newFilename }
          : { noteId: asset.noteId, filename: asset.filename, dataBase64, newFilename };
      const res = await api.put('/api/assets', body);
      const updated = res.data?.asset || {};
      const nextId =
        asset.source === 'library'
          ? `lib:${updated.relPath || asset.relPath}`
          : `note:${updated.noteId || asset.noteId}:${updated.filename || newFilename}`;
      const oldSize = asset.size || 0;
      const newSize = blob.size;
      await refresh();
      await loadAssets({ silent: true });
      setSelectedId(nextId);
      const reduced = oldSize > newSize ? Math.round((1 - newSize / oldSize) * 100) : 0;
      toast.success(
        oldSize > newSize
          ? `已转为 WebP：${formatBytes(oldSize)} → ${formatBytes(newSize)}（减少 ${reduced}%）`
          : `已转为 WebP：${formatBytes(oldSize)} → ${formatBytes(newSize)}`,
      );
    } catch (err) {
      toast.error(err?.message || 'WebP 转换失败');
    } finally {
      setBusy('');
    }
  }

  async function handleDelete() {
    if (!deleteTarget || busy) return;
    setBusy('delete');
    try {
      const body =
        deleteTarget.source === 'library'
          ? { relPath: deleteTarget.relPath }
          : { noteId: deleteTarget.noteId, filename: deleteTarget.filename };
      await api.del('/api/assets', body);
      if (selectedId === deleteTarget.id) setSelectedId('');
      setDeleteTarget(null);
      await refresh();
      await loadAssets({ silent: true });
      toast.success('已删除资源');
    } catch (err) {
      toast.error(err?.message || '删除资源失败');
    } finally {
      setBusy('');
    }
  }

  const scanOrphans = useCallback(async () => {
    setBusy('orphan');
    setOrphanError('');
    try {
      const res = await api.post('/api/settings/actions', { action: 'cleanup-assets', remove: false, includeLibrary: true });
      setOrphans(res.data?.orphans || []);
      setOrphanScanned(true);
    } catch (err) {
      setOrphanError(err?.message || '扫描孤儿文件失败');
      setOrphanScanned(false);
    } finally {
      setBusy('');
    }
  }, []);

  function openOrphanModal() {
    setOrphanModal(true);
    setOrphans([]);
    setOrphanScanned(false);
    setOrphanError('');
    scanOrphans();
  }

  async function handleMigrateUploads() {
    if (busy) return;
    setBusy('migrate-uploads');
    try {
      const res = await api.post('/api/settings/actions', { action: 'migrate-uploads' });
      const migrated = res.data?.migrated ?? 0;
      if (migrated > 0) {
        toast.success(`已迁移 ${migrated} 个旧 uploads 文件`);
        await refresh();
        await loadAssets({ silent: true });
        setBusy('');
        await scanOrphans();
      } else {
        toast.info('没有需要迁移的旧 uploads 文件');
      }
    } catch (err) {
      toast.error(err?.message || '迁移旧 uploads 失败');
    } finally {
      setBusy((prev) => (prev === 'migrate-uploads' ? '' : prev));
    }
  }

  async function handleCleanOrphans() {
    if (busy) return;
    setBusy('orphan-clean');
    try {
      const res = await api.post('/api/settings/actions', { action: 'cleanup-assets', remove: true, includeLibrary: true });
      const removed = res.data?.removed ?? 0;
      setOrphanConfirm(false);
      setOrphanModal(false);
      setOrphans([]);
      setOrphanScanned(false);
      await refresh();
      await loadAssets({ silent: true });
      toast.success(`已清理 ${removed} 个孤儿文件`);
    } catch (err) {
      toast.error(err?.message || '清理孤儿文件失败');
    } finally {
      setBusy('');
    }
  }

  const anyModalOpen = !!(renameTarget || deleteTarget || (orphanModal && !isXl));
  const deleteRefs = deleteTarget?.usedByNotes || [];

  const editor = selected ? (
    <AssetInspector
      key={selected.id}
      asset={selected}
      busy={!!busy}
      onOpenNote={openNote}
      onCopyMarkdown={() => handleCopyMarkdown(selected)}
      onCopyLink={() => handleCopyLink(selected)}
      onDownload={() => handleDownload(selected)}
      onRename={() => openRename(selected)}
      onShrink={() => handleShrink(selected)}
      onDelete={() => setDeleteTarget(selected)}
      onSaveMeta={(draft) => handleSaveMeta(selected, draft)}
    />
  ) : null;

  const renderCategoryButton = (cat, horizontal) => {
    const Icon = cat.icon;
    const active = category === cat.id;
    return (
      <button
        key={cat.id}
        type="button"
        aria-pressed={active}
        onClick={() => setCategory(cat.id)}
        className={cn(
          'flex items-center gap-2 rounded-[7px] text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
          horizontal ? 'shrink-0 whitespace-nowrap px-2.5 py-1.5' : 'w-full justify-between px-2.5 py-1.5',
          active
            ? 'bg-accent text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-border/75'
            : 'text-muted-foreground hover:bg-accent/55 hover:text-foreground',
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Icon size={14} className={active ? 'shrink-0 text-brand' : 'shrink-0'} />
          <span className="truncate">{cat.label}</span>
        </span>
        <span className={cn('text-xs tabular-nums', active ? 'text-brand' : 'text-muted-foreground')}>
          {categoryCounts[cat.id] ?? 0}
        </span>
      </button>
    );
  };

  return (
    <div
      className="relative flex h-full min-h-0 w-full"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Desktop category rail */}
      <aside
        style={{ width: railWidth }}
        className="hidden shrink-0 flex-col border-r border-border/70 bg-surface/60 lg:flex"
      >
        <div className="shrink-0 px-3 pb-2 pt-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-[9px] bg-brand/12 text-brand">
              <Images size={14} />
            </span>
            <div className="min-w-0">
              <div className="truncate text-base font-semibold">资源库</div>
              <div className="truncate text-xs tabular-nums text-muted-foreground">
                {stats.total} 个文件 · {formatBytes(stats.totalSize)}
              </div>
            </div>
          </div>
        </div>
        <nav aria-label="资源分类" className="orbit-scroll min-h-0 flex-1 space-y-0.5 px-2 pb-4">
          {CATEGORIES.map((cat) => renderCategoryButton(cat, false))}
        </nav>
        <div className="shrink-0 border-t border-border/60 p-2.5">
          <Button variant="outline" size="sm" className="w-full" onClick={openOrphanModal} disabled={busy === 'orphan'}>
            <Sparkles size={13} /> 孤儿清理
          </Button>
        </div>
      </aside>
      <ResizeHandle
        width={railWidth}
        min={176}
        max={300}
        defaultValue={208}
        onChange={setRailWidth}
        storageKey="orbit:assetsRailWidth"
        className="hidden lg:block"
        ariaLabel="拖拽调整资源分类栏宽度 · 双击复位"
      />

      {/* Main column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex flex-col gap-2 border-b border-border/60 px-3 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
          <div className="flex min-w-0 items-center gap-2 sm:flex-1">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-brand/12 text-brand lg:hidden">
              <Images size={15} />
            </span>
            <h2 className="shrink-0 truncate text-lg font-semibold tracking-tight lg:hidden">个人资源库</h2>
            <div className="relative min-w-0 flex-1 lg:max-w-[340px]">
              <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索文件名、标题、标签、备注…"
                aria-label="搜索资源库"
                className="h-9"
                style={{ paddingLeft: 32 }}
              />
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={handlePickFiles}
              aria-label="选择要上传的资源文件"
            />
            <Button variant="primary" size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
              {uploading ? <RefreshCw size={13} className="animate-spin-slow" /> : <Upload size={13} />}
              {uploading ? '上传中…' : '上传文件'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="lg:hidden"
              onClick={openOrphanModal}
              disabled={busy === 'orphan'}
            >
              <Sparkles size={13} /> 孤儿清理
            </Button>
          </div>
        </header>

        {/* Mobile category chips */}
        <nav aria-label="资源分类" className="no-scrollbar flex shrink-0 gap-1 overflow-x-auto border-b border-border/60 px-3 py-2 lg:hidden">
          {CATEGORIES.map((cat) => renderCategoryButton(cat, true))}
        </nav>

        <div className="flex min-h-0 flex-1">
          {/* Grid area */}
          <div className="orbit-scroll min-h-0 min-w-0 flex-1 px-3 pb-6 pt-3 sm:px-5">
            {uploads.length > 0 ? (
              <div className="mb-3 rounded-[14px] border border-border/70 bg-card/60 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-sm font-medium text-muted-foreground">
                    上传队列 {uploading ? '· 正在上传…' : '· 已结束'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setUploads([])}
                    disabled={uploading}
                    className="text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                  >
                    清除记录
                  </button>
                </div>
                <div className="orbit-scroll max-h-32 space-y-1.5 pr-1">
                  {uploads.map((item) => (
                    <div key={item.id} className="flex items-center gap-2 text-sm">
                      {item.status === 'done' ? (
                        <CheckCircle2 size={13} className="shrink-0 text-success" />
                      ) : item.status === 'error' ? (
                        <AlertCircle size={13} className="shrink-0 text-destructive" />
                      ) : (
                        <RefreshCw
                          size={13}
                          className={cn('shrink-0 text-muted-foreground', item.status === 'uploading' && 'animate-spin-slow')}
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate" title={item.name}>
                        {item.name}
                      </span>
                      <span
                        className={cn(
                          'min-w-0 max-w-[55%] shrink-0 truncate text-xs',
                          item.status === 'error' ? 'text-destructive' : 'text-muted-foreground',
                        )}
                        title={item.status === 'error' ? item.error : formatBytes(item.size)}
                      >
                        {item.status === 'error' ? item.error : formatBytes(item.size)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm text-muted-foreground">
                {query.trim() || category !== 'all' ? (
                  <>
                    <span className="font-medium text-foreground/85">{filtered.length}</span> 个匹配 · {formatBytes(totalSelectedSize)}
                    <span className="mx-1.5 opacity-50">/</span>
                    共 {stats.total} 个 · {formatBytes(stats.totalSize)}
                  </>
                ) : (
                  <>
                    <span className="font-medium text-foreground/85">{stats.total}</span> 个文件 · {formatBytes(stats.totalSize)} · {stats.images} 张图片
                  </>
                )}
              </div>
              {(query.trim() || category !== 'all') ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setCategory('all');
                  }}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-brand"
                >
                  <X size={11} /> 清除筛选
                </button>
              ) : null}
            </div>

            {loading && assets.length === 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-3">
                {Array.from({ length: 8 }).map((_, index) => (
                  <div key={index} className="overflow-hidden rounded-[14px] border border-border/60 bg-card/50">
                    <div className="orbit-skeleton aspect-[4/3] w-full" />
                    <div className="space-y-2 p-2.5">
                      <div className="orbit-skeleton h-3 w-3/4" />
                      <div className="orbit-skeleton h-2.5 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : loadError && assets.length === 0 ? (
              <EmptyState
                icon={<AlertCircle size={18} />}
                title="资源库加载失败"
                description={loadError}
                action={
                  <Button variant="primary" size="sm" onClick={() => loadAssets()}>
                    <RefreshCw size={13} /> 重试
                  </Button>
                }
              />
            ) : assets.length === 0 && !loading ? (
              <EmptyState
                icon={<Images size={18} />}
                title="资源库还是空的"
                description="把图片、PDF、视频或任意附件拖到页面任意位置，或者点击上传。上传后可在笔记里通过 Markdown 引用它们。"
                action={
                  <Button variant="primary" size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                    <Upload size={13} /> 上传第一个文件
                  </Button>
                }
              />
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={<Search size={18} />}
                title="没有符合条件的资源"
                description={query.trim() ? `没有找到包含「${query.trim()}」的文件，换个关键词或清除筛选试试。` : '这个分类下暂时没有资源。'}
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setQuery('');
                      setCategory('all');
                    }}
                  >
                    <X size={13} /> 清除筛选
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-3">
                {filtered.map((asset) => (
                  <AssetCard key={asset.id} asset={asset} selected={selectedId === asset.id} onSelect={() => setSelectedId(asset.id)} />
                ))}
              </div>
            )}
          </div>

          {/* Inline inspector on xl */}
          <aside className="hidden w-[320px] shrink-0 flex-col border-l border-border/60 xl:flex 2xl:w-[360px]">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">资源详情</div>
              {selected ? (
                <IconButton size="icon-sm" onClick={() => setSelectedId('')} aria-label="关闭资源详情">
                  <X size={14} />
                </IconButton>
              ) : null}
            </div>
            <div className="orbit-scroll min-h-0 flex-1 p-4">
              {editor || (
                <EmptyState
                  compact
                  icon={<Images size={18} />}
                  title="选择一个资源"
                  description="点击左侧卡片，查看大图预览、反向引用与整理操作。"
                />
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Upload drag overlay */}
      {dragActive ? (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center border-2 border-dashed border-brand/70 bg-background/80 p-6 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-brand/30 bg-brand/12 text-brand">
              <Upload size={22} />
            </span>
            <div className="text-base font-semibold text-foreground">松开鼠标，上传到资源库</div>
            <div className="text-sm text-muted-foreground">支持图片、PDF、视频、音频与任意文件，单个文件不超过 60MB</div>
          </div>
        </div>
      ) : null}

      {/* Inspector drawer below xl */}
      {!isXl ? (
        <Drawer
          open={!!editor && !anyModalOpen}
          onClose={() => setSelectedId('')}
          title={selected ? selected.title || selected.filename : '资源详情'}
          description={
            selected
              ? selected.source === 'note'
                ? `笔记附件${selected.noteTitle ? ` · ${selected.noteTitle}` : ''}`
                : '独立资料库'
              : ''
          }
          width={560}
        >
          {editor}
        </Drawer>
      ) : null}

      {/* Rename modal */}
      <Modal
        open={!!renameTarget}
        onClose={() => {
          if (busy !== 'rename') {
            setRenameTarget(null);
            setRenameName('');
          }
        }}
        title="重命名资源"
        description={
          renameTarget?.source === 'library'
            ? '重命名会同步改写所有笔记中对它的 Markdown 引用。'
            : '重命名会同步改写所属笔记正文中的附件引用。'
        }
        size="sm"
        footer={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setRenameTarget(null);
                setRenameName('');
              }}
              disabled={busy === 'rename'}
            >
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={handleRename} disabled={busy === 'rename' || !renameName.trim()}>
              {busy === 'rename' ? '保存中…' : '确认重命名'}
            </Button>
          </div>
        }
      >
        <Label htmlFor="asset-rename-input" hint="建议保留扩展名">
          新文件名
        </Label>
        <Input
          id="asset-rename-input"
          value={renameName}
          onChange={(e) => setRenameName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleRename();
          }}
          autoFocus
          maxLength={180}
        />
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => {
          if (busy !== 'delete') setDeleteTarget(null);
        }}
        onConfirm={handleDelete}
        title="删除资源"
        danger
        confirmLabel="删除"
        busy={busy === 'delete'}
        description={
          deleteTarget
            ? `${
                deleteRefs.length > 0
                  ? `它正被 ${deleteRefs.length} 篇笔记引用：${deleteRefs
                      .slice(0, 5)
                      .map((n) => n.title || '未命名笔记')
                      .join('、')}${deleteRefs.length > 5 ? ' 等' : ''}。删除后这些引用将失效。`
                  : '删除后文件会从磁盘永久移除，无法恢复。'
              }${deleteTarget.source === 'note' ? '（这是笔记附件）' : ''}${
                deleteRefs.length === 0 ? '' : ' 仍要删除吗？'
              }`
            : ''
        }
      />

      {/* Orphan cleanup */}
      <Modal
        open={orphanModal}
        onClose={() => {
          if (busy !== 'orphan' && busy !== 'migrate-uploads' && busy !== 'orphan-clean') {
            setOrphanModal(false);
            setOrphanConfirm(false);
          }
        }}
        title="孤儿清理"
        description="找出没有被任何笔记引用、或游离于资料库索引之外的文件。清理只会在你再次确认后永久删除。"
        size="lg"
        footer={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setOrphanModal(false);
                setOrphanConfirm(false);
              }}
              disabled={!!busy}
            >
              关闭
            </Button>
            <Button variant="outline" size="sm" onClick={handleMigrateUploads} disabled={!!busy}>
              {busy === 'migrate-uploads' ? '迁移中…' : '迁移旧 uploads'}
            </Button>
            <Button variant="secondary" size="sm" onClick={scanOrphans} disabled={!!busy}>
              {busy === 'orphan' ? '扫描中…' : '重新扫描'}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setOrphanConfirm(true)}
              disabled={!!busy || !orphanScanned || orphans.length === 0}
            >
              <Trash2 size={13} /> 清理全部孤儿{orphans.length ? `（${orphans.length}）` : ''}
            </Button>
          </div>
        }
      >
        {busy === 'orphan' ? (
          <div className="flex items-center justify-center gap-2 py-10 text-md text-muted-foreground">
            <RefreshCw size={14} className="animate-spin-slow" /> 正在扫描未被引用的文件…
          </div>
        ) : orphanError ? (
          <EmptyState
            compact
            icon={<AlertCircle size={16} />}
            title="扫描失败"
            description={orphanError}
            action={
              <Button variant="outline" size="sm" onClick={scanOrphans} disabled={!!busy}>
                重试
              </Button>
            }
          />
        ) : !orphanScanned ? (
          <div className="py-10 text-center text-md text-muted-foreground">扫描完成后会在这里列出孤儿文件。</div>
        ) : orphans.length === 0 ? (
          <EmptyState
            compact
            icon={<CheckCircle2 size={16} />}
            title="没有发现孤儿文件"
            description="资源库很干净：每个文件都能在笔记引用或资料库索引中找到位置。"
          />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="warning">{orphans.length} 个孤儿文件</Badge>
              <Badge tone="neutral">共 {formatBytes(orphans.reduce((sum, o) => sum + (o.size || 0), 0))}</Badge>
              <span className="text-xs text-muted-foreground">被笔记引用的文件不会列入清理范围。</span>
            </div>
            {['note', 'library'].map((source) => {
              const list = orphans.filter((o) => o.source === source);
              if (!list.length) return null;
              return (
                <div key={source}>
                  <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <span>{source === 'note' ? '笔记附件中未被正文引用' : '资料库中未被笔记引用 / 游离文件'}</span>
                    <span className="text-xs tabular-nums">{list.length}</span>
                  </div>
                  <ul className="space-y-1 rounded-[12px] border border-border/70 bg-card/40 p-2">
                    {list.map((item) => (
                      <li
                        key={`${source}:${item.noteId || ''}:${item.relPath || item.path || item.filename}`}
                        className="flex items-start justify-between gap-3 rounded-lg px-2 py-1.5 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-foreground/90" title={item.title || item.filename}>
                            {item.title || item.filename}
                          </div>
                          <div className="truncate text-xs text-muted-foreground" title={item.relPath || item.path || item.noteTitle}>
                            {source === 'note'
                              ? `${item.noteTitle || '笔记'} · ${item.path || item.filename}`
                              : item.relPath || item.filename}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {item.stray ? <Badge tone="warning">游离文件</Badge> : null}
                          <span className="text-xs tabular-nums text-muted-foreground">{formatBytes(item.size)}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={orphanConfirm}
        onClose={() => {
          if (busy !== 'orphan-clean') setOrphanConfirm(false);
        }}
        onConfirm={handleCleanOrphans}
        title="清理全部孤儿文件"
        danger
        confirmLabel="确认清理"
        busy={busy === 'orphan-clean'}
        description={`将永久删除 ${orphans.length} 个未被任何笔记引用的文件，共 ${formatBytes(
          orphans.reduce((sum, o) => sum + (o.size || 0), 0),
        )}，删除后无法恢复。`}
      />
    </div>
  );
}
