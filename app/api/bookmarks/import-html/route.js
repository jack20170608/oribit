import { handle, json, readJson } from '@/lib/http.js';
import { importBookmarksHtml } from '@/lib/store/bookmarks.js';
import { HttpError } from '@/lib/errors.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  if (!body?.html) throw new HttpError('缺少书签 HTML 内容', 400);
  return json(await importBookmarksHtml(body.html, { groupId: body.groupId || null }));
});
