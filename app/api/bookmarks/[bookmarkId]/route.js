import { handle, json, readJson } from '@/lib/http.js';
import { getBookmark, updateBookmark, deleteBookmark } from '@/lib/store/bookmarks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request, context) => {
  const { bookmarkId } = await context.params;
  return json({ bookmark: getBookmark(bookmarkId) });
});

export const PUT = handle(async (request, context) => {
  const { bookmarkId } = await context.params;
  const body = await readJson(request);
  const patch = {};
  for (const k of ['url', 'title', 'description', 'tags', 'pinned', 'groupId', 'favicon', 'linkedNoteIds', 'linkedTaskIds']) {
    if (body[k] !== undefined) patch[k] = body[k];
  }
  return json({ bookmark: await updateBookmark(bookmarkId, patch) });
});

export const DELETE = handle(async (request, context) => {
  const { bookmarkId } = await context.params;
  return json(await deleteBookmark(bookmarkId));
});
