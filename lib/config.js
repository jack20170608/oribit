import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { dumpYaml, loadYamlSync, writeFileAtomicSync } from './fs-safe.js';

export const PROJECT_ROOT = process.env.ORBIT_ROOT ? path.resolve(process.env.ORBIT_ROOT) : process.cwd();

export const THEME_IDS = [
  'linear-dark',
  'linear-midnight',
  'linear-graphite',
  'raycast-dark',
  'tokyo-night',
  'nord-frost',
  'catppuccin-mocha',
  'rose-pine',
  'emerald-noir',
  'warm-dark',
  'obsidian-oled',
  'linear-light',
  'daylight',
  'warm-paper',
  'matcha-sage',
  'rose-dawn',
];

export const ACCENT_IDS = ['theme', 'indigo', 'sky', 'emerald', 'violet', 'rose', 'amber', 'teal'];
export const FONT_IDS = ['sans', 'serif', 'mono'];
export const DENSITY_IDS = ['compact', 'standard', 'comfortable'];
export const LANGUAGE_IDS = ['zh-CN', 'en-US'];

export const DEFAULT_CONFIG = {
  defaultTheme: 'linear-dark',
  accentColor: 'theme',
  fontStyle: 'sans',
  density: 'comfortable',
  language: 'zh-CN',
  storage: { dataRoot: './data', notesDir: '', bookmarksDir: '' },
  notes: { autosaveDelayMs: 1800, maxKeywords: 10, enableLocalHistory: true },
  bookmarks: { pageSize: 60 },
  garden: {
    title: 'Orbit Garden',
    subtitle: '沉淀思考、技术架构与精选资源的个人数字花园',
    author: 'Orbit',
  },
};

function clamp(n, min, max, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.round(v)));
}

export function configFilePath() {
  return process.env.ORBIT_CONFIG_FILE
    ? path.resolve(process.env.ORBIT_CONFIG_FILE)
    : path.join(PROJECT_ROOT, 'orbit.config.yaml');
}

export function normalizeConfig(raw = {}) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const storage = input.storage && typeof input.storage === 'object' ? input.storage : {};
  const notes = input.notes && typeof input.notes === 'object' ? input.notes : {};
  const bookmarks = input.bookmarks && typeof input.bookmarks === 'object' ? input.bookmarks : {};
  const garden = input.garden && typeof input.garden === 'object' ? input.garden : {};
  const autoSaveRaw = Number(notes.autosaveDelayMs);
  const autosaveDelayMs =
    autoSaveRaw === 0 ? 0 : clamp(Number.isFinite(autoSaveRaw) ? autoSaveRaw : 1800, 500, 15000, 1800);
  const theme = THEME_IDS.includes(input.defaultTheme) ? input.defaultTheme : DEFAULT_CONFIG.defaultTheme;
  return {
    defaultTheme: theme,
    accentColor: ACCENT_IDS.includes(input.accentColor) ? input.accentColor : 'theme',
    fontStyle: FONT_IDS.includes(input.fontStyle) ? input.fontStyle : 'sans',
    density: DENSITY_IDS.includes(input.density) ? input.density : DEFAULT_CONFIG.density,
    language: LANGUAGE_IDS.includes(input.language) ? input.language : 'zh-CN',
    storage: {
      dataRoot: typeof storage.dataRoot === 'string' && storage.dataRoot.trim() ? storage.dataRoot.trim() : './data',
      notesDir: typeof storage.notesDir === 'string' ? storage.notesDir.trim() : '',
      bookmarksDir: typeof storage.bookmarksDir === 'string' ? storage.bookmarksDir.trim() : '',
    },
    notes: {
      autosaveDelayMs,
      maxKeywords: clamp(notes.maxKeywords ?? 10, 3, 10, 10),
      enableLocalHistory: notes.enableLocalHistory !== false,
    },
    bookmarks: { pageSize: clamp(bookmarks.pageSize ?? 60, 20, 200, 60) },
    garden: {
      title: typeof garden.title === 'string' && garden.title.trim() ? garden.title.trim() : DEFAULT_CONFIG.garden.title,
      subtitle:
        typeof garden.subtitle === 'string' && garden.subtitle.trim()
          ? garden.subtitle.trim()
          : DEFAULT_CONFIG.garden.subtitle,
      author: typeof garden.author === 'string' && garden.author.trim() ? garden.author.trim() : DEFAULT_CONFIG.garden.author,
    },
  };
}

export function loadConfig() {
  const file = configFilePath();
  const { data } = loadYamlSync(file, {});
  const config = normalizeConfig(data || {});
  if (!fs.existsSync(file)) {
    try {
      writeFileAtomicSync(file, dumpYaml(config));
    } catch {
      /* read-only environment: still return defaults */
    }
  }
  return config;
}

function deepMerge(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch === undefined ? base : patch;
  const out = { ...(base && typeof base === 'object' && !Array.isArray(base) ? base : {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = deepMerge(out[k], v);
    else out[k] = v;
  }
  return out;
}

export function saveConfig(patch = {}) {
  const current = loadConfig();
  const next = normalizeConfig(deepMerge(current, patch));
  writeFileAtomicSync(configFilePath(), dumpYaml(next));
  return next;
}

function resolveFromRoot(p) {
  const expanded = p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p;
  return path.resolve(PROJECT_ROOT, expanded);
}

export function resolvePaths(config = loadConfig()) {
  const dataRoot = resolveFromRoot(config.storage.dataRoot || './data');
  const notesDir = config.storage.notesDir ? resolveFromRoot(config.storage.notesDir) : path.join(dataRoot, 'notes');
  const bookmarksDir = config.storage.bookmarksDir
    ? resolveFromRoot(config.storage.bookmarksDir)
    : path.join(dataRoot, 'bookmarks');
  const tasksDir = path.join(dataRoot, 'tasks');
  const stickiesDir = path.join(dataRoot, 'stickies');
  const contactsDir = path.join(dataRoot, 'contacts');
  const assetsDir = path.join(dataRoot, 'assets');
  return {
    root: dataRoot,
    dataRoot,
    notesDir,
    bookmarksDir,
    tasksDir,
    stickiesDir,
    contactsDir,
    assetsDir,
    configFile: configFilePath(),
    files: {
      notesMetadata: path.join(notesDir, 'metadata.yaml'),
      bookmarks: path.join(bookmarksDir, 'bookmarks.yaml'),
      tasks: path.join(tasksDir, 'tasks.yaml'),
      stickies: path.join(stickiesDir, 'stickies.yaml'),
      contacts: path.join(contactsDir, 'contacts.yaml'),
      assetsMetadata: path.join(assetsDir, 'metadata.yaml'),
    },
    dirs: {
      notesTrash: path.join(notesDir, '.trash'),
      favicons: path.join(bookmarksDir, 'favicons'),
      historyRoot: path.join(notesDir, '.history'),
    },
  };
}

export function ensureLayout(paths = resolvePaths()) {
  const dirs = [
    paths.notesDir,
    paths.bookmarksDir,
    paths.tasksDir,
    paths.stickiesDir,
    paths.contactsDir,
    paths.assetsDir,
    paths.dirs.notesTrash,
    paths.dirs.favicons,
  ];
  for (const d of dirs) fs.mkdirSync(d, { recursive: true });
  return paths;
}

export function probePath(target) {
  if (!target || typeof target !== 'string') return { ok: false, error: 'empty path' };
  try {
    const abs = resolveFromRoot(target);
    fs.mkdirSync(abs, { recursive: true });
    const probe = path.join(abs, `.orbit-probe-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe, { force: true });
    return { ok: true, path: abs, writable: true, exists: true };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

export function migrateDataRoot(fromDir, toDir) {
  const from = path.resolve(fromDir);
  const to = path.resolve(toDir);
  if (from === to) return { moved: false, path: to };
  if (!fs.existsSync(from)) {
    fs.mkdirSync(to, { recursive: true });
    return { moved: false, path: to };
  }
  if (fs.existsSync(to) && fs.readdirSync(to).length > 0) {
    throw new Error(`目标目录非空，拒绝覆盖：${to}`);
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, {
    recursive: true,
    filter: (src) => {
      const base = path.basename(src);
      return base !== '.git' && !base.startsWith('.orbit-probe');
    },
  });
  return { moved: true, path: to };
}

export function loadConfigFileAt(file) {
  const { data } = loadYamlSync(file, {});
  return normalizeConfig(data || {});
}
