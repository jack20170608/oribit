import { handle, json, readJson } from '@/lib/http.js';
import { listStickies, createSticky } from '@/lib/store/stickies.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const p = new URL(request.url).searchParams;
  return json(
    listStickies({
      q: p.get('q') || '',
      tag: p.get('tag') || '',
      color: p.get('color') || '',
      publicOnly: p.get('publicOnly') === '1',
    }),
  );
});

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json({ sticky: await createSticky(body) }, { status: 201 });
});
