import { handle, json } from '@/lib/http.js';
import { exportZip, restoreZip } from '@/lib/store/backup.js';
import { HttpError } from '@/lib/errors.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  const { buffer, files, filename } = await exportZip();
  return new Response(buffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': String(buffer.length),
      'Cache-Control': 'no-store',
    },
  });
});

export const POST = handle(async (request) => {
  const ct = request.headers.get('content-type') || '';
  let buffer = null;
  if (ct.includes('multipart/form-data')) {
    const form = await request.formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') throw new HttpError('缺少 ZIP 文件', 400);
    buffer = Buffer.from(await file.arrayBuffer());
  } else {
    buffer = Buffer.from(await request.arrayBuffer());
  }
  if (!buffer || !buffer.length) throw new HttpError('缺少 ZIP 文件内容', 400);
  const configMode = new URL(request.url).searchParams.get('config') === 'restore' ? 'restore' : 'keep';
  return json(await restoreZip(buffer, { configMode }));
});
