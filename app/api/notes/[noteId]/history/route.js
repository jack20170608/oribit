import { handle, json, readJson } from '@/lib/http.js';
import { listNoteHistory, readNoteHistory, createNoteSnapshot, restoreNoteHistory } from '@/lib/store/notes.js';
import { HttpError } from '@/lib/errors.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request, context) => {
  const { noteId } = await context.params;
  const snapshot = new URL(request.url).searchParams.get('snapshot');
  if (snapshot) return json(await readNoteHistory(noteId, snapshot));
  return json(await listNoteHistory(noteId));
});

export const POST = handle(async (request, context) => {
  const { noteId } = await context.params;
  const body = await readJson(request);
  const action = body?.action || 'create';
  if (action === 'restore') {
    if (!body.snapshot) throw new HttpError('缺少要还原的快照名', 400);
    return json(await restoreNoteHistory(noteId, body.snapshot));
  }
  if (action === 'create') return json(await createNoteSnapshot(noteId));
  throw new HttpError(`未知的历史操作：${action}`, 400);
});
