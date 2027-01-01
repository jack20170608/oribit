import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createTmpOrbit } from './helpers.mjs';

const tmp = createTmpOrbit('orbit-git');
const store = await import('../lib/store.js');
const git = await import('../lib/git-vault.js');

after(() => tmp.cleanup());

let hasGit = true;
try {
  const { execFileSync } = await import('node:child_process');
  execFileSync('git', ['--version'], { stdio: 'ignore' });
} catch {
  hasGit = false;
}

test('data root is not a git repo before initialization', { skip: !hasGit }, async () => {
  store.currentPaths();
  const status = await git.getGitStatus();
  assert.equal(status.isRepo, false);
  assert.equal(typeof status.root, 'string');
});

test('a parent checkout is never treated as the vault repository', { skip: !hasGit }, async () => {
  const { execFileSync } = await import('node:child_process');
  execFileSync('git', ['init', '-q'], { cwd: tmp.dir });
  assert.equal((await git.getGitStatus()).isRepo, false);
  await assert.rejects(git.gitSync(), /尚未初始化/);
});

test('initGitRepo + gitSync commit real data and expose note history', { skip: !hasGit }, async () => {
  const repo = await git.initGitRepo();
  assert.equal(repo.isRepo, true);
  const again = await git.initGitRepo();
  assert.equal(again.created, false, 'init is idempotent');

  const note = await store.createNote({ title: 'Git Note', content: 'version one' });
  const first = await git.gitSync({ message: 'orbit test: add first note' });
  assert.equal(first.committed, true);
  assert.match(first.sha, /^[0-9a-f]{40}$/);
  assert.ok(first.files >= 1);

  const clean = await git.getGitStatus();
  assert.equal(clean.isRepo, true);
  assert.equal(clean.dirtyCount, 0);
  assert.ok(clean.branch.length > 0);
  assert.equal(clean.lastCommit.subject, 'orbit test: add first note');
  assert.ok(fs.existsSync(`${tmp.dataRoot}/.git`));

  await store.updateNote(note.id, { content: 'version two' });
  const second = await git.gitSync({ message: 'orbit test: edit note' });
  assert.equal(second.committed, true);
  assert.notEqual(second.sha, first.sha);

  const history = await git.getNoteGitHistory(note.id);
  assert.equal(history.isRepo, true);
  assert.ok(history.commits.length >= 2);
  assert.equal(history.commits[0].subject, 'orbit test: edit note');
  const old = await git.getNoteGitHistory(note.id, { commit: first.sha });
  assert.ok(old.content.includes('version one'), 'show reads the historical body without frontmatter');
  assert.ok(!old.content.includes('version two'));
  await assert.rejects(() => git.getNoteGitHistory(note.id, { commit: 'not-a-hash' }), /无效的提交哈希/);
  await assert.rejects(() => git.getNoteGitHistory(note.id, { commit: 'deadbeef' }), /不存在/);

  // nothing to commit → no-op
  const noop = await git.gitSync({ message: 'no changes' });
  assert.equal(noop.committed, false);
});

test('a fresh data root without git reports isRepo=false', { skip: !hasGit }, async () => {
  const config = await import('../lib/config.js');
  const freshDir = `${tmp.dir}/fresh-data`;
  fs.mkdirSync(freshDir, { recursive: true });
  config.saveConfig({ storage: { dataRoot: freshDir } });
  store.resetStoreCache();
  const status = await git.getGitStatus();
  assert.equal(status.isRepo, false);
});
