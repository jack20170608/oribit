import { handle, etagJson } from '@/lib/http.js';
import { buildWorkbench } from '@/lib/store/backup.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const full = new URL(request.url).searchParams.get('full') === '1';
  return etagJson(request, buildWorkbench({ full }));
});
