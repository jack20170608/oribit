import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { currentPaths, readDataSync, flushPendingDiskWrites } from './store/core.js';
import { parseNoteMarkdown, noteBundlePath } from './store/notes.js';
import { HttpError } from './errors.js';

const execFileAsync = promisify(execFile);

async function git(args, cwd, { allowFail = false } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (err) {
    if (allowFail) return { ok: false, stdout: String(err.stdout || '').trim(), stderr: String(err.stderr || err.message || '').trim() };
    throw new HttpError(`Git 命令失败：${String(err.stderr || err.message || err).slice(0, 300)}`, 500, 'GIT_FAILED');
  }
}

function repoRoot() {
  return currentPaths().dataRoot;
}

export async function getGitStatus() {
  const cwd = repoRoot();
  // A data directory nested in the application checkout is not a vault repository.
  const inside = await git(['rev-parse', '--show-toplevel'], cwd, { allowFail: true });
  if (!inside.ok || fs.realpathSync(inside.stdout) !== fs.realpathSync(cwd)) {
    return {
      isRepo: false,
      root: cwd,
      branch: '',
      dirtyCount: 0,
      ahead: 0,
      behind: 0,
      hasRemote: false,
      lastCommit: null,
      gitAvailable: inside.ok || !/not found|ENOENT/i.test(inside.stderr || ''),
    };
  }
  const [branchRes, statusRes, remoteRes, logRes] = await Promise.all([
    git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd, { allowFail: true }),
    git(['status', '--porcelain'], cwd, { allowFail: true }),
    git(['remote'], cwd, { allowFail: true }),
    git(['log', '-1', '--format=%H%x09%aI%x09%an%x09%s'], cwd, { allowFail: true }),
  ]);
  let ahead = 0;
  let behind = 0;
  const countRes = await git(['rev-list', '--left-right', '--count', '@{upstream}...HEAD'], cwd, { allowFail: true });
  if (countRes.ok && countRes.stdout) {
    const [b, a] = countRes.stdout.split(/\s+/).map(Number);
    behind = Number.isFinite(b) ? b : 0;
    ahead = Number.isFinite(a) ? a : 0;
  }
  let lastCommit = null;
  if (logRes.ok && logRes.stdout) {
    const [hash, date, author, subject] = logRes.stdout.split('\t');
    lastCommit = { hash, date, author, subject };
  }
  const remoteNames = remoteRes.ok && remoteRes.stdout ? remoteRes.stdout.split(/\s+/).filter(Boolean) : [];
  return {
    isRepo: true,
    root: cwd,
    branch: branchRes.ok ? branchRes.stdout : '',
    dirtyCount: statusRes.ok && statusRes.stdout ? statusRes.stdout.split('\n').filter(Boolean).length : 0,
    dirtyFiles: statusRes.ok && statusRes.stdout ? statusRes.stdout.split('\n').slice(0, 20) : [],
    ahead,
    behind,
    hasRemote: remoteNames.length > 0,
    remotes: remoteNames,
    lastCommit,
  };
}

export async function initGitRepo() {
  const cwd = repoRoot();
  fs.mkdirSync(cwd, { recursive: true });
  const status = await getGitStatus();
  if (status.isRepo) return { created: false, ...status };
  await git(['init'], cwd);
  const ignoreFile = path.join(cwd, '.gitignore');
  if (!fs.existsSync(ignoreFile)) {
    fs.writeFileSync(ignoreFile, '*.bak\n*.corrupt.*\n*.tmp-*\n.history/\n', 'utf8');
  }
  return { created: true, ...(await getGitStatus()) };
}

export async function gitSync({ message, push = false } = {}) {
  await flushPendingDiskWrites();
  const cwd = repoRoot();
  const status = await getGitStatus();
  if (!status.isRepo) throw new HttpError('数据目录尚未初始化 Git 仓库', 400, 'NOT_A_REPO');
  await git(['add', '-A'], cwd);
  const staged = await git(['diff', '--cached', '--name-only'], cwd, { allowFail: true });
  let committed = false;
  let sha = '';
  let pushResult = { pushed: false };
  if (staged.ok && staged.stdout) {
    const subject = String(message || '').trim() || `Orbit sync ${new Date().toISOString()}`;
    let commit = await git(['commit', '-m', subject], cwd, { allowFail: true });
    if (!commit.ok && /(Please tell me who you are|Author identity unknown|unable to auto-detect email|empty ident name)/i.test(commit.stderr || '')) {
      commit = await git(
        ['-c', 'user.name=Orbit', '-c', 'user.email=orbit@local', 'commit', '-m', subject],
        cwd,
        { allowFail: true },
      );
    }
    if (!commit.ok) throw new HttpError(`Git 提交失败：${(commit.stderr || '').slice(0, 300)}`, 500, 'GIT_COMMIT_FAILED');
    committed = true;
    const head = await git(['rev-parse', 'HEAD'], cwd, { allowFail: true });
    sha = head.ok ? head.stdout : '';
  }
  if (push && status.hasRemote) {
    const pushed = await git(['push'], cwd, { allowFail: true });
    pushResult = { pushed: pushed.ok, error: pushed.ok ? '' : (pushed.stderr || '').slice(0, 300) };
  }
  return { committed, sha, pushed: pushResult.pushed, pushError: pushResult.error || '', branch: status.branch, files: staged.ok ? staged.stdout.split('\n').filter(Boolean).length : 0 };
}

export async function getNoteGitHistory(noteId, { commit } = {}) {
  const cwd = repoRoot();
  const status = await getGitStatus();
  if (!status.isRepo) return { isRepo: false, commits: [], content: null };
  const data = readDataSync();
  const note = data.notes.notes.find((n) => n.id === noteId);
  if (!note) throw new HttpError('笔记不存在', 404, 'NOT_FOUND');
  const abs = path.join(noteBundlePath(currentPaths(), note), 'index.md');
  const rel = path.relative(cwd, abs).split(path.sep).join('/');
  if (rel.startsWith('..')) throw new HttpError('笔记路径不在 Git 仓库内', 400);
  if (commit) {
    if (!/^[0-9a-fA-F]{4,40}$/.test(String(commit))) throw new HttpError('无效的提交哈希', 400);
    const res = await git(['show', `${commit}:${rel}`], cwd, { allowFail: true });
    if (!res.ok) throw new HttpError('该提交中不存在此笔记', 404, 'NOT_FOUND');
    const { body, frontmatter } = parseNoteMarkdown(res.stdout);
    return { isRepo: true, commit, content: body, frontmatter, commits: [] };
  }
  const log = await git(
    ['log', '--follow', '--format=%H%x09%aI%x09%an%x09%s', '--', rel],
    cwd,
    { allowFail: true },
  );
  const commits = (log.ok ? log.stdout : '')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash, date, author, subject] = line.split('\t');
      return { hash, date, author, subject };
    });
  return { isRepo: true, commits, content: null, path: rel };
}
