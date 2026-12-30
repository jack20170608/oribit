'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Focus as FocusIcon,
  ListTree,
  Loader2,
  Maximize,
  Minus,
  Network,
  Plus,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import { Button, Drawer, EmptyState, IconButton, Input, Segmented, Spinner } from '@/components/ui/index.js';
import { apiGetCached } from '@/lib/api.js';
import { clamp, cn } from '@/lib/utils.js';

/* ==========================================================================
   Constants
   ========================================================================== */

const TAU = Math.PI * 2;
const KINDS = [
  { kind: 'note', label: '笔记' },
  { kind: 'bookmark', label: '书签' },
  { kind: 'task', label: '待办' },
  { kind: 'tag', label: '标签' },
  { kind: 'folder', label: '目录' },
];
const KIND_LABEL = Object.fromEntries(KINDS.map((item) => [item.kind, item.label]));
const DRAW_KINDS = KINDS.map((item) => item.kind);
const DEFAULT_KINDS = { note: true, bookmark: true, task: true, tag: true, folder: true };
const FALLBACK_PALETTE = { note: 'var(--graph-note)', bookmark: 'var(--graph-bookmark)', task: 'var(--graph-task)', sticky: 'var(--graph-sticky)', tag: 'var(--graph-tag)', folder: 'var(--graph-folder)' };

const GRAPH_URL = '/api/graph?tags=1&folders=1';
const LIST_LIMIT = 300;

// Physics (CSS px / tick). Tuned so a connected pair rests around ~110–150 px.
const ALPHA_MIN = 0.004;
const ALPHA_DECAY = 0.04;
const ALPHA_INITIAL = 0.95;
const ALPHA_REFRESH = 0.34;
const ALPHA_VIEW = 0.2;
const ALPHA_DRAG = 0.28;
const GRID_THRESHOLD = 260;
const GRID_CELL = 170;
const REPULSION = 1900;
const SPRING = 0.024;
const GRAVITY = 0.0018;
const DAMPING = 0.84;
const MAX_SPEED = 26;
const MIN_ZOOM = 0.06;
const MAX_ZOOM = 4;

const TASK_STATUS_LABEL = { todo: '待开始', open: '待开始', in_progress: '进行中', done: '已完成', blocked: '受阻' };
const TASK_PRIORITY_LABEL = { high: '高优先', medium: '中优先', low: '低优先' };

/* ==========================================================================
   Pure helpers
   ========================================================================== */

function hashString(value) {
  const input = String(value ?? '');
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed) {
  let state = (seed || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withAlpha(color, alpha) {
  const value = String(color ?? '').trim();
  const a = Math.max(0, Math.min(1, alpha == null ? 1 : alpha));
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value);
  if (hex) {
    let body = hex[1];
    if (body.length === 3) body = body.split('').map((ch) => ch + ch).join('');
    const r = parseInt(body.slice(0, 2), 16);
    const g = parseInt(body.slice(2, 4), 16);
    const b = parseInt(body.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(value);
  if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${a})`;
  return value || `color-mix(in srgb, var(--graph-tag) ${Math.round(Math.max(0, Math.min(1, a)) * 100)}%, transparent)`;
}

function readPalette(themeFamily) {
  const fallback = {
    note: FALLBACK_PALETTE.note,
    bookmark: FALLBACK_PALETTE.bookmark,
    task: FALLBACK_PALETTE.task,
    sticky: FALLBACK_PALETTE.sticky,
    tag: FALLBACK_PALETTE.tag,
    folder: FALLBACK_PALETTE.folder,
    brand: FALLBACK_PALETTE.note,
    foreground: 'var(--foreground)',
    background: 'var(--background)',
    fontFamily: 'sans-serif',
  };
  if (typeof window === 'undefined' || typeof document === 'undefined') return fallback;
  try {
    const rootStyle = getComputedStyle(document.documentElement);
    const read = (name, backup) => {
      const value = rootStyle.getPropertyValue(name);
      const trimmed = value ? value.trim() : '';
      return trimmed || backup;
    };
    const brand = read('--brand', fallback.brand);
    return {
      note: read('--graph-note', fallback.note),
      bookmark: read('--graph-bookmark', fallback.bookmark),
      task: read('--graph-task', fallback.task),
      sticky: read('--graph-sticky', fallback.sticky),
      tag: read('--graph-tag', fallback.tag),
      folder: read('--graph-folder', fallback.folder),
      brand,
      foreground: read('--foreground', fallback.foreground),
      background: read('--background', fallback.background),
      fontFamily: getComputedStyle(document.body).fontFamily || fallback.fontFamily,
    };
  } catch {
    return fallback;
  }
}

function computeNodeRadius(kind, degree) {
  const base = kind === 'note' ? 5.4 : kind === 'folder' ? 5 : kind === 'tag' ? 4.3 : 4.5;
  return clamp(base + Math.sqrt(Math.max(0, Number(degree) || 0)) * 1.35, 5, 20);
}

function nodeHint(node) {
  const meta = node.meta || {};
  if (node.kind === 'note') {
    if (meta.excerpt) return String(meta.excerpt).slice(0, 120);
    if (Array.isArray(meta.tags) && meta.tags.length) return meta.tags.slice(0, 4).map((tag) => `#${tag}`).join(' ');
    if (meta.series) return `系列 · ${meta.series}`;
    if (meta.isPublic) return '已公开到数字花园';
    return '笔记';
  }
  if (node.kind === 'bookmark') {
    if (!meta.url) return '书签';
    try {
      const url = new URL(meta.url);
      return `${url.hostname}${url.pathname && url.pathname !== '/' ? url.pathname : ''}`;
    } catch {
      return String(meta.url);
    }
  }
  if (node.kind === 'task') {
    const parts = [];
    if (meta.status) parts.push(TASK_STATUS_LABEL[meta.status] || meta.status);
    if (meta.priority) parts.push(TASK_PRIORITY_LABEL[meta.priority] || meta.priority);
    return parts.join(' · ') || '待办任务';
  }
  if (node.kind === 'tag') return meta.tag ? `#${meta.tag}` : '标签';
  if (node.kind === 'folder') return '笔记目录';
  return '';
}

function pickDefaultFocus(nodes, kinds) {
  let best = null;
  let bestScore = -1;
  for (const node of nodes || []) {
    if (kinds?.[node.kind] === false) continue;
    const bonus = node.kind === 'note' ? 4 : node.kind === 'tag' ? 3 : node.kind === 'folder' ? 2 : 1;
    const score = (Number(node.degree) || 0) * 10 + bonus;
    if (score > bestScore) {
      bestScore = score;
      best = node;
    }
  }
  return best ? best.id : null;
}

function fitText(ctx, text, maxWidth) {
  const raw = String(text || '');
  if (!raw) return '';
  if (raw.length <= 64 && ctx.measureText(raw).width <= maxWidth) return raw;
  const base = raw.length > 64 ? `${raw.slice(0, 63)}…` : raw;
  if (ctx.measureText(base).width <= maxWidth) return base;
  let low = 0;
  let high = base.length;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (ctx.measureText(`${base.slice(0, mid)}…`).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? `${base.slice(0, low)}…` : '';
}

/* ==========================================================================
   Canvas force-directed engine
   --------------------------------------------------------------------------
   Built once per mount inside an effect. All mutable state lives in `sim`
   so React only re-renders for UI (mode, selection, tooltip, stats ...).
   ========================================================================== */

function createGraphEngine({ canvas, container, callbacksRef }) {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return null;

  const cb = () => callbacksRef.current || {};
  const themeFamily = () => cb().getThemeFamily?.() || 'dark';

  const sim = {
    nodes: [],
    nodeMap: new Map(),
    edges: [],
    activeEdges: [],
    active: [],
    adjacency: new Map(),
    visibleSet: new Set(),
    fingerprint: '',
    hadNodes: false,
    alpha: 0,
    raf: null,
    drawRaf: null,
    width: 0,
    height: 0,
    dpr: 1,
    view: { k: 1, tx: 0, ty: 0 },
    mode: 'global',
    focusId: null,
    depth: 2,
    kinds: { ...DEFAULT_KINDS },
    hoveredId: null,
    selectedId: null,
    drag: null,
    pan: null,
    colors: readPalette(themeFamily()),
    colorsEmitted: false,
    pendingFit: false,
    fitOnSettle: false,
    destroyed: false,
  };

  let resizeObserver = null;
  let themeObserver = null;
  let dprQuery = null;

  /* ---------- coordinate helpers ---------- */

  function nodeScreen(node) {
    return {
      x: sim.width / 2 + sim.view.tx + node.x * sim.view.k,
      y: sim.height / 2 + sim.view.ty + node.y * sim.view.k,
    };
  }

  function nodeScreenRadius(node) {
    return clamp((node.radius || 5) * clamp(Math.pow(sim.view.k, 0.45), 0.72, 2.2), 3.2, 42);
  }

  function pointerPos(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function toWorld(sx, sy) {
    const k = sim.view.k || 1;
    return {
      x: (sx - sim.width / 2 - sim.view.tx) / k,
      y: (sy - sim.height / 2 - sim.view.ty) / k,
    };
  }

  /* ---------- hover / cursor ---------- */

  function updateCursor() {
    if (sim.destroyed) return;
    let cursor = 'grab';
    if (sim.drag || sim.pan) cursor = 'grabbing';
    else if (sim.hoveredId) cursor = 'pointer';
    canvas.style.cursor = cursor;
  }

  function clearHover() {
    sim.hoveredId = null;
    cb().onTooltip?.(null);
    updateCursor();
  }

  function hitTest(sx, sy) {
    let best = null;
    let bestDist = Infinity;
    for (const node of sim.active) {
      const point = nodeScreen(node);
      const radius = Math.max(9, nodeScreenRadius(node) + 3);
      const dx = sx - point.x;
      const dy = sy - point.y;
      const dist2 = dx * dx + dy * dy;
      if (dist2 <= radius * radius && dist2 < bestDist) {
        best = node;
        bestDist = dist2;
      }
    }
    return best;
  }

  function buildTooltip(node) {
    const point = nodeScreen(node);
    const radius = nodeScreenRadius(node);
    const maxWidth = Math.max(168, Math.min(236, sim.width - 24));
    let left = point.x + radius + 12;
    if (left + maxWidth > sim.width - 8) left = point.x - radius - 12 - maxWidth;
    left = clamp(left, 8, Math.max(8, sim.width - maxWidth - 8));
    const top = clamp(point.y - 18, 8, Math.max(8, sim.height - 104));
    return {
      id: node.id,
      kind: node.kind,
      label: node.label,
      degree: node.degree || 0,
      hint: nodeHint(node),
      actionHint: sim.mode === 'focus' && node.id !== sim.focusId ? '单击聚焦' : '单击打开',
      x: left,
      y: top,
      maxWidth,
    };
  }

  /* ---------- colors ---------- */

  function refreshColors() {
    const next = readPalette(themeFamily());
    const paletteChanged = DRAW_KINDS.some((kind) => next[kind] !== sim.colors[kind]);
    const drawChanged =
      paletteChanged ||
      next.foreground !== sim.colors.foreground ||
      next.background !== sim.colors.background ||
      next.fontFamily !== sim.colors.fontFamily;
    sim.colors = next;
    if (paletteChanged || !sim.colorsEmitted) {
      sim.colorsEmitted = true;
      cb().onColors?.({
        note: next.note,
        bookmark: next.bookmark,
        task: next.task,
        tag: next.tag,
        folder: next.folder,
      });
    }
    if (drawChanged) requestDraw();
  }

  /* ---------- graph data ---------- */

  function applyData(payload) {
    if (!payload || !Array.isArray(payload.nodes)) return;
    const previousMap = sim.nodeMap;
    const previousCount = sim.nodes.length;

    const nodes = [];
    const map = new Map();
    for (const raw of payload.nodes) {
      if (!raw || !raw.id) continue;
      let node = previousMap.get(raw.id);
      if (!node) {
        node = {
          id: raw.id,
          kind: raw.kind || 'note',
          label: '',
          meta: {},
          degree: 0,
          weight: 1,
          x: NaN,
          y: NaN,
          vx: 0,
          vy: 0,
          fx: null,
          fy: null,
          radius: 5,
          visible: false,
        };
      }
      node.kind = raw.kind || 'note';
      let label = String(raw.label ?? raw.id ?? '');
      if (label.length > 80) label = `${label.slice(0, 79)}…`;
      node.label = label;
      node.weight = Number(raw.weight) || 1;
      node.degree = Number(raw.degree) || 0;
      node.meta = raw.meta || {};
      node.radius = computeNodeRadius(node.kind, node.degree);
      nodes.push(node);
      map.set(node.id, node);
    }

    const edges = [];
    for (const raw of payload.edges || []) {
      if (!raw) continue;
      const source = map.get(raw.source);
      const target = map.get(raw.target);
      if (!source || !target || source === target) continue;
      edges.push({
        id: raw.id || `${raw.source}->${raw.target}:${raw.type || ''}`,
        type: raw.type || 'linked',
        source,
        target,
      });
    }

    const adjacency = new Map();
    for (const node of nodes) adjacency.set(node.id, new Set());
    for (const edge of edges) {
      adjacency.get(edge.source.id)?.add(edge.target.id);
      adjacency.get(edge.target.id)?.add(edge.source.id);
    }

    // Seed brand new nodes: near an already positioned neighbor when possible,
    // otherwise on a deterministic circle (hash of id => similar reloads).
    const ringRadius = Math.max(160, 42 * Math.sqrt(Math.max(1, nodes.length)));
    for (const node of nodes) {
      if (Number.isFinite(node.x) && Number.isFinite(node.y)) continue;
      const rand = seededRandom(hashString(node.id));
      const neighbors = adjacency.get(node.id);
      let sumX = 0;
      let sumY = 0;
      let placedNeighbors = 0;
      if (neighbors) {
        for (const neighborId of neighbors) {
          const neighbor = map.get(neighborId);
          if (neighbor && Number.isFinite(neighbor.x) && Number.isFinite(neighbor.y)) {
            sumX += neighbor.x;
            sumY += neighbor.y;
            placedNeighbors += 1;
          }
        }
      }
      if (placedNeighbors > 0) {
        node.x = sumX / placedNeighbors + (rand() - 0.5) * 70;
        node.y = sumY / placedNeighbors + (rand() - 0.5) * 70;
      } else {
        const angle = rand() * TAU;
        const radius = ringRadius * (0.35 + rand() * 0.65);
        node.x = Math.cos(angle) * radius;
        node.y = Math.sin(angle) * radius;
      }
      if (!Number.isFinite(node.x)) node.x = 0;
      if (!Number.isFinite(node.y)) node.y = 0;
    }

    const fingerprint = `${nodes.map((node) => node.id).join('|')}#${edges.map((edge) => edge.id).join('|')}`;
    const structureChanged = fingerprint !== sim.fingerprint;

    sim.nodes = nodes;
    sim.nodeMap = map;
    sim.edges = edges;
    sim.adjacency = adjacency;
    sim.fingerprint = fingerprint;
    sim.hadNodes = previousCount > 0;

    if (sim.hoveredId && !map.has(sim.hoveredId)) {
      sim.hoveredId = null;
      cb().onTooltip?.(null);
    }
    if (sim.selectedId && !map.has(sim.selectedId)) sim.selectedId = null;
    if (sim.drag && !map.has(sim.drag.node.id)) {
      sim.drag.node.fx = null;
      sim.drag.node.fy = null;
      sim.drag = null;
    }

    const stats = computeActive();
    cb().onStats?.(stats);

    if (!nodes.length) {
      sim.alpha = 0;
      sim.pendingFit = false;
      sim.fitOnSettle = false;
      requestDraw();
    } else if (!sim.hadNodes) {
      // Initial load: do a short synchronous warm-up for a rough layout, frame it,
      // then refine the camera once the animated cooling finishes.
      sim.alpha = ALPHA_INITIAL;
      const warm = nodes.length > 1200 ? 30 : nodes.length > 600 ? 40 : nodes.length > 260 ? 55 : 70;
      warmTicks(warm);
      fitView();
      sim.fitOnSettle = true;
      if (sim.alpha >= ALPHA_MIN) ensureRaf();
      requestDraw();
    } else if (structureChanged) {
      sim.alpha = Math.max(sim.alpha, ALPHA_REFRESH);
      ensureRaf();
    } else {
      requestDraw();
    }
  }

  function collectEgo(focusId, maxDepth) {
    const ego = new Set([focusId]);
    let frontier = [focusId];
    for (let step = 0; step < Math.max(1, maxDepth); step += 1) {
      const next = [];
      for (const id of frontier) {
        const neighbors = sim.adjacency.get(id);
        if (!neighbors) continue;
        for (const neighborId of neighbors) {
          if (!ego.has(neighborId) && sim.nodeMap.has(neighborId)) {
            ego.add(neighborId);
            next.push(neighborId);
          }
        }
      }
      frontier = next;
      if (!frontier.length) break;
    }
    return ego;
  }

  function computeActive() {
    const { mode, focusId, depth, kinds } = sim;
    let anyKind = false;
    for (const kind of DRAW_KINDS) {
      if (kinds[kind] !== false) {
        anyKind = true;
        break;
      }
    }
    let ego = null;
    if (anyKind && mode === 'focus' && focusId && sim.nodeMap.has(focusId)) {
      ego = collectEgo(focusId, depth);
    }
    const active = [];
    const visibleSet = new Set();
    const byKind = { note: 0, bookmark: 0, task: 0, tag: 0, folder: 0 };
    for (const node of sim.nodes) {
      let visible = anyKind && kinds[node.kind] !== false;
      if (anyKind && ego) {
        if (node.id === focusId) visible = true;
        else visible = visible && ego.has(node.id);
      }
      node.visible = visible;
      if (visible) {
        active.push(node);
        visibleSet.add(node.id);
        byKind[node.kind] = (byKind[node.kind] || 0) + 1;
      }
    }
    sim.active = active;
    sim.visibleSet = visibleSet;
    sim.activeEdges = sim.edges.filter((edge) => visibleSet.has(edge.source.id) && visibleSet.has(edge.target.id));
    return {
      nodes: active.length,
      edges: sim.activeEdges.length,
      byKind,
      totalNodes: sim.nodes.length,
      totalEdges: sim.edges.length,
    };
  }

  function updateView(next) {
    if (!next) return;
    const previousMode = sim.mode;
    const previousFocus = sim.focusId;
    const previousDepth = sim.depth;

    sim.mode = next.mode === 'focus' ? 'focus' : 'global';
    sim.focusId = next.focusId || null;
    sim.depth = Number(next.depth) === 1 ? 1 : 2;
    sim.kinds = { ...DEFAULT_KINDS, ...(next.kinds || {}) };

    const stats = computeActive();
    if (sim.hoveredId && !sim.visibleSet.has(sim.hoveredId)) {
      sim.hoveredId = null;
      cb().onTooltip?.(null);
    }
    if (sim.selectedId && (!sim.visibleSet.has(sim.selectedId) || sim.mode === 'focus')) sim.selectedId = null;

    cb().onStats?.(stats);

    const modeChanged = previousMode !== sim.mode;
    const focusChanged = previousFocus !== sim.focusId;
    const depthChanged = previousDepth !== sim.depth;
    const refit = modeChanged || focusChanged || (sim.mode === 'focus' && depthChanged);

    updateCursor();

    if (!sim.nodes.length) {
      requestDraw();
      return;
    }

    if (refit) {
      sim.hoveredId = null;
      sim.selectedId = null;
      cb().onTooltip?.(null);
      if (sim.mode === 'focus' && !sim.focusId) {
        // Waiting for the default focus to be chosen by the view.
        requestDraw();
        return;
      }
      if (sim.mode === 'focus') {
        sim.alpha = Math.max(sim.alpha, 0.55);
        warmTicks(90);
        fitView();
      } else {
        sim.alpha = Math.max(sim.alpha, ALPHA_VIEW);
        fitView();
      }
      if (sim.alpha >= ALPHA_MIN) ensureRaf();
      requestDraw();
      return;
    }

    // Visibility toggles: keep the camera, relax the layout a little.
    sim.alpha = Math.max(sim.alpha, ALPHA_VIEW);
    if (sim.alpha >= ALPHA_MIN) ensureRaf();
    requestDraw();
  }

  /* ---------- physics ---------- */

  function repulse(a, b, alpha) {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let dist2 = dx * dx + dy * dy;
    if (dist2 < 0.0001) {
      const hash = hashString(`${a.id}|${b.id}`);
      dx = ((hash % 1000) / 1000 - 0.5) * 0.8;
      dy = (((hash >>> 10) % 1000) / 1000 - 0.5) * 0.8;
      dist2 = dx * dx + dy * dy || 0.0002;
    }
    if (dist2 > 3600000) return;
    const dist = Math.sqrt(dist2);
    const force = (REPULSION * alpha) / (dist2 + 60);
    const fx = (dx / dist) * force;
    const fy = (dy / dist) * force;
    if (a.fx == null) {
      a.vx -= fx;
      a.vy -= fy;
    }
    if (b.fx == null) {
      b.vx += fx;
      b.vy += fy;
    }
  }

  function pairRepulsion(nodes, alpha) {
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) repulse(nodes[i], nodes[j], alpha);
    }
  }

  function gridRepulsion(nodes, alpha) {
    const grid = new Map();
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      const key = `${Math.floor(node.x / GRID_CELL)},${Math.floor(node.y / GRID_CELL)}`;
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = [];
        grid.set(key, bucket);
      }
      bucket.push(i);
    }
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      const gx = Math.floor(node.x / GRID_CELL);
      const gy = Math.floor(node.y / GRID_CELL);
      for (let ox = -1; ox <= 1; ox += 1) {
        for (let oy = -1; oy <= 1; oy += 1) {
          const bucket = grid.get(`${gx + ox},${gy + oy}`);
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b += 1) {
            const j = bucket[b];
            if (j <= i) continue;
            repulse(node, nodes[j], alpha);
          }
        }
      }
    }
  }

  function applySprings(alpha) {
    const edges = sim.activeEdges;
    for (let i = 0; i < edges.length; i += 1) {
      const edge = edges[i];
      const a = edge.source;
      const b = edge.target;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let dist2 = dx * dx + dy * dy;
      if (dist2 < 0.0001) {
        dx = 0.1;
        dy = 0.1;
        dist2 = 0.02;
      }
      const dist = Math.sqrt(dist2);
      const degree = Math.min(12, Math.min(a.degree || 0, b.degree || 0));
      const rest = 84 + 22 * Math.sqrt(degree);
      const strength = edge.type === 'tag' ? 0.016 : SPRING;
      const force = strength * alpha * (dist - rest);
      const ux = dx / dist;
      const uy = dy / dist;
      if (a.fx == null) {
        a.vx += ux * force;
        a.vy += uy * force;
      }
      if (b.fx == null) {
        b.vx -= ux * force;
        b.vy -= uy * force;
      }
    }
  }

  function stepPhysics() {
    const alpha = sim.alpha;
    const nodes = sim.active;
    if (!nodes.length || alpha <= 0) return;

    if (nodes.length > GRID_THRESHOLD) gridRepulsion(nodes, alpha);
    else pairRepulsion(nodes, alpha);

    applySprings(alpha);

    const gravity = GRAVITY * alpha;
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      if (node.fx != null) {
        node.x = node.fx;
        node.y = node.fy;
        node.vx = 0;
        node.vy = 0;
        continue;
      }
      node.vx = (node.vx - node.x * gravity) * DAMPING;
      node.vy = (node.vy - node.y * gravity) * DAMPING;
      const speed = Math.hypot(node.vx, node.vy);
      if (speed > MAX_SPEED) {
        const scale = MAX_SPEED / speed;
        node.vx *= scale;
        node.vy *= scale;
      }
      node.x += node.vx;
      node.y += node.vy;
      if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) {
        node.x = 0;
        node.y = 0;
        node.vx = 0;
        node.vy = 0;
        continue;
      }
      if (node.x > 16000 || node.x < -16000) node.x = clamp(node.x, -16000, 16000);
      if (node.y > 16000 || node.y < -16000) node.y = clamp(node.y, -16000, 16000);
    }
  }

  function warmTicks(count) {
    for (let i = 0; i < count; i += 1) {
      if (sim.alpha < ALPHA_MIN) break;
      stepPhysics();
      sim.alpha *= 1 - ALPHA_DECAY;
    }
  }

  function tick() {
    sim.raf = null;
    if (sim.destroyed) return;
    if (sim.alpha < ALPHA_MIN) {
      sim.alpha = 0;
      requestDraw();
      return;
    }
    stepPhysics();
    sim.alpha *= 1 - ALPHA_DECAY;
    if (sim.alpha < ALPHA_MIN) {
      sim.alpha = 0;
      // One last camera fit for the first layout, unless the user already moved the camera.
      if (sim.fitOnSettle) {
        sim.fitOnSettle = false;
        fitView();
      }
      draw();
      return;
    }
    draw();
    sim.raf = requestAnimationFrame(tick);
  }

  function ensureRaf() {
    if (sim.destroyed || sim.raf != null) return;
    if (sim.alpha < ALPHA_MIN) return;
    sim.raf = requestAnimationFrame(tick);
  }

  function requestDraw() {
    if (sim.destroyed || sim.drawRaf != null || sim.raf != null) return;
    sim.drawRaf = requestAnimationFrame(() => {
      sim.drawRaf = null;
      draw();
    });
  }

  /* ---------- camera ---------- */

  function fitView() {
    sim.fitOnSettle = false;
    if (sim.width < 4 || sim.height < 4) {
      sim.pendingFit = true;
      return;
    }
    const nodes = sim.active;
    if (!nodes.length) {
      sim.view = { k: 1, tx: 0, ty: 0 };
      sim.pendingFit = false;
      requestDraw();
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of nodes) {
      if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
      const radius = node.radius || 6;
      if (node.x - radius < minX) minX = node.x - radius;
      if (node.y - radius < minY) minY = node.y - radius;
      if (node.x + radius > maxX) maxX = node.x + radius;
      if (node.y + radius > maxY) maxY = node.y + radius;
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
      sim.pendingFit = false;
      return;
    }
    const boxW = Math.max(1, maxX - minX);
    const boxH = Math.max(1, maxY - minY);
    const pad = Math.min(64, Math.max(18, Math.min(sim.width, sim.height) * 0.08));
    const availableW = Math.max(40, sim.width - pad * 2);
    const availableH = Math.max(40, sim.height - pad * 2);
    const k = clamp(Math.min(availableW / boxW, availableH / boxH), MIN_ZOOM, 2.5);
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    sim.view = { k, tx: -centerX * k, ty: -centerY * k };
    sim.pendingFit = false;
    requestDraw();
  }

  function zoomBy(factor) {
    const previous = sim.view.k;
    const next = clamp(previous * factor, MIN_ZOOM, MAX_ZOOM);
    if (next === previous) return;
    sim.view.k = next;
    sim.view.tx *= next / previous;
    sim.view.ty *= next / previous;
    sim.pendingFit = false;
    sim.fitOnSettle = false;
    clearHover();
    requestDraw();
  }

  function resetView() {
    sim.view = { k: 1, tx: 0, ty: 0 };
    sim.pendingFit = false;
    sim.fitOnSettle = false;
    clearHover();
    requestDraw();
  }

  function selectAndCenter(id) {
    const node = sim.nodeMap.get(id);
    if (!node) return;
    sim.selectedId = id;
    sim.hoveredId = null;
    if (sim.view.k < 0.7) sim.view.k = 0.85;
    sim.view.tx = -node.x * sim.view.k;
    sim.view.ty = -node.y * sim.view.k;
    sim.pendingFit = false;
    sim.fitOnSettle = false;
    cb().onTooltip?.(null);
    requestDraw();
  }

  /* ---------- rendering ---------- */

  function drawDotGrid(colors) {
    const k = sim.view.k;
    if (!(k > 0)) return;
    const steps = [24, 48, 96, 192, 384, 768];
    let worldStep = steps[steps.length - 1];
    for (const step of steps) {
      if (step * k >= 26) {
        worldStep = step;
        break;
      }
    }
    const stepPx = worldStep * k;
    if (stepPx < 16) return;
    const originX = sim.width / 2 + sim.view.tx;
    const originY = sim.height / 2 + sim.view.ty;
    let startX = originX % stepPx;
    if (startX < 0) startX += stepPx;
    let startY = originY % stepPx;
    if (startY < 0) startY += stepPx;
    ctx.fillStyle = withAlpha(colors.foreground, 0.09);
    for (let x = startX; x < sim.width; x += stepPx) {
      for (let y = startY; y < sim.height; y += stepPx) {
        ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
      }
    }
  }

  function drawEdges(colors, emphasizeId, dim) {
    const k = sim.view.k;
    const w = sim.width;
    const h = sim.height;
    const originX = w / 2 + sim.view.tx;
    const originY = h / 2 + sim.view.ty;
    const margin = 48;
    const baseAlpha = { wikilink: 0.3, linked: 0.2, tag: 0.12, folder: 0.16 };
    const brand = colors.brand || colors.note;

    const drawOne = (edge, highlighted) => {
      const a = edge.source;
      const b = edge.target;
      const ax = originX + a.x * k;
      const ay = originY + a.y * k;
      const bx = originX + b.x * k;
      const by = originY + b.y * k;
      if (
        (ax < -margin && bx < -margin) ||
        (ax > w + margin && bx > w + margin) ||
        (ay < -margin && by < -margin) ||
        (ay > h + margin && by > h + margin)
      ) {
        return;
      }
      if (highlighted) {
        ctx.strokeStyle = withAlpha(brand, 0.9);
        ctx.lineWidth = 1.7;
      } else {
        let alpha = baseAlpha[edge.type] ?? 0.15;
        if (sim.mode === 'focus' && sim.focusId && (a.id === sim.focusId || b.id === sim.focusId)) {
          alpha = Math.min(0.55, alpha + 0.12);
        }
        if (dim) alpha *= 0.34;
        ctx.strokeStyle = withAlpha(colors.foreground, alpha);
        ctx.lineWidth = edge.type === 'wikilink' ? 1.15 : 1;
      }
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      if (highlighted && edge.type === 'wikilink') {
        let dx = bx - ax;
        let dy = by - ay;
        const length = Math.hypot(dx, dy) || 1;
        dx /= length;
        dy /= length;
        const tipX = bx - dx * (nodeScreenRadius(b) + 2.5);
        const tipY = by - dy * (nodeScreenRadius(b) + 2.5);
        const size = 6.5;
        const nx = -dy;
        const ny = dx;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - dx * size + nx * size * 0.55, tipY - dy * size + ny * size * 0.55);
        ctx.lineTo(tipX - dx * size - nx * size * 0.55, tipY - dy * size - ny * size * 0.55);
        ctx.closePath();
        ctx.fillStyle = withAlpha(brand, 0.9);
        ctx.fill();
      }
    };

    for (const edge of sim.activeEdges) {
      if (emphasizeId && (edge.source.id === emphasizeId || edge.target.id === emphasizeId)) continue;
      drawOne(edge, false);
    }
    if (emphasizeId) {
      for (const edge of sim.activeEdges) {
        if (edge.source.id === emphasizeId || edge.target.id === emphasizeId) drawOne(edge, true);
      }
    }
  }

  function drawNodePx(node, colors, factor, emphasizeId) {
    const point = nodeScreen(node);
    const radius = clamp((node.radius || 5) * factor, 3.2, 42);
    if (
      point.x < -radius - 56 ||
      point.x > sim.width + radius + 56 ||
      point.y < -radius - 40 ||
      point.y > sim.height + radius + 40
    ) {
      return;
    }
    const color = colors[node.kind] || colors.note;
    const isFocus = sim.mode === 'focus' && sim.focusId === node.id;
    const isEmphasized = emphasizeId === node.id;
    let dimmed = false;
    if (emphasizeId && !isEmphasized) {
      const neighbors = sim.adjacency.get(emphasizeId);
      dimmed = !(neighbors && neighbors.has(node.id));
    }

    ctx.globalAlpha = dimmed ? 0.16 : 1;

    if (isFocus || isEmphasized) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius + 8, 0, TAU);
      ctx.fillStyle = withAlpha(color, 0.14);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius + 3, 0, TAU);
      ctx.strokeStyle = withAlpha(color, 0.95);
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = withAlpha(colors.background, 0.6);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawLabels(colors, focusNode, emphasizeId) {
    const zoomed = sim.view.k > 1.15;
    for (const node of sim.active) {
      const isFocus = focusNode === node;
      const isEmphasized = emphasizeId === node.id;
      if (!(isFocus || isEmphasized || node.degree > 4 || zoomed)) continue;
      if (!node.label) continue;
      const point = nodeScreen(node);
      const radius = nodeScreenRadius(node);
      if (point.x < -100 || point.x > sim.width + 100 || point.y < -24 || point.y > sim.height + 24) continue;

      let dim = false;
      if (emphasizeId && !isEmphasized) {
        const neighbors = sim.adjacency.get(emphasizeId);
        dim = !(neighbors && neighbors.has(node.id));
      }
      const strong = isFocus || isEmphasized;
      const font = `${strong ? 600 : 500} ${strong ? 12 : 11}px ${colors.fontFamily}`;
      ctx.font = font;
      const maxWidth = strong
        ? Math.min(280, Math.max(120, sim.width * 0.55))
        : Math.min(200, Math.max(90, sim.width * 0.38));
      const label = fitText(ctx, node.label, maxWidth);
      if (!label) continue;
      const textWidth = ctx.measureText(label).width;
      let textX = point.x + radius + 6;
      let align = 'left';
      if (textX + textWidth > sim.width - 8) {
        textX = point.x - radius - 6;
        align = 'right';
      }
      const textY = point.y + 0.5;
      ctx.save();
      ctx.globalAlpha = dim ? 0.16 : strong ? 1 : 0.92;
      ctx.font = font;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = withAlpha(colors.background, 0.86);
      ctx.strokeText(label, textX, textY);
      ctx.fillStyle = colors.foreground;
      ctx.fillText(label, textX, textY);
      ctx.restore();
    }
  }

  function draw() {
    if (sim.destroyed) return;
    const w = sim.width;
    const h = sim.height;
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) return;

    ctx.setTransform(sim.dpr, 0, 0, sim.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const colors = sim.colors;
    drawDotGrid(colors);

    const nodes = sim.active;
    if (!nodes.length) return;

    const emphasizeId = sim.hoveredId || sim.selectedId || null;
    drawEdges(colors, emphasizeId, !!emphasizeId);

    const factor = clamp(Math.pow(sim.view.k, 0.45), 0.72, 2.2);
    const focusNode = sim.mode === 'focus' && sim.focusId ? sim.nodeMap.get(sim.focusId) : null;

    for (const node of nodes) {
      if (node.id === emphasizeId) continue;
      if (focusNode && node.id === focusNode.id) continue;
      drawNodePx(node, colors, factor, emphasizeId);
    }
    if (focusNode && focusNode.visible) drawNodePx(focusNode, colors, factor, emphasizeId);
    if (emphasizeId) {
      const node = sim.nodeMap.get(emphasizeId);
      if (node && node.visible && (!focusNode || node.id !== focusNode.id)) {
        drawNodePx(node, colors, factor, emphasizeId);
      }
    }

    drawLabels(colors, focusNode, emphasizeId);
  }

  /* ---------- sizing / DPR ---------- */

  function resize() {
    if (sim.destroyed) return;
    const rect = container.getBoundingClientRect();
    let width = Math.round(rect.width);
    let height = Math.round(rect.height);
    if (!Number.isFinite(width) || width < 1) width = Math.max(1, container.clientWidth || 1);
    if (!Number.isFinite(height) || height < 1) height = Math.max(1, container.clientHeight || 1);
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
    if (width === sim.width && height === sim.height && dpr === sim.dpr) return;

    sim.width = width;
    sim.height = height;
    sim.dpr = dpr;
    const backingWidth = Math.max(1, Math.round(width * dpr));
    const backingHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== backingWidth) canvas.width = backingWidth;
    if (canvas.height !== backingHeight) canvas.height = backingHeight;

    if (sim.pendingFit) fitView();
    else requestDraw();
  }

  function handleDprChange() {
    resize();
    watchDpr();
  }

  function watchDpr() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (dprQuery) {
      if (dprQuery.removeEventListener) dprQuery.removeEventListener('change', handleDprChange);
      else if (dprQuery.removeListener) dprQuery.removeListener(handleDprChange);
    }
    dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    if (dprQuery.addEventListener) dprQuery.addEventListener('change', handleDprChange);
    else if (dprQuery.addListener) dprQuery.addListener(handleDprChange);
  }

  /* ---------- pointer / wheel ---------- */

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (sim.drag || sim.pan) return;
    sim.fitOnSettle = false;
    const point = pointerPos(event);
    const hit = hitTest(point.x, point.y);

    if (hit) {
      const world = toWorld(point.x, point.y);
      sim.drag = {
        node: hit,
        pointerId: event.pointerId,
        offsetX: hit.x - world.x,
        offsetY: hit.y - world.y,
        startX: point.x,
        startY: point.y,
        moved: false,
      };
      // Pin while pressed so the layout cannot push the node out from under the pointer.
      hit.fx = hit.x;
      hit.fy = hit.y;
      hit.vx = 0;
      hit.vy = 0;
    } else {
      sim.pan = {
        pointerId: event.pointerId,
        startX: point.x,
        startY: point.y,
        tx: sim.view.tx,
        ty: sim.view.ty,
        moved: false,
      };
      sim.selectedId = null;
    }

    sim.hoveredId = null;
    cb().onTooltip?.(null);
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture is best effort */
    }
    updateCursor();
    requestDraw();
  }

  function onPointerMove(event) {
    const point = pointerPos(event);

    if (sim.drag && sim.drag.pointerId === event.pointerId) {
      const drag = sim.drag;
      const movedX = point.x - drag.startX;
      const movedY = point.y - drag.startY;
      if (!drag.moved) {
        if (Math.hypot(movedX, movedY) <= 5) return;
        drag.moved = true;
        sim.alpha = Math.max(sim.alpha, ALPHA_DRAG);
        ensureRaf();
      }
      const world = toWorld(point.x, point.y);
      drag.node.fx = world.x + drag.offsetX;
      drag.node.fy = world.y + drag.offsetY;
      drag.node.x = drag.node.fx;
      drag.node.y = drag.node.fy;
      sim.alpha = Math.max(sim.alpha, ALPHA_DRAG);
      ensureRaf();
      requestDraw();
      return;
    }

    if (sim.pan && sim.pan.pointerId === event.pointerId) {
      const pan = sim.pan;
      const dx = point.x - pan.startX;
      const dy = point.y - pan.startY;
      if (!pan.moved) {
        if (Math.hypot(dx, dy) <= 4) return;
        pan.moved = true;
      }
      sim.view.tx = pan.tx + dx;
      sim.view.ty = pan.ty + dy;
      sim.pendingFit = false;
      requestDraw();
      return;
    }

    // Hover is pointer-agnostic but meaningless for touch.
    if (event.pointerType === 'touch' || sim.drag || sim.pan) return;

    const hit = hitTest(point.x, point.y);
    const nextId = hit ? hit.id : null;
    if (nextId !== sim.hoveredId) {
      sim.hoveredId = nextId;
      cb().onTooltip?.(hit ? buildTooltip(hit) : null);
      updateCursor();
      requestDraw();
    }
  }

  function onPointerUp(event) {
    const point = pointerPos(event);

    if (sim.drag && sim.drag.pointerId === event.pointerId) {
      const drag = sim.drag;
      sim.drag = null;
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
      // Release the pin now that the drag is over.
      drag.node.fx = null;
      drag.node.fy = null;
      if (drag.moved) {
        drag.node.vx = 0;
        drag.node.vy = 0;
        updateCursor();
        const hit = hitTest(point.x, point.y);
        sim.hoveredId = hit ? hit.id : null;
        cb().onTooltip?.(hit ? buildTooltip(hit) : null);
        requestDraw();
        return;
      }

      // Plain click (movement stayed under the drag threshold).
      const node = drag.node;
      if (sim.mode === 'focus' && node.id !== sim.focusId) {
        cb().onDrill?.(node);
      } else {
        cb().onActivate?.(node);
      }
      updateCursor();
      return;
    }

    if (sim.pan && sim.pan.pointerId === event.pointerId) {
      sim.pan = null;
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
      updateCursor();
      const hit = hitTest(point.x, point.y);
      sim.hoveredId = hit ? hit.id : null;
      cb().onTooltip?.(hit ? buildTooltip(hit) : null);
      requestDraw();
    }
  }

  function onPointerCancel(event) {
    if (sim.drag && sim.drag.pointerId === event.pointerId) {
      sim.drag.node.fx = null;
      sim.drag.node.fy = null;
      sim.drag = null;
    }
    if (sim.pan && sim.pan.pointerId === event.pointerId) sim.pan = null;
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    sim.hoveredId = null;
    cb().onTooltip?.(null);
    updateCursor();
    requestDraw();
  }

  function onPointerLeave() {
    if (sim.drag || sim.pan) return;
    clearHover();
    requestDraw();
  }

  function onWheel(event) {
    event.preventDefault();
    const point = pointerPos(event);
    let delta = event.deltaY;
    if (event.deltaMode === 1) delta *= 16;
    else if (event.deltaMode === 2) delta *= 400;
    const factor = Math.exp(-delta * (event.ctrlKey ? 0.008 : 0.0016));
    const previous = sim.view.k;
    const next = clamp(previous * factor, MIN_ZOOM, MAX_ZOOM);
    if (next === previous) return;
    const world = toWorld(point.x, point.y);
    sim.view.k = next;
    sim.view.tx = point.x - sim.width / 2 - world.x * next;
    sim.view.ty = point.y - sim.height / 2 - world.y * next;
    sim.pendingFit = false;
    sim.fitOnSettle = false;
    sim.hoveredId = null;
    cb().onTooltip?.(null);
    updateCursor();
    requestDraw();
  }

  /* ---------- lifecycle ---------- */

  function destroy() {
    if (sim.destroyed) return;
    sim.destroyed = true;
    if (sim.raf != null) cancelAnimationFrame(sim.raf);
    if (sim.drawRaf != null) cancelAnimationFrame(sim.drawRaf);
    sim.raf = null;
    sim.drawRaf = null;
    resizeObserver?.disconnect();
    themeObserver?.disconnect();
    window.removeEventListener('resize', resize);
    if (dprQuery) {
      if (dprQuery.removeEventListener) dprQuery.removeEventListener('change', handleDprChange);
      else if (dprQuery.removeListener) dprQuery.removeListener(handleDprChange);
    }
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerCancel);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('wheel', onWheel);
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('resize', resize);

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(container);
  }
  if (typeof MutationObserver !== 'undefined' && document.documentElement) {
    themeObserver = new MutationObserver(() => refreshColors());
    themeObserver.observe(document.documentElement, { attributes: true });
  }
  watchDpr();
  resize();
  refreshColors();

  return {
    applyData,
    updateView,
    refreshColors,
    zoomBy,
    resetView,
    fitView: () => {
      sim.hoveredId = null;
      cb().onTooltip?.(null);
      updateCursor();
      fitView();
    },
    selectAndCenter,
    destroy,
  };
}

/* ==========================================================================
   View
   ========================================================================== */

export default function GraphView() {
  const { storeVersion, openNote, navigate, toast, themeFamily, loading, notes } = useWorkbench();

  const [graph, setGraph] = useState(null);
  const [fetching, setFetching] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  const [mode, setMode] = useState('global');
  const [focusId, setFocusId] = useState(null);
  const [depth, setDepth] = useState(2);
  const [kinds, setKinds] = useState(() => ({ ...DEFAULT_KINDS }));

  const [liveStats, setLiveStats] = useState(null);
  const [palette, setPalette] = useState(() => ({ ...FALLBACK_PALETTE }));
  const [tooltip, setTooltip] = useState(null);

  const [search, setSearch] = useState('');
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [listOpen, setListOpen] = useState(false);
  const [listQuery, setListQuery] = useState('');

  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const callbacksRef = useRef({});
  const graphRef = useRef(null);
  const hasLoadedRef = useRef(false);
  const searchInputRef = useRef(null);
  const themeRef = useRef(themeFamily);
  themeRef.current = themeFamily;

  const totalNodes = graph?.nodes?.length ?? 0;
  const totalEdges = graph?.edges?.length ?? 0;

  const fallbackStats = useMemo(() => {
    if (!graph) return null;
    const byKind = { note: 0, bookmark: 0, task: 0, tag: 0, folder: 0 };
    for (const node of graph.nodes || []) byKind[node.kind] = (byKind[node.kind] || 0) + 1;
    return {
      nodes: graph.nodes?.length || 0,
      edges: graph.edges?.length || 0,
      byKind,
      totalNodes: graph.nodes?.length || 0,
      totalEdges: graph.edges?.length || 0,
    };
  }, [graph]);

  const liveValid =
    !!liveStats && !!graph && liveStats.totalNodes === totalNodes && liveStats.totalEdges === totalEdges;
  const stats = liveValid ? liveStats : fallbackStats;
  const visibleNodes = stats?.nodes ?? 0;
  const visibleEdges = stats?.edges ?? 0;
  const isFiltered = !!stats && (visibleNodes !== totalNodes || visibleEdges !== totalEdges);

  const focusNode = useMemo(() => {
    if (mode !== 'focus' || !focusId || !graph) return null;
    return (graph.nodes || []).find((node) => node.id === focusId) || null;
  }, [mode, focusId, graph]);

  const anyKindsVisible = DRAW_KINDS.some((kind) => kinds[kind] !== false);

  const suggestions = useMemo(() => {
    const all = graph?.nodes || [];
    const query = search.trim().toLowerCase();
    const filtered = query
      ? all.filter((node) => String(node.label || '').toLowerCase().includes(query))
      : [...all];
    filtered.sort((a, b) => {
      if (query) {
        const aLabel = String(a.label || '').toLowerCase();
        const bLabel = String(b.label || '').toLowerCase();
        const aPrefix = aLabel.startsWith(query) ? 0 : 1;
        const bPrefix = bLabel.startsWith(query) ? 0 : 1;
        if (aPrefix !== bPrefix) return aPrefix - bPrefix;
      }
      return (
        (b.degree || 0) - (a.degree || 0) ||
        String(a.label || '').localeCompare(String(b.label || ''), 'zh-CN')
      );
    });
    return filtered.slice(0, 8);
  }, [graph, search]);

  const listNodes = useMemo(() => {
    const query = listQuery.trim().toLowerCase();
    const base = graph?.nodes || [];
    const filtered = query
      ? base.filter((node) => {
          const haystack = [node.label, KIND_LABEL[node.kind], node.kind, node.meta?.tag, node.meta?.url, node.meta?.series]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(query);
        })
      : base;
    return [...filtered].sort(
      (a, b) =>
        (b.degree || 0) - (a.degree || 0) ||
        String(a.label || '').localeCompare(String(b.label || ''), 'zh-CN'),
    );
  }, [graph, listQuery]);

  function handleActivate(node) {
    if (!node) return;
    const kind = node.kind;
    const rawId = String(node.id || '');
    const stripped = rawId.startsWith(`${kind}:`) ? rawId.slice(kind.length + 1) : rawId;
    const meta = node.meta || {};

    if (kind === 'note') {
      openNote(meta.noteId || stripped);
      return;
    }
    if (kind === 'bookmark') {
      if (!meta.url) {
        toast?.error?.('该收藏缺少链接地址');
        return;
      }
      window.open(meta.url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (kind === 'task') {
      navigate('tasks', { taskId: meta.taskId || stripped });
      return;
    }
    if (kind === 'tag') {
      const tag = meta.tag || String(node.label || '').replace(/^#/, '') || stripped;
      navigate('notes', { search: `#${tag}` });
      return;
    }
    if (kind === 'folder') {
      navigate('notes', { folderId: meta.folderId || stripped });
    }
  }

  // Latest callbacks for the long-lived canvas engine (updated every render).
  callbacksRef.current = {
    getThemeFamily: () => themeRef.current,
    onStats: (value) => setLiveStats(value),
    onColors: (value) => setPalette(value),
    onTooltip: (value) => setTooltip(value),
    onActivate: (node) => handleActivate(node),
    onDrill: (node) => setFocusId(node.id),
  };

  /* ---------- engine lifecycle ---------- */

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return undefined;
    const engine = createGraphEngine({ canvas, container, callbacksRef });
    if (!engine) return undefined;
    engineRef.current = engine;
    if (graphRef.current) engine.applyData(graphRef.current);
    return () => {
      engine.destroy();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, []);

  /* ---------- data loading ---------- */

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const hasExisting = hasLoadedRef.current;
    if (hasExisting) setRefreshing(true);
    else setFetching(true);

    (async () => {
      try {
        const response = await apiGetCached(GRAPH_URL, { signal: controller.signal });
        const payload =
          response?.data && Array.isArray(response.data.nodes)
            ? response.data
            : response?.data?.data && Array.isArray(response.data.data.nodes)
              ? response.data.data
              : null;
        if (!payload) throw new Error('图谱数据格式异常');
        if (cancelled) return;
        graphRef.current = payload;
        hasLoadedRef.current = true;
        setGraph(payload);
        setLoadError('');
        engineRef.current?.applyData(payload);
      } catch (error) {
        if (cancelled || error?.name === 'AbortError') return;
        if (!hasLoadedRef.current) setLoadError(error?.message || '加载知识图谱失败');
        else toast?.error?.('知识图谱同步失败，已保留当前布局');
      } finally {
        if (!cancelled) {
          setFetching(false);
          setRefreshing(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
    // `toast` comes straight from sonner and is stable.
  }, [storeVersion, reloadNonce, toast]);

  /* ---------- keep engine view config in sync ---------- */

  useEffect(() => {
    engineRef.current?.updateView({ mode, focusId, depth, kinds });
  }, [mode, focusId, depth, kinds]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => engineRef.current?.refreshColors());
    return () => cancelAnimationFrame(raf);
  }, [themeFamily]);

  useEffect(() => {
    if (mode !== 'focus' || !graph) return;
    const nodes = graph.nodes || [];
    if (focusId && nodes.some((node) => node.id === focusId)) return;
    const next = pickDefaultFocus(nodes, kinds);
    if (next !== focusId) setFocusId(next);
  }, [graph, mode, focusId, kinds]);

  /* ---------- handlers ---------- */

  function handleZoom(factor) {
    engineRef.current?.zoomBy(factor);
  }

  function handleResetView() {
    engineRef.current?.resetView();
  }

  function handleFitView() {
    engineRef.current?.fitView();
  }

  function toggleKind(kind) {
    setKinds((previous) => ({ ...previous, [kind]: !previous[kind] }));
  }

  function showAllKinds() {
    setKinds({ ...DEFAULT_KINDS });
  }

  function retry() {
    setReloadNonce((value) => value + 1);
  }

  function handlePickNode(node) {
    if (!node) return;
    if (mode === 'focus') {
      setFocusId(node.id);
    } else {
      setKinds((previous) => (previous[node.kind] === false ? { ...previous, [node.kind]: true } : previous));
      engineRef.current?.selectAndCenter(node.id);
    }
    setSearch('');
    setSuggestOpen(false);
    setActiveIdx(-1);
    searchInputRef.current?.blur();
  }

  function clearSearch() {
    setSearch('');
    setActiveIdx(-1);
    setSuggestOpen(true);
    searchInputRef.current?.focus();
  }

  function handleSearchKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!suggestOpen) setSuggestOpen(true);
      setActiveIdx((index) => Math.min(suggestions.length - 1, index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIdx((index) => Math.max(0, index - 1));
    } else if (event.key === 'Enter') {
      if (suggestions.length) {
        event.preventDefault();
        const index = activeIdx >= 0 && activeIdx < suggestions.length ? activeIdx : 0;
        handlePickNode(suggestions[index]);
      }
    } else if (event.key === 'Escape') {
      setSuggestOpen(false);
      setActiveIdx(-1);
      event.stopPropagation();
    }
  }

  function handleCanvasKeyDown(event) {
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      handleZoom(1.2);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      handleZoom(1 / 1.2);
    } else if (event.key === '0') {
      event.preventDefault();
      handleResetView();
    } else if (event.key === 'f' || event.key === 'F') {
      event.preventDefault();
      handleFitView();
    }
  }

  function openFromList(node) {
    setListOpen(false);
    handleActivate(node);
  }

  function focusFromList(node) {
    setFocusId(node.id);
    setListOpen(false);
  }

  /* ---------- a11y strings ---------- */

  const kindCounts = KINDS.map(({ kind, label }) => `${label} ${stats?.byKind?.[kind] ?? 0}`).join('、');
  const canvasLabel = graph
    ? `知识图谱画布。${mode === 'focus' ? '焦点雷达视图' : '全局力导向视图'}，当前显示 ${visibleNodes} 个节点、${visibleEdges} 条连线（${kindCounts}）。拖动节点或空白处可移动，滚轮缩放；键盘用户可使用上方搜索或打开列表视图访问节点。`
    : '知识图谱画布，正在加载数据。';
  const liveSummary = graph
    ? `${mode === 'focus' ? '焦点雷达视图' : '全局力导向视图'}：显示 ${visibleNodes} 个节点、${visibleEdges} 条连线。${
        focusNode ? `当前焦点为 ${focusNode.label}。` : ''
      }`
    : loadError
      ? `知识图谱加载失败：${loadError}`
      : '正在加载知识图谱。';

  /* ---------- render ---------- */

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="sr-only" role="status" aria-live="polite">
        {liveSummary}
      </div>

      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 border-b border-border/60 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Segmented
            value={mode}
            onChange={setMode}
            size="sm"
            ariaLabel="图谱模式"
            options={[
              {
                value: 'global',
                title: '全局力导向：显示全部节点',
                icon: <Network size={13} />,
                label: (
                  <>
                    <span className="sm:hidden">全局</span>
                    <span className="hidden sm:inline">全局力导向</span>
                  </>
                ),
              },
              {
                value: 'focus',
                title: '1° / 2° 焦点雷达：只看焦点节点的邻域',
                icon: <Radar size={13} />,
                label: (
                  <>
                    <span className="sm:hidden">焦点</span>
                    <span className="hidden sm:inline">焦点雷达</span>
                  </>
                ),
              },
            ]}
          />
          {mode === 'focus' ? (
            <Segmented
              value={String(depth)}
              onChange={(value) => setDepth(value === '1' ? 1 : 2)}
              size="sm"
              ariaLabel="焦点邻域层级"
              options={[
                { value: '1', label: '1°', title: '只看直接邻居' },
                { value: '2', label: '2°', title: '邻居及其邻居' },
              ]}
            />
          ) : null}
        </div>

        {mode === 'focus' ? (
          <div className="flex min-w-0 items-center gap-1.5">
            {focusNode ? (
              <span
                className="inline-flex min-w-0 max-w-[128px] items-center gap-1.5 rounded-full border border-brand/25 bg-brand/10 px-2 py-1 text-[11px] font-medium text-foreground sm:max-w-[220px]"
                title={`当前焦点：${focusNode.label}`}
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ background: palette[focusNode.kind] || 'var(--brand)' }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate">{focusNode.label}</span>
              </span>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setMode('global')}
              title="返回全局力导向视图"
              aria-label="返回全局视图"
            >
              <ArrowLeft size={13} />
              返回全局
            </Button>
          </div>
        ) : null}

        <div className="relative order-last w-full min-w-0 sm:order-none sm:w-[214px] sm:flex-1 sm:max-w-[260px]">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            ref={searchInputRef}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setActiveIdx(-1);
              setSuggestOpen(true);
            }}
            onFocus={() => setSuggestOpen(true)}
            onBlur={() => {
              window.setTimeout(() => setSuggestOpen(false), 130);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder={mode === 'focus' ? '搜索焦点节点…' : '搜索并定位节点…'}
            aria-label={mode === 'focus' ? '搜索焦点节点' : '搜索并定位节点'}
            role="combobox"
            aria-expanded={suggestOpen}
            aria-controls="graph-node-suggestions"
            aria-autocomplete="list"
            aria-activedescendant={activeIdx >= 0 ? `graph-node-suggestion-${activeIdx}` : undefined}
            autoComplete="off"
            spellCheck={false}
            className="h-8 pr-8 text-xs"
            style={{ paddingLeft: 30 }}
          />
          {search ? (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={clearSearch}
              aria-label="清空搜索"
              className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X size={12} />
            </button>
          ) : null}
          {suggestOpen ? (
            <div
              id="graph-node-suggestions"
              role="listbox"
              aria-label="节点建议"
              className="absolute inset-x-0 top-[calc(100%+6px)] z-40 overflow-hidden rounded-xl border border-border bg-[var(--surface-elevated)] p-1 shadow-[0_24px_60px_-22px_var(--shadow-color)]"
            >
              {suggestions.length ? (
                suggestions.map((node, index) => (
                  <button
                    key={node.id}
                    id={`graph-node-suggestion-${index}`}
                    type="button"
                    role="option"
                    aria-selected={index === activeIdx}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIdx(index)}
                    onClick={() => handlePickNode(node)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors',
                      index === activeIdx
                        ? 'bg-brand/12 text-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: palette[node.kind] || 'var(--brand)' }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{node.label || '（无标题）'}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground/70">
                      {KIND_LABEL[node.kind] || node.kind}
                    </span>
                  </button>
                ))
              ) : (
                <div className="px-2.5 py-2 text-[11.5px] text-muted-foreground">没有匹配的节点</div>
              )}
            </div>
          ) : null}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <div className="inline-flex items-center gap-0.5 rounded-[10px] border border-border bg-card/50 p-0.5">
            <IconButton
              size="icon-sm"
              onClick={() => handleZoom(0.82)}
              aria-label="缩小图谱"
              title="缩小（-）"
            >
              <Minus size={14} />
            </IconButton>
            <IconButton
              size="icon-sm"
              onClick={() => handleZoom(1.22)}
              aria-label="放大图谱"
              title="放大（+）"
            >
              <Plus size={14} />
            </IconButton>
            <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
            <IconButton
              size="icon-sm"
              onClick={handleResetView}
              aria-label="重置视图"
              title="重置视图（0）"
            >
              <RotateCcw size={13} />
            </IconButton>
            <IconButton
              size="icon-sm"
              onClick={handleFitView}
              aria-label="适应画布"
              title="适应画布（F）"
            >
              <Maximize size={13} />
            </IconButton>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="px-2.5"
            onClick={() => setListOpen(true)}
            aria-label="打开节点列表视图"
            title="列表视图：键盘可访问的节点清单"
          >
            <ListTree size={14} />
            <span className="hidden sm:inline">列表</span>
          </Button>
        </div>
      </div>

      {/* Canvas */}
      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          className="orbit-canvas absolute inset-0 h-full w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand focus-visible:[outline-offset:-2px]"
          role="img"
          tabIndex={0}
          aria-label={canvasLabel}
          onKeyDown={handleCanvasKeyDown}
        />

        {mode === 'focus' && focusNode ? (
          <div className="pointer-events-none absolute left-3 top-3 hidden max-w-[320px] items-center gap-1.5 rounded-full border border-border/70 bg-card/80 px-2.5 py-1 text-[10.5px] text-muted-foreground backdrop-blur sm:inline-flex">
            <Radar size={11} className="shrink-0 text-brand" />
            <span className="truncate">焦点雷达 · {depth}° 邻域 · 点击邻居继续深入，点击中心打开</span>
          </div>
        ) : null}

        {tooltip ? (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-20 rounded-xl border border-border bg-[var(--surface-elevated)] px-3 py-2 shadow-[0_18px_50px_-18px_var(--shadow-color)]"
            style={{ left: tooltip.x, top: tooltip.y, width: tooltip.maxWidth }}
          >
            <div className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ background: palette[tooltip.kind] || 'var(--brand)' }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-foreground">
                {tooltip.label || '（无标题）'}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-muted-foreground">
              <span>{KIND_LABEL[tooltip.kind] || tooltip.kind}</span>
              <span className="opacity-40">·</span>
              <span>{tooltip.degree} 条连接</span>
            </div>
            {tooltip.hint ? (
              <div className="mt-1 line-clamp-2 break-all text-[11px] leading-relaxed text-muted-foreground">
                {tooltip.hint}
              </div>
            ) : null}
            <div className="mt-1.5 text-[10px] text-muted-foreground/80">{tooltip.actionHint}</div>
          </div>
        ) : null}

        {!graph && (fetching || loading) ? (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-background/50 px-4 backdrop-blur-[2px]">
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-card/85 px-4 py-2.5 text-xs text-muted-foreground shadow-[0_20px_60px_-24px_var(--shadow-color)]">
              <Spinner size={14} />
              正在构建知识图谱…
            </div>
          </div>
        ) : null}

        {!graph && !fetching && !loading && loadError ? (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-4">
            <div className="orbit-card flex w-full max-w-sm flex-col items-center gap-2.5 px-6 py-6 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10 text-destructive">
                <AlertTriangle size={18} />
              </div>
              <div className="text-[13.5px] font-semibold text-foreground">无法加载知识图谱</div>
              <p className="max-w-[260px] break-words text-[11.5px] leading-relaxed text-muted-foreground">
                {loadError}
              </p>
              <Button variant="primary" size="sm" onClick={retry} className="mt-1">
                <RefreshCw size={13} />
                重试
              </Button>
            </div>
          </div>
        ) : null}

        {graph && totalNodes === 0 && !fetching ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-4">
            <EmptyState
              icon={<Network size={18} />}
              title="知识图谱还是空的"
              description={
                notes.length
                  ? '为笔记添加标签或双链、把书签和待办关联起来，节点与连线会自动出现在这里。'
                  : '先写几篇笔记并添加标签或双链，你的知识网络会在这里生长。'
              }
              action={
                <Button size="sm" variant="outline" onClick={retry}>
                  <RefreshCw size={13} />
                  刷新
                </Button>
              }
            />
          </div>
        ) : null}

        {graph && totalNodes > 0 && visibleNodes === 0 && !fetching ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-4">
            <EmptyState
              icon={<Radar size={18} />}
              title={anyKindsVisible ? '当前范围内没有可显示的节点' : '所有节点类型都已隐藏'}
              description={
                anyKindsVisible
                  ? '试试在工具栏搜索节点，或切换回全局视图。'
                  : '点击下方图例重新显示节点类型，画布即可恢复。'
              }
              action={
                anyKindsVisible ? (
                  <Button size="sm" variant="outline" onClick={() => setMode('global')}>
                    返回全局视图
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={showAllKinds}>
                    <RotateCcw size={13} />
                    显示全部类型
                  </Button>
                )
              }
            />
          </div>
        ) : null}
      </div>

      {/* Footer: stats + legend */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border/60 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
          <span className="inline-flex items-center gap-1.5">
            <Network size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="font-medium tabular-nums text-foreground">{visibleNodes} 节点</span>
            <span className="text-muted-foreground/50">·</span>
            <span className="font-medium tabular-nums text-foreground">{visibleEdges} 连线</span>
          </span>
          {isFiltered ? (
            <span className="text-[10.5px] text-muted-foreground/75">
              全库 {totalNodes} 节点 · {totalEdges} 连线
            </span>
          ) : null}
          {refreshing ? (
            <span className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
              <Loader2 size={11} className="animate-spin-slow" aria-hidden="true" />
              同步中
            </span>
          ) : null}
        </div>
        <div className="ml-auto flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label="节点类型可见性">
          {KINDS.map(({ kind, label }) => {
            const on = kinds[kind] !== false;
            const totalOfKind = fallbackStats?.byKind?.[kind] ?? 0;
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={on}
                title={`${on ? '隐藏' : '显示'}${label}节点（全库 ${totalOfKind} 个）`}
                onClick={() => toggleKind(kind)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2 py-[3px] text-[10.5px] font-medium transition-colors',
                  on
                    ? 'border-border/70 bg-card/50 text-foreground hover:bg-muted'
                    : 'border-transparent text-muted-foreground/45 hover:bg-muted hover:text-muted-foreground',
                )}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: palette[kind], opacity: on ? 1 : 0.35 }}
                  aria-hidden="true"
                />
                <span className={cn(!on && 'line-through')}>{label}</span>
                <span className="tabular-nums opacity-60">{stats?.byKind?.[kind] ?? 0}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Keyboard-accessible node list */}
      <Drawer
        open={listOpen}
        onClose={() => setListOpen(false)}
        title="图谱节点"
        description={`共 ${totalNodes} 个节点${mode === 'focus' ? ' · 点击打开目标，或设为焦点' : ' · 点击直接打开目标'}`}
        width={440}
      >
        <div className="space-y-3">
          <div className="relative">
            <Search
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={listQuery}
              onChange={(event) => setListQuery(event.target.value)}
              placeholder="搜索节点标题、类型或链接…"
              aria-label="搜索节点列表"
              className="h-9 text-[12.5px]"
              style={{ paddingLeft: 30 }}
            />
          </div>
          {listNodes.length === 0 ? (
            <EmptyState
              compact
              icon={<Search size={16} />}
              title="没有匹配的节点"
              description="换个关键词试试。"
            />
          ) : (
            <>
              <div className="space-y-0.5">
                {listNodes.slice(0, LIST_LIMIT).map((node) => (
                  <div
                    key={node.id}
                    className="flex items-center gap-1 rounded-xl px-1 transition-colors hover:bg-muted/60"
                  >
                    <button
                      type="button"
                      onClick={() => openFromList(node)}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left"
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ background: palette[node.kind] || 'var(--brand)' }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] text-foreground">
                          {node.label || '（无标题）'}
                        </span>
                        <span className="mt-0.5 block truncate text-[10.5px] text-muted-foreground">
                          {KIND_LABEL[node.kind] || node.kind} · {node.degree ?? 0} 条连接
                        </span>
                      </span>
                      <ChevronRight size={13} className="shrink-0 text-muted-foreground/50" aria-hidden="true" />
                    </button>
                    {mode === 'focus' ? (
                      <IconButton
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`将「${node.label || '节点'}」设为焦点`}
                        title="设为焦点"
                        onClick={() => focusFromList(node)}
                      >
                        <FocusIcon size={14} />
                      </IconButton>
                    ) : null}
                  </div>
                ))}
              </div>
              {listNodes.length > LIST_LIMIT ? (
                <p className="px-1 text-[10.5px] leading-relaxed text-muted-foreground">
                  共 {listNodes.length} 个节点，仅显示前 {LIST_LIMIT} 个，输入关键词可缩小范围。
                </p>
              ) : null}
            </>
          )}
        </div>
      </Drawer>
    </div>
  );
}
