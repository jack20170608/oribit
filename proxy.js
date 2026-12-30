import { NextResponse } from 'next/server';

/**
 * Orbit request guard (Next.js 16 `proxy` convention).
 *
 * 1. CSRF: write requests that are cross-site or whose Origin host differs from
 *    the Host header are rejected — including multipart form posts without a
 *    preflight.
 * 2. LAN auth: in ORBIT_LAN_MODE=1, non-loopback requests need the token from
 *    `x-orbit-token` or the `orbit_token` cookie when ORBIT_LAN_TOKEN is set.
 *    `?token=` is accepted once and exchanged for a cookie.
 */

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isLoopbackHost(host) {
  const h = String(host || '').toLowerCase();
  if (!h) return false;
  const hostname = h.startsWith('[') ? h.slice(1, h.indexOf(']')) : h.split(':')[0];
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '0.0.0.0';
}

function safeEqual(a, b) {
  const x = String(a || '');
  const y = String(b || '');
  if (!x || !y || x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

function deny(message, status = 403, code = 'FORBIDDEN') {
  return new NextResponse(JSON.stringify({ error: message, code }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export function proxy(request) {
  const { pathname, searchParams } = request.nextUrl;
  const method = request.method.toUpperCase();
  const host = request.headers.get('host') || '';

  // --- CSRF guard for every API write -------------------------------------
  if (pathname.startsWith('/api/') && WRITE_METHODS.has(method)) {
    const site = request.headers.get('sec-fetch-site');
    if (site === 'cross-site') return deny('跨站写请求已被拦截', 403, 'CSRF_BLOCKED');
    const origin = request.headers.get('origin');
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) return deny('请求来源与主机不一致', 403, 'CSRF_BLOCKED');
      } catch {
        return deny('无效的 Origin 请求头', 403, 'CSRF_BLOCKED');
      }
    }
  }

  // --- LAN token authentication -------------------------------------------
  const lanMode = process.env.ORBIT_LAN_MODE === '1';
  const token = process.env.ORBIT_LAN_TOKEN || '';
  if (lanMode && token && !isLoopbackHost(host)) {
    const provided =
      request.headers.get('x-orbit-token') ||
      (() => {
        const cookie = request.headers.get('cookie') || '';
        const match = /(?:^|;\s*)orbit_token=([^;]+)/.exec(cookie);
        return match ? decodeURIComponent(match[1]) : '';
      })() ||
      searchParams.get('token') ||
      '';
    if (!safeEqual(provided, token)) {
      if (pathname.startsWith('/api/')) return deny('需要有效的 ORBIT_LAN_TOKEN', 401, 'UNAUTHORIZED');
      const url = request.nextUrl.clone();
      url.pathname = '/';
      url.search = '';
      return new NextResponse('需要有效的 ORBIT_LAN_TOKEN 才能访问 Orbit。请通过 ?token=<token> 打开一次以写入登录 Cookie。', {
        status: 401,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
    if (searchParams.get('token')) {
      const next = request.nextUrl.clone();
      next.searchParams.delete('token');
      const res = NextResponse.redirect(next);
      res.cookies.set('orbit_token', token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 30,
      });
      return res;
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|favicon.svg|robots.txt).*)'],
};
