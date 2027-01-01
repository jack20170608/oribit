import { handle, etagJson } from '@/lib/http.js';
import { buildInsights, buildWorkbench } from '@/lib/store/backup.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const params = new URL(request.url).searchParams;
  if (params.get('insights') === '1') return etagJson(request, buildInsights());
  return etagJson(request, buildWorkbench({ full: params.get('full') === '1', compact: params.get('compact') === '1' }));
});
