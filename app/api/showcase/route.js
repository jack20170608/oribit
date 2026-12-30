import { handle, etagJson } from '@/lib/http.js';
import { buildShowcase } from '@/lib/store/backup.js';
import { isLoopbackHostHeader } from '@/lib/net-safety.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const params = new URL(request.url).searchParams;
  const wantsPrivate = params.get('includePrivate') === '1';
  // Private (draft) content is only ever released to loopback requests.
  const includePrivate = wantsPrivate && isLoopbackHostHeader(request.headers.get('host'));
  return etagJson(request, buildShowcase({ includePrivate }), {
    headers: { Vary: 'Host' },
  });
});
