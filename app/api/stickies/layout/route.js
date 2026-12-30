import { handle, json, readJson } from '@/lib/http.js';
import { updateStickiesLayout } from '@/lib/store/stickies.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = handle(async (request) => {
  const body = await readJson(request);
  return json(await updateStickiesLayout(body?.updates || []));
});
