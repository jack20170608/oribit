import { handle, json, readJson } from '@/lib/http.js';
import { parseEmailString } from '@/lib/contact-utils.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  const emails = parseEmailString(body?.text || '');
  return json({ emails, names: emails.map((e) => e.name || e.email).join('; ') });
});
