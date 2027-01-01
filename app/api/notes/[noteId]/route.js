import { handle, json, readJson } from '@/lib/http.js';
import { getNote, updateNote, deleteNote } from '@/lib/store/notes.js';
import { getStoreVersion } from '@/lib/store/core.js';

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
    'revision',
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
  if (result.conflict) {
    return json({ ...result, code: 'NOTE_CONFLICT', error: '原文件已变化，已将本次编辑另存为私密草稿' }, { status: 409 });
  }
  return json({ ...result, storeVersion: getStoreVersion() });
});

export const DELETE = handle(async (request, context) => {
  const { noteId } = await context.params;
  const permanent = new URL(request.url).searchParams.get('permanent') === '1';
  return json(await deleteNote(noteId, { permanent }));
});
