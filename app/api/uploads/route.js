import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { handle, json } from '@/lib/http.js';
import { currentPaths } from '@/lib/store/core.js';
import { HttpError } from '@/lib/errors.js';
import { contentTypeFor } from '@/lib/net-safety.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const ct = request.headers.get('content-type') || '';
  if (!ct.includes('multipart/form-data')) throw new HttpError('请使用 multipart/form-data 上传文件', 400);
  const form = await request.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new HttpError('缺少上传文件', 400);
  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length > 60 * 1024 * 1024) throw new HttpError('文件超过 60MB 限制', 413);
  const paths = currentPaths();
  const dir = path.join(paths.assetsDir, 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  const rawName = path.basename(String(file.name || 'file'));
  const ext = path.extname(rawName).toLowerCase().replace(/[^.a-z0-9]/g, '');
  const stem = rawName
    .slice(0, rawName.length - path.extname(rawName).length)
    .replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, '-')
    .slice(0, 40) || 'file';
  const filename = `${crypto.randomBytes(4).toString('hex')}-${stem}${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return json(
    {
      filename,
      url: `/api/uploads/${encodeURIComponent(filename)}`,
      mimeType: contentTypeFor(filename),
      size: buffer.length,
      relPath: `uploads/${filename}`,
      relativePath: `uploads/${filename}`,
    },
    { status: 201 },
  );
});
