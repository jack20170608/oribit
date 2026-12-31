'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  History,
  GitCommitHorizontal,
  Camera,
  RotateCcw,
  RefreshCw,
  FileClock,
  Plus,
  Clock,
  Loader2,
  GitBranch,
  AlertCircle,
} from 'lucide-react';
import { Modal, Button, IconButton, Badge, EmptyState } from '@/components/ui/index.js';
import { api, relativeTime, formatDate } from '@/lib/api.js';
import { cn } from '@/lib/utils.js';

function splitLines(text) {
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n');
}

/** Simple LCS line diff (add / del / same). */
function diffLines(oldText, newText) {
  const a = splitLines(oldText);
  const b = splitLines(newText);
  if (a.length * b.length > 2_500_000) {
    return { rows: [...a.map((t) => ({ type: 'del', text: t })), ...b.map((t) => ({ type: 'add', text: t }))], add: b.length, del: a.length };
  }
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rows = [];
  let i = 0;
  let j = 0;
  let add = 0;
  let del = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      rows.push({ type: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ type: 'del', text: a[i] });
      del += 1;
      i += 1;
    } else {
      rows.push({ type: 'add', text: b[j] });
      add += 1;
      j += 1;
    }
  }
  while (i < n) {
    rows.push({ type: 'del', text: a[i] });
    del += 1;
    i += 1;
  }
  while (j < m) {
    rows.push({ type: 'add', text: b[j] });
    add += 1;
    j += 1;
  }
  return { rows, add, del };
}

function DiffView({ oldText, newText, emptyLabel }) {
  const diff = useMemo(() => diffLines(oldText ?? '', newText ?? ''), [oldText, newText]);
  if (!newText && !oldText) return <div className="orbit-empty-state py-10 text-xs">{emptyLabel || '选择左侧版本查看差异'}</div>;
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-success">+{diff.add} 新增</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-destructive">-{diff.del} 删除</span>
        <span className="ml-auto">左：当前版本与所选快照逐行对比</span>
      </div>
      <div className="orbit-scroll max-h-[46vh] overflow-auto rounded-xl border border-border bg-[var(--code-bg)] font-[var(--font-content-mono)] text-[11.5px] leading-[1.7]">
        {diff.rows.map((row, idx) => (
          <div
            key={idx}
            className={cn(
              'flex whitespace-pre-wrap break-words border-l-2 px-2.5',
              row.type === 'add' && 'border-success/70 bg-success/10 text-success',
              row.type === 'del' && 'border-destructive/70 bg-destructive/10 text-destructive',
              row.type === 'same' && 'border-transparent text-muted-foreground',
            )}
          >
            <span className="mr-2 w-3 shrink-0 select-none opacity-60">{row.type === 'add' ? '+' : row.type === 'del' ? '-' : ' '}</span>
            <span>{row.text || ' '}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function NoteHistoryDialog({ open, onClose, noteId, noteTitle, currentContent = '', onRestored }) {
  const [tab, setTab] = useState('local');
  const [snapshots, setSnapshots] = useState([]);
  const [loadingLocal, setLoadingLocal] = useState(false);
  const [localError, setLocalError] = useState('');
  const [selectedSnapshot, setSelectedSnapshot] = useState('');
  const [snapshotMarkdown, setSnapshotMarkdown] = useState('');
  const [git, setGit] = useState(null);
  const [loadingGit, setLoadingGit] = useState(false);
  const [gitError, setGitError] = useState('');
  const [selectedCommit, setSelectedCommit] = useState('');
  const [commitContent, setCommitContent] = useState('');
  const [busy, setBusy] = useState('');

  const loadLocal = useCallback(async () => {
    if (!noteId) return;
    setLoadingLocal(true);
    setLocalError('');
    try {
      const res = await api.get(`/api/notes/${noteId}/history`);
      setSnapshots(res.data?.snapshots || []);
      setSelectedSnapshot('');
      setSnapshotMarkdown('');
    } catch (err) {
      setLocalError(err?.message || '读取本地历史失败');
    } finally {
      setLoadingLocal(false);
    }
  }, [noteId]);

  const loadGit = useCallback(async () => {
    if (!noteId) return;
    setLoadingGit(true);
    setGitError('');
    try {
      const res = await api.get(`/api/notes/${noteId}/git-history`);
      setGit(res.data);
      setSelectedCommit('');
      setCommitContent('');
    } catch (err) {
      setGitError(err?.message || '读取 Git 历史失败');
      setGit(null);
    } finally {
      setLoadingGit(false);
    }
  }, [noteId]);

  useEffect(() => {
    if (!open) return;
    setTab('local');
    loadLocal();
  }, [open, loadLocal]);

  useEffect(() => {
    if (!open || tab !== 'git') return;
    loadGit();
  }, [open, tab, loadGit]);

  const selectSnapshot = async (name) => {
    setSelectedSnapshot(name);
    setSnapshotMarkdown('');
    try {
      const res = await api.get(`/api/notes/${noteId}/history?snapshot=${encodeURIComponent(name)}`);
      setSnapshotMarkdown(res.data?.markdown || '');
    } catch (err) {
      setLocalError(err?.message || '读取快照失败');
    }
  };

  const createSnapshot = async () => {
    setBusy('create');
    try {
      await api.post(`/api/notes/${noteId}/history`, { action: 'create' });
      await loadLocal();
    } catch (err) {
      setLocalError(err?.message || '创建快照失败');
    } finally {
      setBusy('');
    }
  };

  const restoreSnapshot = async () => {
    if (!selectedSnapshot) return;
    setBusy('restore-local');
    try {
      await api.post(`/api/notes/${noteId}/history`, { action: 'restore', snapshot: selectedSnapshot });
      onRestored?.();
      await loadLocal();
    } catch (err) {
      setLocalError(err?.message || '还原快照失败');
    } finally {
      setBusy('');
    }
  };

  const selectCommit = async (hash) => {
    setSelectedCommit(hash);
    setCommitContent('');
    try {
      const res = await api.get(`/api/notes/${noteId}/git-history?commit=${encodeURIComponent(hash)}`);
      setCommitContent(res.data?.content || '');
    } catch (err) {
      setGitError(err?.message || '读取提交内容失败');
    }
  };

  const restoreCommit = async () => {
    if (!selectedCommit || !commitContent) return;
    setBusy('restore-git');
    try {
      await api.put(`/api/notes/${noteId}`, { content: commitContent });
      onRestored?.();
      setTab('local');
      await loadLocal();
    } catch (err) {
      setGitError(err?.message || '恢复历史版本失败');
    } finally {
      setBusy('');
    }
  };

  const stripFrontmatter = (md) => {
    const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(md || '');
    return m ? md.slice(m[0].length) : md || '';
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="版本历史"
      description={noteTitle ? `「${noteTitle}」的本地快照与真实 Git 提交` : '本地快照与 Git 历史'}
      headerIcon={<History size={18} />}
      bodyClassName="!p-0"
    >
      <div className="flex items-center gap-1 border-b border-border px-4 py-2">
        <button
          type="button"
          onClick={() => setTab('local')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-[12px] font-medium transition-colors',
            tab === 'local' ? 'bg-brand/12 text-brand' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          <FileClock size={13} /> 本地快照
          <span className="text-[11px] opacity-70">{snapshots.length}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('git')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-[12px] font-medium transition-colors',
            tab === 'git' ? 'bg-brand/12 text-brand' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          <GitCommitHorizontal size={13} /> Git 历史
        </button>
        <div className="ml-auto flex items-center gap-1.5">
          {tab === 'local' ? (
            <>
              <Button variant="outline" size="xs" onClick={loadLocal} disabled={loadingLocal}>
                <RefreshCw size={12} className={loadingLocal ? 'animate-spin-slow' : ''} /> 刷新
              </Button>
              <Button variant="primary" size="xs" onClick={createSnapshot} disabled={busy === 'create'}>
                <Camera size={12} /> {busy === 'create' ? '创建中…' : '新建快照'}
              </Button>
            </>
          ) : (
            <Button variant="outline" size="xs" onClick={loadGit} disabled={loadingGit}>
              <RefreshCw size={12} className={loadingGit ? 'animate-spin-slow' : ''} /> 刷新
            </Button>
          )}
        </div>
      </div>

      {tab === 'local' ? (
        <div className="grid grid-cols-1 md:grid-cols-[230px_minmax(0,1fr)]">
          <div className="orbit-scroll max-h-[56vh] border-b border-border md:border-b-0 md:border-r">
            {loadingLocal ? (
              <div className="flex items-center gap-2 px-4 py-6 text-xs text-muted-foreground">
                <Loader2 size={13} className="animate-spin-slow" /> 读取快照…
              </div>
            ) : localError ? (
              <div className="px-4 py-5 text-xs text-destructive">{localError}</div>
            ) : snapshots.length === 0 ? (
              <div className="px-4 py-6 text-center">
                <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                  还没有本地快照。
                  <br />
                  可在「系统设置 → 编辑器偏好」开启自动快照，或点击右上角手动创建。
                </p>
              </div>
            ) : (
              <div className="space-y-0.5 p-2">
                {snapshots.map((snap) => (
                  <button
                    key={snap.name}
                    type="button"
                    onClick={() => selectSnapshot(snap.name)}
                    className={cn(
                      'flex w-full flex-col gap-1 rounded-[10px] px-2.5 py-2 text-left transition-colors',
                      selectedSnapshot === snap.name ? 'bg-brand/12 text-foreground' : 'text-muted-foreground hover:bg-muted/60',
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-[11.5px] font-medium">
                      <Clock size={11} /> {formatDate(snap.createdAt, true)}
                    </span>
                    <span className="text-[11px] opacity-70">
                      {relativeTime(snap.createdAt)} · {(snap.size / 1024).toFixed(1)} KB
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="orbit-scroll max-h-[56vh] min-w-0 p-4">
            {selectedSnapshot ? (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <Badge tone="brand">{formatDate(snapshots.find((s) => s.name === selectedSnapshot)?.createdAt, true)}</Badge>
                  <Button
                    variant="primary"
                    size="xs"
                    onClick={restoreSnapshot}
                    disabled={busy === 'restore-local' || !snapshotMarkdown}
                  >
                    <RotateCcw size={12} /> {busy === 'restore-local' ? '还原中…' : '还原此快照（当前版本会自动留存）'}
                  </Button>
                </div>
                {snapshotMarkdown ? (
                  <DiffView oldText={stripFrontmatter(snapshotMarkdown)} newText={currentContent} />
                ) : (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 size={13} className="animate-spin-slow" /> 读取快照内容…
                  </div>
                )}
              </>
            ) : (
              <EmptyState
                compact
                icon={<FileClock size={18} />}
                title={snapshots.length ? '选择一个快照查看差异' : '暂无快照'}
                description="红色为快照中存在、当前已删除的内容；绿色为当前版本新增的内容。"
              />
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)]">
          <div className="orbit-scroll max-h-[56vh] border-b border-border md:border-b-0 md:border-r">
            {loadingGit ? (
              <div className="flex items-center gap-2 px-4 py-6 text-xs text-muted-foreground">
                <Loader2 size={13} className="animate-spin-slow" /> 读取 Git 历史…
              </div>
            ) : gitError ? (
              <div className="px-4 py-5 text-xs text-destructive">{gitError}</div>
            ) : !git?.isRepo ? (
              <div className="px-4 py-6 text-center">
                <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <GitBranch size={16} />
                </div>
                <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                  数据目录还不是 Git 仓库。
                  <br />
                  前往「系统设置 → Git 仓库」初始化并提交后，即可在这里回溯每次变更。
                </p>
              </div>
            ) : (git.commits || []).length === 0 ? (
              <div className="px-4 py-6 text-center text-[11.5px] leading-relaxed text-muted-foreground">
                该笔记还没有 Git 提交记录。
              </div>
            ) : (
              <div className="space-y-0.5 p-2">
                {git.commits.map((commit) => (
                  <button
                    key={commit.hash}
                    type="button"
                    onClick={() => selectCommit(commit.hash)}
                    className={cn(
                      'flex w-full flex-col gap-1 rounded-[10px] px-2.5 py-2 text-left transition-colors',
                      selectedCommit === commit.hash ? 'bg-brand/12 text-foreground' : 'text-muted-foreground hover:bg-muted/60',
                    )}
                  >
                    <span className="line-clamp-2 text-[11.5px] font-medium text-foreground/90">{commit.subject}</span>
                    <span className="flex items-center gap-1.5 text-[11px] opacity-70">
                      <GitCommitHorizontal size={10} /> {commit.hash.slice(0, 7)} · {commit.author} · {formatDate(commit.date, true)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="orbit-scroll max-h-[56vh] min-w-0 p-4">
            {selectedCommit ? (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">
                    <GitCommitHorizontal size={10} /> {selectedCommit.slice(0, 7)}
                  </Badge>
                  <Button variant="primary" size="xs" onClick={restoreCommit} disabled={busy === 'restore-git' || !commitContent}>
                    <RotateCcw size={12} /> {busy === 'restore-git' ? '恢复中…' : '恢复为此版本'}
                  </Button>
                </div>
                {commitContent ? (
                  <DiffView oldText={commitContent} newText={currentContent} />
                ) : (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 size={13} className="animate-spin-slow" /> 读取提交内容…
                  </div>
                )}
              </>
            ) : (
              <EmptyState
                compact
                icon={git?.isRepo ? <GitCommitHorizontal size={18} /> : <AlertCircle size={18} />}
                title={git?.isRepo ? '选择一个提交查看差异' : '尚未启用 Git 版本追踪'}
                description="Git 历史直接读取真实 git log；提交内容会去掉 Frontmatter 后与当前正文对比。"
              />
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
