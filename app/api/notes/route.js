import { handle, json, readJson } from '@/lib/http.js';
import { listNotes, createNote } from '@/lib/store/notes.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const p = new URL(request.url).searchParams;
  const result = await listNotes({
    q: p.get('q') || '',
    folderId: p.get('folderId') || '',
    tag: p.get('tag') || '',
    series: p.get('series') || '',
    includeMoc: p.get('includeMoc') === '1',
    includeTrash: p.get('includeTrash') === '1',
    limit: p.get('limit') ? Number(p.get('limit')) : undefined,
    offset: p.get('offset') ? Number(p.get('offset')) : 0,
  });
  return json(result);
});

export const POST = handle(async (request) => {
  const body = await readJson(request);
  const note = await createNote({
    title: body.title,
    folderId: body.folderId,
    content: body.content ?? '',
    tags: body.tags,
    keywords: body.keywords,
    series: body.series,
    seriesOrder: body.seriesOrder,
    pinned: body.pinned,
    isPublic: body.isPublic ?? body.public,
    linkedBookmarkIds: body.linkedBookmarkIds,
    linkedTaskIds: body.linkedTaskIds,
    excerpt: body.excerpt,
  });
  return json({ note }, { status: 201 });
});
