import { handle, json, readJson } from '@/lib/http.js';
import { loadConfig, saveConfig, resolvePaths, ensureLayout, migrateDataRoot, probePath } from '@/lib/config.js';
import { resetStoreCache, directorySizeBytes, getStoreVersion, readDataSync } from '@/lib/store/core.js';
import { HttpError } from '@/lib/errors.js';
import { getGitStatus } from '@/lib/git-vault.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function diagnostics(config, paths) {
  let data = null;
  try {
    data = readDataSync();
  } catch {
    data = null;
  }
  return {
    resolvedPaths: {
      dataRoot: paths.dataRoot,
      notesDir: paths.notesDir,
      bookmarksDir: paths.bookmarksDir,
      configFile: paths.configFile,
    },
    dataRoot: {
      exists: true,
      writable: probePath(paths.dataRoot).ok,
      bytes: directorySizeBytes(paths.dataRoot),
    },
    counts: data
      ? {
          notes: data.notes.notes.filter((n) => !n.trashedAt).length,
          bookmarks: data.bookmarks.bookmarks.length,
          tasks: data.tasks.tasks.length,
          stickies: data.stickies.stickies.length,
          contacts: data.contacts.contacts.length,
          assets: data.assets.assets.length,
        }
      : null,
    storeVersion: getStoreVersion(),
    node: process.version,
    platform: process.platform,
  };
}

export const GET = handle(async () => {
  const config = loadConfig();
  const paths = ensureLayout(resolvePaths(config));
  return json({ config, ...diagnostics(config, paths) });
});

export const PUT = handle(async (request) => {
  const body = await readJson(request);
  const patch = body?.config && typeof body.config === 'object' ? body.config : body || {};
  const before = loadConfig();
  const beforePaths = resolvePaths(before);
  const nextDataRootRaw = patch.storage?.dataRoot;
  let migrated = null;
  if (body?.migrateData === true && nextDataRootRaw && nextDataRootRaw !== before.storage.dataRoot) {
    const probe = probePath(nextDataRootRaw);
    if (!probe.ok) throw new HttpError(`目标目录不可写：${probe.error}`, 400, 'PATH_NOT_WRITABLE');
    const target = resolvePaths({ ...before, storage: { ...before.storage, dataRoot: nextDataRootRaw } }).dataRoot;
    if (target !== beforePaths.dataRoot) {
      migrated = migrateDataRoot(beforePaths.dataRoot, target);
    }
  }
  const config = saveConfig(patch);
  const paths = ensureLayout(resolvePaths(config));
  if (migrated) resetStoreCache();
  return json({ config, migrated, ...diagnostics(config, paths) });
});
