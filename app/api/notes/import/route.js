import { handle, json, readJson } from '@/lib/http.js';
import { importMarkdown } from '@/lib/store/notes.js';
import { HttpError } from '@/lib/errors.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  const files = Array.isArray(body?.files)
    ? body.files
    : typeof body?.content === 'string'
      ? [{ name: body.name || '导入笔记.md', content: body.content }]
      : [];
  if (!files.length) throw new HttpError('没有可导入的 Markdown 文件', 400);
  return json(await importMarkdown(files, body?.folderId || null));
});
