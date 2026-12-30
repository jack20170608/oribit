import { handle, json, readJson } from '@/lib/http.js';
import { clipBookmarkToNote } from '@/lib/store/bookmarks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json(await clipBookmarkToNote({ bookmarkId: body.bookmarkId, url: body.url, folderId: body.folderId || null, title: body.title }), { status: 201 });
});
