export const THEMES = [
  {
    id: 'linear-dark',
    name: 'Linear Dark',
    family: 'dark',
    hint: '默认 · 经典暗黑',
    palette: { bg: '#08090a', surface: '#0e1013', card: '#121417', brand: '#5e6ad2', fg: '#f0f1f3'},
  },
  {
    id: 'linear-midnight',
    name: 'Linear Midnight',
    family: 'dark',
    hint: '午夜星蓝',
    palette: { bg: '#090b10', surface: '#0d1018', card: '#121621', brand: '#6e7bf2', fg: '#e8ebf5'},
  },
  {
    id: 'linear-graphite',
    name: 'Linear Graphite',
    family: 'dark',
    hint: '精密石墨',
    palette: { bg: '#0a0a0b', surface: '#101012', card: '#151517', brand: '#5b667a', fg: '#ececec'},
  },
  {
    id: 'raycast-dark',
    name: 'Raycast Dark',
    family: 'dark',
    hint: '高对比深灰',
    palette: { bg: '#0b0c10', surface: '#101217', card: '#14161b', brand: '#6366f1', fg: '#f4f5f7'},
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    family: 'dark',
    hint: '东京夜色',
    palette: { bg: '#0c101d', surface: '#111627', card: '#151b2e', brand: '#60a5fa', fg: '#c0caf5'},
  },
  {
    id: 'nord-frost',
    name: 'Nord Frost',
    family: 'dark',
    hint: '北欧霜蓝',
    palette: { bg: '#1d222c', surface: '#232935', card: '#2a313f', brand: '#88c0d0', fg: '#eceff4'},
  },
  {
    id: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    family: 'dark',
    hint: '柔和暖调',
    palette: { bg: '#181825', surface: '#1e1e2e', card: '#242437', brand: '#cba6f7', fg: '#cdd6f4'},
  },
  {
    id: 'rose-pine',
    name: 'Rosé Pine',
    family: 'dark',
    hint: '玫瑰松木',
    palette: { bg: '#191724', surface: '#1c1a29', card: '#211f31', brand: '#ebbcba', fg: '#e0def4'},
  },
  {
    id: 'emerald-noir',
    name: 'Emerald Noir',
    family: 'dark',
    hint: '祖母绿黑',
    palette: { bg: '#080e0c', surface: '#0c1311', card: '#101a16', brand: '#10b981', fg: '#e7f4ee'},
  },
  {
    id: 'warm-dark',
    name: 'Warm Dark',
    family: 'dark',
    hint: '暖棕暗色',
    palette: { bg: '#141210', surface: '#191613', card: '#1e1a16', brand: '#f59e0b', fg: '#f4ede7'},
  },
  {
    id: 'obsidian-oled',
    name: 'Obsidian OLED',
    family: 'dark',
    hint: '纯黑 OLED 省电',
    palette: { bg: '#030305', surface: '#07070b', card: '#0b0b11', brand: '#8b5cf6', fg: '#f5f5f5'},
  },
  {
    id: 'linear-light',
    name: 'Linear Light',
    family: 'light',
    hint: '线性亮色',
    palette: { bg: '#fbfbfb', surface: '#f5f5f7', card: '#ffffff', brand: '#5e6ad2', fg: '#16181d'},
  },
  {
    id: 'daylight',
    name: 'Daylight',
    family: 'light',
    hint: '日光白',
    palette: { bg: '#f8f9fb', surface: '#f2f3f7', card: '#ffffff', brand: '#4f46e5', fg: '#0f172a'},
  },
  {
    id: 'warm-paper',
    name: 'Warm Paper',
    family: 'light',
    hint: '暖纸阅读',
    palette: { bg: '#faf6ef', surface: '#f4eee3', card: '#fffdf8', brand: '#d97706', fg: '#2b241b'},
  },
  {
    id: 'matcha-sage',
    name: 'Matcha Sage',
    family: 'light',
    hint: '抹茶护眼',
    palette: { bg: '#f1f6f3', surface: '#e9f1ec', card: '#fbfdfb', brand: '#059669', fg: '#20301f'},
  },
  {
    id: 'rose-dawn',
    name: 'Rosé Dawn',
    family: 'light',
    hint: '晨曦粉白',
    palette: { bg: '#faf4ed', surface: '#f4ebe3', card: '#fffbf7', brand: '#b4637a', fg: '#3a2029'},
  },
];

export const DEFAULT_THEME_ID = 'linear-dark';

export const ACCENTS = [
  { id: 'theme', name: '跟随主题', color: '', hover: '' },
  { id: 'indigo', name: 'Indigo', color: '#6366f1', hover: '#818cf8' },
  { id: 'sky', name: 'Sky', color: '#0ea5e9', hover: '#38bdf8' },
  { id: 'emerald', name: 'Emerald', color: '#10b981', hover: '#34d399' },
  { id: 'violet', name: 'Violet', color: '#8b5cf6', hover: '#a78bfa' },
  { id: 'rose', name: 'Rose', color: '#f43f5e', hover: '#fb7185' },
  { id: 'amber', name: 'Amber', color: '#f59e0b', hover: '#fbbf24' },
  { id: 'teal', name: 'Teal', color: '#14b8a6', hover: '#2dd4bf' },
];

export const FONTS = [
  {
    id: 'sans',
    name: '现代无衬线',
    stack:
      "-apple-system, BlinkMacSystemFont, 'Inter', 'SF Pro Text', 'Segoe UI', Roboto, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
  },
  {
    id: 'serif',
    name: '书卷衬线体',
    stack: "'Georgia', 'Source Han Serif SC', 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', serif",
  },
  {
    id: 'mono',
    name: '极客等宽体',
    stack: "'JetBrains Mono', 'Fira Code', 'SF Mono', 'PingFang SC', 'Microsoft YaHei', ui-monospace, monospace",
  },
];

/** Module icon semantic anchors (fixed across themes). */
export const MODULE_COLOR_CLASSES = {
  focus: 'text-amber-400',
  notes: 'text-violet-400',
  tasks: 'text-emerald-400',
  bookmarks: 'text-sky-400',
  stickies: 'text-yellow-400',
  graph: 'text-indigo-400',
  contacts: 'text-cyan-400',
  assets: 'text-pink-400',
};

export function themeById(id) {
  return THEMES.find((t) => t.id === id) || THEMES.find((t) => t.id === DEFAULT_THEME_ID);
}

export function themeFamilyOf(id) {
  return themeById(id).family;
}

export function applyTheme(themeId, accentId = 'theme', fontStyle = 'sans', language) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const theme = themeById(themeId);
  root.setAttribute('data-theme', theme.id);
  root.setAttribute('data-theme-family', theme.family);
  root.setAttribute('data-accent', ACCENTS.some((a) => a.id === accentId) ? accentId : 'theme');
  const validFont = FONTS.some((f) => f.id === fontStyle) ? fontStyle : 'sans';
  root.setAttribute('data-font', validFont);
  try {
    localStorage.setItem('orbit:font', validFont);
  } catch {
    /* ignore */
  }
  if (language) root.setAttribute('lang', language);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.family === 'dark' ? theme.palette.bg : '#ffffff');
}

export function applyWorkbenchAppearance({ defaultTheme, accentColor, fontStyle, language, density = 'comfortable' }) {
  if (typeof document === 'undefined') return;
  applyTheme(defaultTheme, accentColor, fontStyle, language);
  document.documentElement.dataset.density = density;
  try {
    localStorage.setItem('orbit:theme', JSON.stringify({ theme: defaultTheme, accent: accentColor, font: fontStyle, density }));
  } catch {
    /* The local config still persists preferences without browser storage. */
  }
}

/** Inline script executed before hydration to prevent a theme flash. */
export const THEME_BOOT_SCRIPT = `(function(){try{
  var c=JSON.parse(localStorage.getItem('orbit:theme')||'null')||{};
  var t=c.theme||'linear-dark', sf=localStorage.getItem('orbit:font');
  var f=(sf==='serif'||sf==='mono'||sf==='sans')?sf:c.font;
  var light=['linear-light','daylight','warm-paper','matcha-sage','rose-dawn'];
  var r=document.documentElement;
  r.setAttribute('data-theme',t);
  r.setAttribute('data-theme-family',light.indexOf(t)>=0?'light':'dark');
  r.setAttribute('data-accent',c.accent||'theme');
  r.setAttribute('data-font',f==='serif'||f==='mono'?f:'sans');
  if(location.pathname!=='/showcase')r.setAttribute('data-density',c.density==='compact'||c.density==='standard'?c.density:'comfortable');
}catch(e){}})();`;

/** Folder color presets (data, chosen by the user; stored as hex in config). */
export const FOLDER_COLORS = ['', '#ff6363', '#f59e0b', '#34d399', '#38bdf8', '#8b5cf6', '#fb7185', '#14b8a6', '#94a3b8'];
