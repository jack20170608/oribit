import { handle, json, readJson } from '@/lib/http.js';
import { listBookmarks, createBookmark } from '@/lib/store/bookmarks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const p = new URL(request.url).searchParams;
  return json(
    listBookmarks({
      q: p.get('q') || '',
      groupId: p.get('groupId') || '',
      tag: p.get('tag') || '',
      page: p.get('page') ? Number(p.get('page')) : undefined,
      pageSize: p.get('pageSize') ? Number(p.get('pageSize')) : undefined,
      sort: p.get('sort') || 'pinned',
    }),
  );
});

export const POST = handle(async (request) => {
  const body = await readJson(request);
  const bookmark = await createBookmark(body);
  return json({ bookmark }, { status: 201 });
});
