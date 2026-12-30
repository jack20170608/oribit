import { handle, json, readJson } from '@/lib/http.js';
import { importJson } from '@/lib/store/backup.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json(await importJson(body, { mode: 'replace' }));
});
