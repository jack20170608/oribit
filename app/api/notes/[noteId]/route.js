import { handle, json, readJson } from '@/lib/http.js';
import { getNote, updateNote, deleteNote } from '@/lib/store/notes.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request, context) => {
  const { noteId } = await context.params;
  const result = await getNote(noteId);
  return json(result);
});

export const PUT = handle(async (request, context) => {
  const { noteId } = await context.params;
  const body = await readJson(request);
  const allowed = [
    'title',
    'content',
    'tags',
    'keywords',
    'series',
    'seriesOrder',
    'pinned',
    'isPublic',
    'public',
    'folderId',
    'linkedBookmarkIds',
    'linkedTaskIds',
    'excerpt',
  ];
  const patch = {};
  for (const key of allowed) if (body[key] !== undefined) patch[key] = body[key];
  if (patch.public !== undefined && patch.isPublic === undefined) patch.isPublic = patch.public;
  const result = await updateNote(noteId, patch);
  return json(result);
});

export const DELETE = handle(async (request, context) => {
  const { noteId } = await context.params;
  const permanent = new URL(request.url).searchParams.get('permanent') === '1';
  return json(await deleteNote(noteId, { permanent }));
});
