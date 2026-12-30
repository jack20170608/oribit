import { handle, json, readJson } from '@/lib/http.js';
import { listAssets, saveAsset, updateAsset, deleteAsset } from '@/lib/store/assets.js';
import { HttpError } from '@/lib/errors.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const p = new URL(request.url).searchParams;
  return json(await listAssets({ q: p.get('q') || '', source: p.get('source') || '' }));
});

export const POST = handle(async (request) => {
  const ct = request.headers.get('content-type') || '';
  let filename = '';
  let buffer = null;
  let title;
  let tags;
  let notes;
  if (ct.includes('multipart/form-data')) {
    const form = await request.formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') throw new HttpError('缺少上传文件', 400);
    filename = String(file.name || 'file');
    buffer = Buffer.from(await file.arrayBuffer());
    title = form.get('title') || undefined;
    const tagStr = form.get('tags');
    tags = typeof tagStr === 'string' && tagStr ? tagStr.split(',') : undefined;
    notes = form.get('notes') ?? undefined;
  } else {
    const body = await readJson(request);
    filename = String(body.filename || 'file');
    if (typeof body.dataBase64 === 'string') buffer = Buffer.from(body.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
    title = body.title;
    tags = body.tags;
    notes = body.notes;
  }
  const asset = await saveAsset({ filename, buffer, title, tags, notes });
  return json({ asset }, { status: 201 });
});

export const PUT = handle(async (request) => {
  const body = await readJson(request);
  return json({ asset: await updateAsset(body) });
});

export const DELETE = handle(async (request) => {
  const ct = request.headers.get('content-type') || '';
  const body = ct.includes('application/json') ? await readJson(request) : {};
  const p = new URL(request.url).searchParams;
  return json(
    await deleteAsset({
      relPath: body.relPath || p.get('relPath') || '',
      noteId: body.noteId || p.get('noteId') || undefined,
      filename: body.filename || p.get('filename') || undefined,
    }),
  );
});
