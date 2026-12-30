import { handle, json, readJson } from '@/lib/http.js';
import { executeOrbitQueryFromStore } from '@/lib/orbit-query.js';
import { HttpError } from '@/lib/errors.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  if (typeof body.raw !== 'string') throw new HttpError('缺少 raw 查询文本', 400);
  return json(executeOrbitQueryFromStore(body.raw));
});
