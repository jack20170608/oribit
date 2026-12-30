import { handle, json, readJson } from '@/lib/http.js';
import { listNoteAssets, saveNoteAsset, deleteNoteAsset } from '@/lib/store/notes.js';
import { HttpError } from '@/lib/errors.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request, context) => {
  const { noteId } = await context.params;
  return json(await listNoteAssets(noteId));
});

export const POST = handle(async (request, context) => {
  const { noteId } = await context.params;
  const ct = request.headers.get('content-type') || '';
  let filename = '';
  let buffer = null;
  if (ct.includes('multipart/form-data')) {
    const form = await request.formData();
    const file = form.get('file') || form.get('image');
    if (!file || typeof file === 'string') throw new HttpError('缺少上传文件', 400);
    filename = String(file.name || form.get('filename') || 'asset');
    buffer = Buffer.from(await file.arrayBuffer());
  } else {
    const body = await readJson(request);
    filename = String(body.filename || 'asset');
    if (typeof body.dataBase64 === 'string') buffer = Buffer.from(body.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
    else if (typeof body.content === 'string') buffer = Buffer.from(body.content, 'utf8');
  }
  if (!buffer) throw new HttpError('缺少文件内容', 400);
  return json({ asset: await saveNoteAsset(noteId, filename, buffer) }, { status: 201 });
});

export const DELETE = handle(async (request, context) => {
  const { noteId } = await context.params;
  const ct = request.headers.get('content-type') || '';
  const body = ct.includes('application/json') ? await readJson(request) : {};
  const filename = body.filename || new URL(request.url).searchParams.get('filename') || '';
  return json(await deleteNoteAsset(noteId, filename));
});
