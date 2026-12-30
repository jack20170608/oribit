import { handle, json, readJson } from '@/lib/http.js';
import { listContacts, createContact } from '@/lib/store/contacts.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const p = new URL(request.url).searchParams;
  return json(listContacts({ q: p.get('q') || '', organization: p.get('organization') || '', team: p.get('team') || '', pinned: p.get('pinned') === '1' }));
});

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json({ contact: await createContact(body) }, { status: 201 });
});
