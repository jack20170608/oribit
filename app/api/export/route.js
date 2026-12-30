import { handle, json } from '@/lib/http.js';
import { exportJson } from '@/lib/store/backup.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  const payload = await exportJson();
  return json(payload, {
    headers: {
      'Content-Disposition': `attachment; filename="orbit-export-${new Date().toISOString().slice(0, 10)}.json"`,
      'Cache-Control': 'no-store',
    },
  });
});
