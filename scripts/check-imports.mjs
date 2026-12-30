#!/usr/bin/env node
/**
 * Orbit static guard.
 *
 *  - React hooks / forwardRef must be imported from 'react' in client files.
 *  - JSX component symbols must be imported or declared in the same file.
 *  - Next.js App Router: no two differently-named dynamic segments under one
 *    parent directory.
 *  - highlight.js may only be imported through the slim `highlight.js/lib/*`
 *    entry points.
 *  - Client components must not import Node built-ins or server-only store
 *    modules.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const SCAN_DIRS = ['app', 'components', 'lib'];
const SKIP_DIRS = new Set(['node_modules', '.next', 'data', 'out', 'build', 'dist', 'tests', 'e2e', '.git']);
const HOOKS = new Set([
  'useState',
  'useEffect',
  'useLayoutEffect',
  'useMemo',
  'useCallback',
  'useRef',
  'useImperativeHandle',
  'useContext',
  'useReducer',
  'useId',
  'useTransition',
  'useDeferredValue',
  'useSyncExternalStore',
  'useDebugValue',
  'forwardRef',
  'createContext',
  'memo',
  'lazy',
  'Suspense',
]);
const NODE_BUILTINS = [
  'fs',
  'path',
  'crypto',
  'os',
  'child_process',
  'zlib',
  'net',
  'http',
  'https',
  'stream',
  'util',
  'url',
  'buffer',
  'events',
  'worker_threads',
];

const errors = [];
const warnings = [];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.well-known') continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(abs, out);
    } else if (/\.(js|jsx|mjs|ts|tsx)$/.test(entry.name)) {
      out.push(abs);
    }
  }
  return out;
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

/* -------------------- 1. dynamic route segment conflicts ---------------- */
function checkRoutes() {
  const appDir = path.join(ROOT, 'app');
  const walkDirs = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const dirs = entries.filter((e) => e.isDirectory());
    const dynamic = dirs.filter((e) => /^\[.+\]$/.test(e.name) || /^\[\.\.\..+\]$/.test(e.name));
    const names = new Set(dynamic.map((e) => e.name.replace(/^\[(\.\.\.)?/, '').replace(/\]$/, '')));
    if (names.size > 1) {
      errors.push(
        `[routes] ${rel(dir)} 下存在多个不同名称的动态参数段：${[...names].map((n) => `[${n}]`).join(', ')}（Next.js 会构建失败）`,
      );
    }
    for (const d of dirs) {
      if (SKIP_DIRS.has(d.name)) continue;
      walkDirs(path.join(dir, d.name));
    }
  };
  walkDirs(appDir);
}

/* ------------------------------ 2. file checks --------------------------- */
const IMPORT_RE = /import\s+(?:type\s+)?([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;

function checkFile(file) {
  const text = fs.readFileSync(file, 'utf8');
  const isClient = /^\s*['"]use client['"]/.test(text);
  const relPath = rel(file);
  const isComponentDir = relPath.startsWith('components/') || relPath.startsWith('app/');

  // --- highlight.js slim import guard
  if (/from\s+['"]highlight\.js['"]/.test(text) || /require\(['"]highlight\.js['"]\)/.test(text)) {
    errors.push(`[bundle] ${relPath}: 禁止全量导入 highlight.js，请使用 highlight.js/lib/common 并按需注册语言`);
  }

  // --- collect imports
  const reactImports = new Set();
  const allImports = new Set();
  const imported = new Set();
  let m;
  IMPORT_RE.lastIndex = 0;
  while ((m = IMPORT_RE.exec(text))) {
    const clause = m[1];
    const source = m[2];
    allImports.add(source);
    const cleaned = clause.trim();
    if (source === 'react' || source === 'react-dom' || source === 'next/link') {
      const braces = /\{([\s\S]*?)\}/.exec(cleaned);
      if (braces) {
        for (const part of braces[1].split(',')) {
          const name = part.trim().split(/\s+as\s+/).pop();
          if (name) {
            if (source === 'react') reactImports.add(name);
            imported.add(name);
          }
        }
      }
      const def = cleaned.replace(/\{[\s\S]*?\}/, '').replace(/,/g, '').trim();
      if (def && !def.startsWith('*')) imported.add(def);
    } else {
      const braces = /\{([\s\S]*?)\}/.exec(cleaned);
      if (braces) {
        for (const part of braces[1].split(',')) {
          const cleanedPart = part.trim();
          if (!cleanedPart) continue;
          const name = cleanedPart.split(/\s+as\s+/).pop().trim();
          if (name) imported.add(name);
        }
      }
      const def = cleaned.replace(/\{[\s\S]*?\}/, '').replace(/,/g, '').trim();
      if (def && !def.startsWith('*')) {
        if (def.startsWith('(')) {
          // ignored
        } else imported.add(def);
      }
      const ns = /\*\s+as\s+([A-Za-z_$][\w$]*)/.exec(cleaned);
      if (ns) imported.add(ns[1]);
    }
  }

  // --- hooks must be imported if used as identifiers
  if (isComponentDir || isClient) {
    for (const hook of HOOKS) {
      const used = new RegExp(`\\b${hook}\\s*\\(`).test(text);
      if (used && !reactImports.has(hook)) {
        // `Suspense` may be used as JSX; only flag call-style usage.
        errors.push(`[hook] ${relPath}: 使用了 ${hook} 但未从 'react' 导入`);
      }
    }
  }

  // --- JSX component symbols: only for .jsx/.js files that actually contain JSX
  if (/\.(jsx|js)$/.test(file) && isComponentDir && /<[A-Za-z>]/.test(text)) {
    const declared = new Set(imported);
    for (const d of text.matchAll(/function\s+([A-Z][\w$]*)\s*\(/g)) declared.add(d[1]);
    for (const d of text.matchAll(/(?:const|let|var)\s+([A-Z][\w$]*)\s*=/g)) declared.add(d[1]);
    for (const d of text.matchAll(/class\s+([A-Z][\w$]*)\s+/g)) declared.add(d[1]);
    for (const d of text.matchAll(/function\s+([a-zA-Z_$][\w$]*)/g)) declared.add(d[1]);
    for (const d of text.matchAll(/(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=/g)) declared.add(d[1]);
    for (const d of text.matchAll(/([a-zA-Z_$][\w$]*)\s*:\s*\(/g)) declared.add(d[1]);
    // destructured / aliased component props, e.g. `{ icon: Icon }`
    for (const d of text.matchAll(/:\s*([A-Z][\w$]*)\b/g)) declared.add(d[1]);
    for (const d of text.matchAll(/import\s+([A-Za-z_$][\w$]*)\s*,/g)) declared.add(d[1]);
    const jsxTags = new Set();
    for (const t of text.matchAll(/<([A-Z][A-Za-z0-9_$]*)\b/g)) jsxTags.add(t[1]);
    for (const tag of jsxTags) {
      if (!declared.has(tag)) {
        errors.push(`[jsx] ${relPath}: JSX 使用了未导入/未声明的组件 <${tag}>`);
      }
    }
  }

  // --- client components must not pull in Node built-ins or the server store
  if (isClient) {
    for (const source of allImports) {
      const bare = source.startsWith('node:') ? source.slice(5) : source;
      if (NODE_BUILTINS.includes(bare)) {
        errors.push(`[client] ${relPath}: 客户端组件不能导入 Node 模块 '${source}'`);
      }
      if (/(^|\/)lib\/store(\/|\.js|$)/.test(source) || source === '@/lib/store' || source === '@/lib/store.js') {
        errors.push(`[client] ${relPath}: 客户端组件不能导入服务端存储层 '${source}'`);
      }
      if (/(^|\/)lib\/config(\.js)?$/.test(source) && !/themes/.test(source)) {
        errors.push(`[client] ${relPath}: 客户端组件不能导入服务端配置模块 '${source}'`);
      }
    }
  }

  // --- relative imports must exist (catches typos early)
  const resolveCandidates = (fromFile, source) => {
    if (!source.startsWith('.')) {
      if (source.startsWith('@/')) {
        const base = path.join(ROOT, source.slice(2));
        return [base, `${base}.js`, `${base}.jsx`, `${base}.ts`, `${base}.tsx`];
      }
      return [];
    }
    const base = path.resolve(path.dirname(fromFile), source);
    return [base, `${base}.js`, `${base}.jsx`, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.js'), path.join(base, 'index.jsx')];
  };
  for (const source of allImports) {
    if (!source.startsWith('.') && !source.startsWith('@/')) continue;
    const candidates = resolveCandidates(file, source);
    if (candidates.length && !candidates.some((c) => fs.existsSync(c))) {
      errors.push(`[import] ${relPath}: 无法解析导入路径 '${source}'`);
    }
  }
}

/* --------------------------------- main --------------------------------- */
const files = [];
for (const dir of SCAN_DIRS) walk(path.join(ROOT, dir), files);
for (const file of files) {
  try {
    checkFile(file);
  } catch (err) {
    errors.push(`[internal] ${rel(file)}: ${err?.message || err}`);
  }
}
checkRoutes();

if (warnings.length) {
  console.log(`⚠ ${warnings.length} warning(s)`);
  for (const w of warnings) console.log(`  ${w}`);
}
if (errors.length) {
  console.error(`✖ Orbit check failed with ${errors.length} error(s):`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log(`✔ Orbit check passed — ${files.length} source files checked, 0 errors, 0 warnings`);
