import { handle, json, readJson } from '@/lib/http.js';
import { probePath } from '@/lib/config.js';
import { HttpError } from '@/lib/errors.js';
import { rebuildNotesIndexFromDisk, cleanupAllHistory } from '@/lib/store/notes.js';
import { cleanupOrphans, migrateLegacyUploads } from '@/lib/store/assets.js';
import { initGitRepo, getGitStatus } from '@/lib/git-vault.js';
import { getStoreVersion } from '@/lib/store/core.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  const action = body?.action;
  if (action === 'probe') {
    const result = probePath(body?.path);
    return json({ action, ...result });
  }
  if (action === 'sync-notes') {
    const stats = await rebuildNotesIndexFromDisk({ allowEmpty: body?.allowEmpty === true });
    return json({ action, stats, storeVersion: getStoreVersion() });
  }
  if (action === 'cleanup-assets') {
    const result = await cleanupOrphans({ remove: body?.remove === true, includeLibrary: body?.includeLibrary !== false });
    return json({ action, ...result });
  }
  if (action === 'cleanup-history') {
    const result = await cleanupAllHistory();
    return json({ action, ...result });
  }
  if (action === 'migrate-uploads') {
    const result = await migrateLegacyUploads();
    return json({ action, ...result });
  }
  if (action === 'init-git') {
    const result = await initGitRepo();
    return json({ action, ...result });
  }
  if (action === 'git-status') {
    return json({ action, status: await getGitStatus() });
  }
  throw new HttpError(`未知的维护动作：${action}`, 400);
});
