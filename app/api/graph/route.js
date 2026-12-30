import { handle, json } from '@/lib/http.js';
import { buildGraph } from '@/lib/store/graph.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const params = new URL(request.url).searchParams;
  return json(
    buildGraph({
      includeTags: params.get('tags') !== '0',
      includeFolders: params.get('folders') !== '0',
    }),
  );
});
