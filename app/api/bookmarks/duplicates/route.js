import { handle, json, readJson } from '@/lib/http.js';
import { findBookmarkByUrl, findDuplicateBookmarks, mergeDuplicateBookmarks } from '@/lib/store/bookmarks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const checkUrl = new URL(request.url).searchParams.get('checkUrl');
  if (checkUrl) return json(findBookmarkByUrl(checkUrl));
  return json(findDuplicateBookmarks());
});

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json(await mergeDuplicateBookmarks(body));
});
