import { handle, json, readJson } from '@/lib/http.js';
import { gitSync } from '@/lib/git-vault.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json(await gitSync({ message: body?.message, push: body?.push === true }));
});
