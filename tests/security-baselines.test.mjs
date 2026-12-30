import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isBlockedRemoteHost,
  isLoopbackHostname,
  validateRemoteUrl,
  safeAssetRelPath,
  resolveInside,
  inlineAssetSecurityHeaders,
  isLoopbackHostHeader,
  safeFetchExternal,
  readResponseBufferCapped,
  contentTypeFor,
} from '../lib/net-safety.js';
import { createZip, extractZip } from '../lib/zip.js';

test('SSRF: loopback, link-local, cloud metadata and multicast hosts are blocked', () => {
  for (const host of [
    'localhost',
    '127.0.0.1',
    '127.0.1.5',
    '0.0.0.0',
    '::1',
    '169.254.169.254',
    'metadata.google.internal',
    '100.100.100.200',
    'fe80::1',
    '224.0.0.1',
    '::ffff:127.0.0.1',
  ]) {
    assert.equal(isBlockedRemoteHost(host), true, `${host} should be blocked`);
  }
  for (const host of ['example.com', 'docs.python.org', '10.0.0.8', 'intranet.corp.local']) {
    assert.equal(isBlockedRemoteHost(host), false, `${host} should be allowed`);
  }
  assert.equal(isLoopbackHostname('localhost'), true);
  assert.equal(isLoopbackHostname('example.com'), false);
});

test('URL validation rejects dangerous schemes, credentials and blocked hosts', () => {
  assert.equal(validateRemoteUrl('file:///etc/passwd').ok, false);
  assert.equal(validateRemoteUrl('javascript:alert(1)').ok, false);
  assert.equal(validateRemoteUrl('http://user:pass@example.com').ok, false);
  assert.equal(validateRemoteUrl('http://169.254.169.254/latest/meta-data/').ok, false);
  assert.equal(validateRemoteUrl('https://example.com/path').ok, true);
  assert.equal(validateRemoteUrl('ftp://example.com').ok, false);
});

test('safeFetchExternal refuses loopback before any network call', async () => {
  await assert.rejects(() => safeFetchExternal('http://127.0.0.1:5800/api/workbench'), /安全策略|拦截/);
  await assert.rejects(() => safeFetchExternal('http://localhost:5800/'), /安全策略|拦截/);
});

test('streaming response caps protect memory', async () => {
  const big = new Response('x'.repeat(4096));
  await assert.rejects(() => readResponseBufferCapped(big, 1024), /大小限制/);
  const small = new Response('hello');
  const buf = await readResponseBufferCapped(small, 1024);
  assert.equal(buf.toString('utf8'), 'hello');
});

test('asset path validation blocks traversal, %, colons and control characters', () => {
  assert.equal(safeAssetRelPath('2026/01/a.png').ok, true);
  assert.equal(safeAssetRelPath('../secrets.txt').ok, false);
  assert.equal(safeAssetRelPath('2026/../../etc/passwd').ok, false);
  assert.equal(safeAssetRelPath('2026/01/%2e%2e/x').ok, false);
  assert.equal(safeAssetRelPath('C:/windows/system32').ok, false);
  assert.equal(safeAssetRelPath('a\u0000b').ok, false);
  assert.equal(safeAssetRelPath('').ok, false);
  const base = '/srv/orbit/assets';
  assert.equal(resolveInside(base, '2026/01/a.png'), path.resolve(base, '2026/01/a.png'));
  assert.equal(resolveInside(base, '../other'), null);
  assert.equal(resolveInside(base, 'a/../../x'), null);
});

test('inline asset headers: nosniff + CSP sandbox, PDF allows same-origin frames', () => {
  const svg = inlineAssetSecurityHeaders('image/svg+xml');
  assert.equal(svg['X-Content-Type-Options'], 'nosniff');
  assert.match(svg['Content-Security-Policy'], /sandbox/);
  assert.ok(!/frame-ancestors 'self'/.test(svg['Content-Security-Policy']), 'SVG must not be frame-ancestors self');
  const pdf = inlineAssetSecurityHeaders('application/pdf');
  assert.match(pdf['Content-Security-Policy'], /frame-ancestors 'self'/);
  assert.equal(svg['Cache-Control'], 'private, max-age=300');
  assert.equal(contentTypeFor('x.svg'), 'image/svg+xml');
});

test('LAN host header handling respects ORBIT_LAN_MODE', () => {
  const before = process.env.ORBIT_LAN_MODE;
  delete process.env.ORBIT_LAN_MODE;
  assert.equal(isLoopbackHostHeader('127.0.0.1:5800'), true);
  assert.equal(isLoopbackHostHeader('localhost:5800'), true);
  assert.equal(isLoopbackHostHeader('192.168.1.10:5800'), false);
  process.env.ORBIT_LAN_MODE = '1';
  assert.equal(isLoopbackHostHeader('127.0.0.1:5800'), false, 'LAN mode never trusts a spoofed loopback Host');
  if (before === undefined) delete process.env.ORBIT_LAN_MODE;
  else process.env.ORBIT_LAN_MODE = before;
});

test('proxy guard source contains CSRF + token checks', () => {
  const source = fs.readFileSync(path.resolve('proxy.js'), 'utf8');
  assert.match(source, /sec-fetch-site/);
  assert.match(source, /originHost !== host/);
  assert.match(source, /ORBIT_LAN_TOKEN/);
  assert.match(source, /export function proxy/);
  assert.match(source, /export const config/);
});

test('ZIP roundtrip preserves UTF-8 content and rejects Zip-Slip names', () => {
  const entries = [
    { path: 'notes/中文/index.md', data: Buffer.from('---\nid: 1\n---\n# 你好\n', 'utf8') },
    { path: 'bookmarks/bookmarks.yaml', data: Buffer.from('groups: []\n', 'utf8') },
  ];
  const zip = createZip(entries);
  const extracted = extractZip(zip);
  assert.equal(extracted.length, 2);
  const note = extracted.find((e) => e.path === 'notes/中文/index.md');
  assert.equal(note.data.toString('utf8'), '---\nid: 1\n---\n# 你好\n');
  assert.throws(() => createZip([{ path: '../evil.txt', data: 'x' }]), /路径非法/);
  assert.throws(() => createZip([{ path: 'a/../../evil.txt', data: 'x' }]), /路径非法/);
  assert.throws(() => extractZip(Buffer.from('not a zip')), /ZIP/);
});
