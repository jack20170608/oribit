'use client';

import { cn } from '@/lib/utils.js';

/**
 * Curated Linear / Raycast / Craft satin ink-jewel tokens.
 * Backed by CSS variables in app/globals.css so dark themes get luminous satin
 * hues and light themes automatically switch to deeper editorial jewel inks.
 */
export const ICON_TONES = {
  inherit: { color: 'currentColor' },
  brand: { color: 'var(--brand)' },
  orange: { color: 'var(--tone-orange)' },
  blue: { color: 'var(--tone-blue)' },
  emerald: { color: 'var(--tone-emerald)' },
  violet: { color: 'var(--tone-violet)' },
  amber: { color: 'var(--tone-amber)' },
  cyan: { color: 'var(--tone-cyan)' },
  rose: { color: 'var(--tone-rose)' },
  fuchsia: { color: 'var(--tone-fuchsia)' },
  teal: { color: 'var(--tone-teal)' },
  indigo: { color: 'var(--tone-indigo)' },
  pink: { color: 'var(--tone-pink)' },
  slate: { color: 'var(--tone-slate)' },
};

/**
 * Bespoke 20x20 Phosphor/Linear-inspired Duotone SVG icons.
 * Two sculptural depth layers: a translucent 18% fill + a crisp 1.6px stroke.
 */
function Svg({ size, strokeWidth = 1.65, children }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

const DUOTONE_GLYPHS = {
  focus: ({ size }) => (
    <Svg size={size}>
      <path d="M11.2 2.4 4.4 11h4.8l-.6 6.6L15.6 9h-4.8l.4-6.6Z" fill="currentColor" fillOpacity="0.2" />
    </Svg>
  ),
  notes: ({ size }) => (
    <Svg size={size}>
      <path d="M5 3.2h6.8l3.7 3.7v9.9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4.2a1 1 0 0 1 1-1Z" fill="currentColor" fillOpacity="0.16" />
      <path d="M11.5 3.2v3.9h3.9" />
      <path d="M7.2 10.4h5.6M7.2 13.5h3.8" />
    </Svg>
  ),
  tasks: ({ size }) => (
    <Svg size={size}>
      <rect x="3.2" y="3.2" width="13.6" height="13.6" rx="3.4" fill="currentColor" fillOpacity="0.16" />
      <path d="m7 10.3 2.1 2.1 4.1-4.5" strokeWidth="1.8" />
    </Svg>
  ),
  bookmarks: ({ size }) => (
    <Svg size={size}>
      <path d="M5.4 3.4h9.2a1 1 0 0 1 1 1v12.5l-5.6-3.4-5.6 3.4V4.4a1 1 0 0 1 1-1Z" fill="currentColor" fillOpacity="0.18" />
      <path d="M8 7.2h4" strokeOpacity="0.8" />
    </Svg>
  ),
  stickies: ({ size }) => (
    <Svg size={size}>
      <path d="M4.2 3.2h11.6a1 1 0 0 1 1 1v7.6l-4.6 4.6H4.2a1 1 0 0 1-1-1V4.2a1 1 0 0 1 1-1Z" fill="currentColor" fillOpacity="0.17" />
      <path d="M12.2 16.4v-3.6a1 1 0 0 1 1-1h3.6" />
      <path d="M6.8 7.6h6.4M6.8 10.7h3.6" strokeOpacity="0.85" />
    </Svg>
  ),
  graph: ({ size }) => (
    <Svg size={size}>
      <path d="m6.4 9.1 6.7-3.4M6.5 11l6.6 3.3" strokeOpacity="0.72" />
      <circle cx="4.8" cy="10" r="2.2" fill="currentColor" fillOpacity="0.22" />
      <circle cx="15" cy="4.8" r="2.2" fill="currentColor" fillOpacity="0.22" />
      <circle cx="15" cy="15.2" r="2.2" fill="currentColor" fillOpacity="0.22" />
    </Svg>
  ),
  contacts: ({ size }) => (
    <Svg size={size}>
      <circle cx="8.3" cy="7.2" r="2.8" fill="currentColor" fillOpacity="0.2" />
      <path d="M3.4 16.2c.4-2.6 2.3-4.2 4.9-4.2s4.5 1.6 4.9 4.2" fill="currentColor" fillOpacity="0.14" />
      <path d="M13.3 5.2a2.2 2.2 0 0 1 0 4.2M14.4 12.2c1.4.4 2.3 1.6 2.6 3.4" strokeOpacity="0.78" />
    </Svg>
  ),
  assets: ({ size }) => (
    <Svg size={size}>
      <rect x="2.8" y="3.8" width="14.4" height="12.4" rx="2.6" fill="currentColor" fillOpacity="0.15" />
      <circle cx="7.4" cy="7.8" r="1.35" fill="currentColor" stroke="none" />
      <path d="m4.2 14.4 3.8-3.8a1 1 0 0 1 1.4 0l1.9 1.9 2-2a1 1 0 0 1 1.4 0l2.1 2.2" />
    </Svg>
  ),
  insights: ({ size }) => (
    <Svg size={size}>
      <rect x="3.2" y="10.4" width="3.2" height="6.4" rx="1" fill="currentColor" fillOpacity="0.16" />
      <rect x="8.4" y="6.8" width="3.2" height="10" rx="1" fill="currentColor" fillOpacity="0.22" />
      <rect x="13.6" y="3.4" width="3.2" height="13.4" rx="1" fill="currentColor" fillOpacity="0.28" />
    </Svg>
  ),
  settings: ({ size }) => (
    <Svg size={size}>
      <path d="M10 2.6 16.4 6.3v7.4L10 17.4l-6.4-3.7V6.3L10 2.6Z" fill="currentColor" fillOpacity="0.16" />
      <circle cx="10" cy="10" r="2.6" fill="currentColor" fillOpacity="0.22" />
    </Svg>
  ),
  garden: ({ size }) => (
    <Svg size={size}>
      <path
        d="M9.4 2.8 11 7.6l4.8 1.6-4.8 1.6-1.6 4.8-1.6-4.8L3 9.2l4.8-1.6 1.6-4.8Z"
        fill="currentColor"
        fillOpacity="0.22"
      />
      <path d="M15.6 13.4v3.2M14 15h3.2" strokeWidth="1.5" />
    </Svg>
  ),
  folder: ({ size }) => (
    <Svg size={size}>
      <path
        d="M2.8 5.6a1.5 1.5 0 0 1 1.5-1.5h3.6l1.7 1.8h6.1a1.5 1.5 0 0 1 1.5 1.5v7.4a1.6 1.6 0 0 1-1.6 1.6H4.4a1.6 1.6 0 0 1-1.6-1.6V5.6Z"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <path d="M3 8.4h14" strokeOpacity="0.55" />
    </Svg>
  ),
  daily: ({ size }) => (
    <Svg size={size}>
      <rect x="3.2" y="4.2" width="13.6" height="12.6" rx="2.4" fill="currentColor" fillOpacity="0.14" />
      <path d="M3.2 8.2h13.6" />
      <path d="M6.8 2.6v2.8M13.2 2.6v2.8" />
      <circle cx="10" cy="12.4" r="1.4" fill="currentColor" stroke="none" />
    </Svg>
  ),
  clip: ({ size }) => (
    <Svg size={size}>
      <path d="M5.4 3.4h9.2a1 1 0 0 1 1 1v12.4l-5.6-3.2-5.6 3.2V4.4a1 1 0 0 1 1-1Z" fill="currentColor" fillOpacity="0.18" />
      <path d="M10 6.8v3.6M8.2 8.6h3.6" />
    </Svg>
  ),
  appearance: ({ size }) => (
    <Svg size={size}>
      <path
        d="M10 3a7 7 0 1 0 0 14h.8a1.9 1.9 0 0 0 1.3-3.2 1.7 1.7 0 0 1 1.2-2.9h1.6A2.1 2.1 0 0 0 17 8.8 6.8 6.8 0 0 0 10 3Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <circle cx="7.1" cy="8.2" r="0.95" fill="currentColor" stroke="none" />
      <circle cx="10.2" cy="6.5" r="0.95" fill="currentColor" stroke="none" />
      <circle cx="13.1" cy="8.2" r="0.95" fill="currentColor" stroke="none" />
    </Svg>
  ),
  storage: ({ size }) => (
    <Svg size={size}>
      <ellipse cx="10" cy="5.5" rx="6.2" ry="2.4" fill="currentColor" fillOpacity="0.22" />
      <path d="M3.8 5.5v9c0 1.3 2.8 2.4 6.2 2.4s6.2-1.1 6.2-2.4v-9" fill="currentColor" fillOpacity="0.1" />
      <path d="M3.8 10c0 1.3 2.8 2.4 6.2 2.4s6.2-1.1 6.2-2.4" />
    </Svg>
  ),
  editor: ({ size }) => (
    <Svg size={size}>
      <path d="M3.4 6.4h13.2M3.4 13.6h13.2" strokeOpacity="0.7" />
      <circle cx="7.4" cy="6.4" r="2.1" fill="currentColor" fillOpacity="0.24" />
      <circle cx="12.6" cy="13.6" r="2.1" fill="currentColor" fillOpacity="0.24" />
    </Svg>
  ),
  maintenance: ({ size }) => (
    <Svg size={size}>
      <path d="M10 2.8 16 5.2v4.6c0 3.5-2.4 6.2-6 7.4-3.6-1.2-6-3.9-6-7.4V5.2L10 2.8Z" fill="currentColor" fillOpacity="0.16" />
      <path d="m7.5 10.1 1.7 1.7 3.4-3.6" />
    </Svg>
  ),
  disk: ({ size }) => (
    <Svg size={size}>
      <rect x="3" y="4.2" width="14" height="11.6" rx="2.4" fill="currentColor" fillOpacity="0.15" />
      <path d="M3.2 11.4h13.6" />
      <circle cx="13.8" cy="13.6" r="0.9" fill="currentColor" stroke="none" />
    </Svg>
  ),
  public: ({ size }) => (
    <Svg size={size}>
      <circle cx="10" cy="10" r="6.8" fill="currentColor" fillOpacity="0.14" />
      <ellipse cx="10" cy="10" rx="3.1" ry="6.8" />
      <path d="M3.4 10h13.2" />
    </Svg>
  ),
  done: ({ size }) => (
    <Svg size={size}>
      <circle cx="10" cy="10" r="6.8" fill="currentColor" fillOpacity="0.18" />
      <path d="m7.1 10.2 2 2 3.8-4.2" strokeWidth="1.75" />
    </Svg>
  ),
  zip: ({ size }) => (
    <Svg size={size}>
      <rect x="3.2" y="4.2" width="13.6" height="12.2" rx="2.2" fill="currentColor" fillOpacity="0.15" />
      <path d="M3.2 8h13.6M8.4 11.5h3.2" />
    </Svg>
  ),
  json: ({ size }) => (
    <Svg size={size}>
      <path d="M5 3.2h6.8l3.7 3.7v9.9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4.2a1 1 0 0 1 1-1Z" fill="currentColor" fillOpacity="0.15" />
      <path d="M8.1 9.6 6.8 11l1.3 1.4M11.9 9.6l1.3 1.4-1.3 1.4" />
    </Svg>
  ),
};

export const MODULE_ICON_SPEC = {
  focus: { glyph: 'focus', tone: 'orange' },
  dashboard: { glyph: 'focus', tone: 'orange' },
  notes: { glyph: 'notes', tone: 'blue' },
  tasks: { glyph: 'tasks', tone: 'emerald' },
  bookmarks: { glyph: 'bookmarks', tone: 'violet' },
  stickies: { glyph: 'stickies', tone: 'amber' },
  graph: { glyph: 'graph', tone: 'cyan' },
  contacts: { glyph: 'contacts', tone: 'rose' },
  assets: { glyph: 'assets', tone: 'fuchsia' },
  insights: { glyph: 'insights', tone: 'teal' },
  settings: { glyph: 'settings', tone: 'indigo' },
  garden: { glyph: 'garden', tone: 'pink' },
  daily: { glyph: 'daily', tone: 'rose' },
  clip: { glyph: 'clip', tone: 'cyan' },
  appearance: { glyph: 'appearance', tone: 'pink' },
  storage: { glyph: 'storage', tone: 'blue' },
  editor: { glyph: 'editor', tone: 'emerald' },
  maintenance: { glyph: 'maintenance', tone: 'amber' },
  folder: { glyph: 'folder', tone: 'blue' },
  disk: { glyph: 'disk', tone: 'slate' },
  public: { glyph: 'public', tone: 'teal' },
  done: { glyph: 'done', tone: 'emerald' },
  zip: { glyph: 'zip', tone: 'blue' },
  json: { glyph: 'json', tone: 'amber' },
};

const PLAIN_SIZE = {
  xs: { box: 'h-[18px] w-[18px]', icon: 15 },
  sm: { box: 'h-[20px] w-[20px]', icon: 17 },
  md: { box: 'h-[22px] w-[22px]', icon: 19 },
  lg: { box: 'h-[24px] w-[24px]', icon: 21 },
};

const GLASS_SIZE = {
  xs: { box: 'h-[22px] w-[22px] rounded-[6px]', icon: 13 },
  sm: { box: 'h-[26px] w-[26px] rounded-[7px]', icon: 15 },
  md: { box: 'h-[28px] w-[28px] rounded-[8px]', icon: 16 },
  lg: { box: 'h-[34px] w-[34px] rounded-[9px]', icon: 18 },
};

export const FOLDER_PALETTE = ['blue', 'violet', 'emerald', 'amber', 'rose', 'cyan', 'indigo', 'teal'];

export function pickFolderTone(seed = '', index = 0) {
  let hash = index;
  const text = String(seed || '');
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return FOLDER_PALETTE[hash % FOLDER_PALETTE.length];
}

export function VibrantIcon({
  icon: Icon,
  glyph,
  tone,
  size = 'sm',
  variant,
  className,
}) {
  // Restrained editorial hierarchy (inspired by Warm Paper / Linear):
  // - `plain` (xs/sm default): quiet monochrome duotone inheriting currentColor
  //   so only the active item illuminates in the brand accent.
  // - `glass` (md/lg default): subtle tinted-glass well using the unified brand
  //   accent unless an explicit semantic `tone` is passed (e.g. folder cards).
  const mode = variant || (size === 'md' || size === 'lg' ? 'glass' : 'plain');
  const resolvedTone = tone || (mode === 'glass' ? 'brand' : 'inherit');
  const palette = ICON_TONES[resolvedTone] || ICON_TONES.brand;
  const dims = (mode === 'glass' ? GLASS_SIZE[size] : PLAIN_SIZE[size]) || PLAIN_SIZE.sm;
  const CustomGlyph = glyph ? DUOTONE_GLYPHS[glyph] : null;

  return (
    <span
      aria-hidden="true"
      className={cn(
        'orbit-app-icon relative inline-flex shrink-0 items-center justify-center select-none',
        mode === 'glass' ? 'orbit-icon-glass' : 'orbit-icon-plain',
        dims.box,
        className,
      )}
      style={{ '--icon-tone': palette.color }}
    >
      {CustomGlyph ? (
        <CustomGlyph size={dims.icon} />
      ) : Icon ? (
        <Icon size={dims.icon} strokeWidth={1.75} />
      ) : null}
    </span>
  );
}

export function ModuleIcon({ id, size = 'sm', icon, tone, variant, colored = false, className }) {
  const spec = MODULE_ICON_SPEC[id] || MODULE_ICON_SPEC.focus;
  return (
    <VibrantIcon
      glyph={icon ? undefined : spec.glyph}
      icon={icon}
      tone={tone || (colored ? spec.tone : undefined)}
      size={size}
      variant={variant}
      className={className}
    />
  );
}
