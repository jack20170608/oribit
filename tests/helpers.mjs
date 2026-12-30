import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Create an isolated Orbit data root + config file for a test process.
 * MUST be called before dynamically importing lib/store (env is read at import).
 */
export function createTmpOrbit(prefix = 'orbit-test', extraConfig = '') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  const dataRoot = path.join(dir, 'data');
  const configFile = path.join(dir, 'orbit.config.yaml');
  const dataRootPosix = dataRoot.split(path.sep).join('/');
  fs.writeFileSync(
    configFile,
    `defaultTheme: linear-dark
accentColor: theme
fontStyle: sans
language: zh-CN
storage:
  dataRoot: "${dataRootPosix}"
  notesDir: ""
  bookmarksDir: ""
notes:
  autosaveDelayMs: 1800
  maxKeywords: 10
  enableLocalHistory: false
bookmarks:
  pageSize: 60
${extraConfig}`,
    'utf8',
  );
  process.env.ORBIT_CONFIG_FILE = configFile;
  process.env.ORBIT_ROOT = dir;
  return {
    dir,
    dataRoot,
    configFile,
    cleanup() {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    },
  };
}

export function readAllFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) readAllFiles(abs, out);
    else out.push(abs);
  }
  return out;
}

export function listFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    out.push(abs);
    if (entry.isDirectory()) listFiles(abs, out);
  }
  return out;
}

export function tomorrowLocal(base = new Date()) {
  const d = new Date(base);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function todayLocal(base = new Date()) {
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
}
