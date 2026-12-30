import { addSubscriber } from '@/lib/notes-watcher.js';
import { getStoreVersion } from '@/lib/store/core.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const encoder = new TextEncoder();
  let unsubscribe = null;
  let closed = false;
  let abortListener = null;
  const stream = new ReadableStream({
    start(controller) {
      const send = (chunk) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      send(`event: ready\ndata: ${JSON.stringify({ ok: true, storeVersion: getStoreVersion(), at: new Date().toISOString() })}\n\n`);
      unsubscribe = addSubscriber({ write: send });
      abortListener = () => {
        if (closed) return;
        closed = true;
        try {
          unsubscribe?.();
        } catch {
          /* ignore */
        }
        try {
          controller.close();
        } catch {
          /* ignore */
        }
      };
      request.signal?.addEventListener?.('abort', abortListener);
    },
    cancel() {
      if (closed) return;
      closed = true;
      try {
        unsubscribe?.();
      } catch {
        /* ignore */
      }
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
