#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

const command = process.argv[2] === 'start' ? 'start' : 'dev';
const port = process.env.ORBIT_PORT || '5800';
const bin = path.resolve('node_modules', '.bin', process.platform === 'win32' ? 'next.cmd' : 'next');
const args = ['next', command, '-H', '0.0.0.0', '-p', port];

console.log(`[orbit] LAN mode: http://0.0.0.0:${port} (ORBIT_LAN_MODE=1)`);
if (process.env.ORBIT_LAN_TOKEN) {
  console.log('[orbit] ORBIT_LAN_TOKEN is set — non-loopback requests must present the token.');
} else {
  console.log('[orbit] Tip: set ORBIT_LAN_TOKEN to require authentication for LAN access.');
}

const child = spawn(bin, args, {
  stdio: 'inherit',
  env: { ...process.env, ORBIT_LAN_MODE: '1' },
});
child.on('exit', (code) => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    child.kill(sig);
  });
}
