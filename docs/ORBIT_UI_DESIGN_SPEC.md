# Orbit (v4.1.0) — 界面与视觉设计系统规范（AI 1:1 界面复刻蓝图）

> **文档定位**：本规范定义 Orbit 的完整视觉语言、设计 Token、布局几何、组件 Anatomy、微交互与全部 11 个核心页面的线框规范。将本文档直接提供给任何 AI 工具（v0 / Cursor / Claude / Gemini / Stitch / Lovable）或前端设计师，均可生成与 Orbit 视觉气质、信息密度、配色层次与交互细节 1:1 一致的界面。
>
> **配套文档**：工程/API/存储架构蓝图见 `ORBIT_REPRODUCIBLE_SPEC.md`；演进实录见 `ORBIT_DESIGN_AND_ARCHITECTURE.md`。

## 目录

1. [视觉基因与核心美学原则（Design DNA）](#1-视觉基因与核心美学原则design-dna)
2. [色彩系统与 16 套主题精确 Token](#2-色彩系统与-16-套主题精确-token)
3. [字体排版、间距节奏、圆角与层级规范](#3-字体排版间距节奏圆角与层级规范)
4. [主工作台总体布局几何（Application Shell）](#4-主工作台总体布局几何application-shell)
5. [核心页面像素级界面蓝图（11 大界面）](#5-核心页面像素级界面蓝图11-大界面)
6. [喂给其他 AI 工具的「一键复刻提示词」](#6-喂给其他-ai-工具的一键复刻提示词)

---

## 1. 视觉基因与核心美学原则（Design DNA）

Orbit 的界面气质融合了 4 大现代效率标杆的优点，并严格遵循以下铁律：

1. **Linear + Raycast 的桌面精密感（主工作台 `/`）**
   - 高信息密度、低眩光中性暗阶、极细 1px 半透明边界（`rgba(255,255,255,0.08)`），绝不使用粗重阴影或大块刺眼渐变背景；
   - 通过 **5 层明度阶梯** 区分空间层次，而非靠厚边框或强投影：`--background`（最深画布）→ `--surface`（侧栏/工具栏）→ `--card`（卡片/输入框）→ `--popover`（浮层菜单）→ `--accent`（悬停态）。
2. **Obsidian + VS Code 的专业探索感（笔记工作区）**
   - 目录树固定 `28px`（`h-7`）紧凑行高、1px 纵向缩进引导线、笔直左缘阅读轴、状态徽标安静右对齐、选中态采用 `2px` 左侧主题色竖条 + `bg-brand/12`；
   - 编辑区与预览区彻底留白减噪，支持禅模式（Zen）与全屏演示（Slide Mode）。
3. **编辑部杂志排版美学（数字花园 `/showcase` & 知识库首页）**
   - 仅在 Hero 头部与书脊卡片处克制地使用极柔和的径向主题氛围光（`color-mix(in srgb, var(--brand) 16%, transparent)`）；
   - 书脊卡片带 `6px` 左侧渐变书脊条，长文阅读抽屉提供 3 档阅读宽度自适应。
4. **静默克制的微交互**
   - 切换主题静默生效、不弹 Toast；
   - 桌面工具栏按钮不跳动（`transition-colors`）；仅编辑部展示卡片使用轻微 `hover:-translate-y-0.5 hover:shadow-lg`；
   - 右键菜单、弹窗统一使用 `backdrop-blur-md shadow-2xl` 磨砂玻璃层次。

---

## 2. 色彩系统与 16 套主题精确 Token

### 2.1 语义 CSS Custom Properties（全站禁止写死 `bg-indigo-*` / `bg-zinc-*`）

所有组件必须严格消费以下 19 个语义变量（Tailwind v4 `@theme inline` 映射）：

| CSS 变量 | Tailwind 类 | 职责说明 |
| --- | --- | --- |
| `--background` | `bg-background` | 主画布底色（编辑器、内容区最底层） |
| `--surface` | `bg-surface` | 主侧栏、笔记目录栏、顶栏、工具栏次级底色 |
| `--surface-elevated` | `bg-surface-elevated` | 抬升态面板/表头 |
| `--card` | `bg-card` | Bento 卡片、任务卡、输入框、胶囊按钮底色 |
| `--popover` | `bg-popover` | 右键菜单、下拉选择器、确认弹窗底色 |
| `--muted` | `bg-muted` | 标签底色、代码块顶栏、弱化背景 |
| `--accent` | `bg-accent` | 列表行/按钮悬停态底色 |
| `--foreground` | `text-foreground` | 主正文、标题文字 |
| `--muted-foreground` | `text-muted-foreground` | 辅助说明、图标静止态、时间戳、计数 |
| `--border` | `border-border` | 1px 极细分割线与卡片边界 |
| `--input` | `border-input` | 输入框边框 |
| `--brand` | `bg-brand` / `text-brand` | 主题品牌强调色（主 CTA、选中竖条、激活态） |
| `--brand-hover` | `hover:bg-brand-hover` | 品牌色悬停态 |
| `--ring` | `ring-ring` | 键盘焦点环 |
| `--destructive` | `bg-destructive` / `text-destructive` | 危险删除、逾期警告 |

### 2.2 4 套核心 Linear 标杆主题精确色板（推荐首选）

| Token | linear-dark（经典暗黑） | linear-midnight（午夜星蓝） | linear-graphite（精密石墨） |
| --- | --- | --- | --- |
| `--background` | `#08090a` | `#090b10` | `#0a0a0b` |
| `--surface` | `#0e1013` | `#0d1018` | `#101012` |
| `--card` | `#121417` | `#121621` | `#151517` |
| `--popover` | `#16181d` | `#171c2a` | `#1b1b1e` |
| `--accent` | `#1d2027` | `#1e2638` | `#242428` |
| `--foreground` | `#f7f8f8` | `#eef2f9` | `#f4f4f5` |
| `--muted-foreground` | `#8a8f98` | `#8a95ad` | `#8c8c96` |
| `--border` | `rgba(255,255,255,0.08)` | `rgba(148,163,184,0.12)` | `rgba(255,255,255,0.085)` |
| `--brand` | `#5e6ad2` | `#6e7bf2` | `#5b667a` |

### 2.3 其余 12 套预设主题速览（共 11 暗 + 5 亮）

- **暗色系**：`raycast-dark`（`#0b0c10` / `#6366f1`）、`tokyo-night`（`#0c101d` / `#60a5fa`）、`nord-frost`（`#1d222c` / `#88c0d0`）、`catppuccin-mocha`（`#181825` / `#cba6f7`）、`rose-pine`（`#191724` / `#ebbcba`）、`emerald-noir`（`#080e0c` / `#10b981`）、`warm-dark`（`#141210` / `#f59e0b`）、`obsidian-oled`（`#030305` / `#8b5cf6`）。
- **亮色系**：`daylight`（`#f8f9fb` / `#4f46e5`）、`warm-paper`（`#faf6ef` / `#d97706`）、`matcha-sage`（`#f1f6f3` / `#059669`）、`rose-dawn`（`#faf4ed` / `#b4637a`）。
- **8 套独立 Accent 叠加层**（`[data-accent="…"]` 仅覆写 `--brand` / `--brand-hover` / `--ring`）：`theme`（跟随主题）、`indigo`（`#6366f1`）、`sky`（`#0ea5e9`）、`emerald`（`#10b981`）、`violet`（`#8b5cf6`）、`rose`（`#f43f5e`）、`amber`（`#f59e0b`）、`teal`（`#14b8a6`）。

### 2.4 模块专属图标语义色（固定视觉锚点）

- 今日执行台 / 便利贴 / 置顶：`text-amber-400`
- 个人笔记：`text-violet-400` 或 `text-brand`
- 待办事项 / 公开状态 / Git 变更：`text-emerald-400`
- 收藏链接 / 图片附件：`text-sky-400`
- 回收站 / 逾期 / 删除：`text-rose-400` / `text-destructive`

---

## 3. 字体排版、间距节奏、圆角与层级规范

### 3.1 字体族（支持 3 档全局切换 `[data-font]`）

- **sans**（默认）：Inter / PingFang SC / Microsoft YaHei / system-ui
- **serif**（出版衬线）：Georgia / Source Han Serif SC / Noto Serif SC / Songti SC
- **mono**（极客等宽）：JetBrains Mono / Fira Code / SF Mono / ui-monospace
- **数字与元信息**：所有计数角标、日期（`YYYY-MM-DD`）、快捷键、Commit Hash、章节号（`#1`）一律使用 `font-mono tabular-nums`。

### 3.2 精确字号与行高阶

| 用途 | Tailwind 类 | 像素值 |
| --- | --- | --- |
| 页面 Hero 大标题（首页 / 花园） | `text-2xl sm:text-3xl font-bold tracking-tight` | 24px / 30px |
| 视图顶栏标题 / 卡片主标题 | `text-sm font-semibold` 或 `text-base font-bold` | 14px / 16px |
| Markdown 笔记预览正文 | `text-[14.5px] leading-7`（幻灯片：`text-[17px]`） | 14.5px / 28px |
| 目录树行 / 侧栏导航 / 表单项 | `text-xs` / `text-[12.5px]` | 12–12.5px |
| 次级按钮 / 胶囊标签 / 副标题 | `text-[11px]` | 11px |
| 计数角标 / 快捷键 `.kbd-cap` / 微型状态 | `font-mono text-[9.5px]` 或 `text-[10px]` | 9.5px–10px |

### 3.3 控件高度、圆角与图标尺寸

- 顶栏 / 品牌头：固定 `h-10`（40px）
- 标签页条 / 编辑器工具栏：`h-9`（36px）
- 主按钮 / 表单输入：`h-8`（32px）或 `h-9`（36px），圆角 `rounded-md`（6px）
- 紧凑工具栏图标按钮 / 目录树行：固定 `h-7`（28px），图标统一 `size-3.5`（14px，Lucide `strokeWidth={1.75}`）
- 卡片圆角：工作台功能卡 `rounded-xl`（12px，内边距 `p-4`）；编辑部大卡 / Hero / 幻灯片舞台 `rounded-2xl`（16px，内边距 `p-5` – `p-6`）
- 快捷键帽 `.kbd-cap`：`rounded border border-border bg-muted/70 px-1.5 py-px font-mono text-[10px] text-muted-foreground`

### 3.4 全局 Z-Index 层级表（防遮挡铁律）

| 层级 | 组件 | 关键说明 |
| --- | --- | --- |
| `z-10` | 粘性表头 / 花园顶部导航 | 页面局部吸顶 |
| `z-30` | Markdown 编辑器工具栏 | 必须带 `relative z-30`（因其含 `backdrop-blur-xs` 会创建独立层叠上下文，否则下拉框会被下方 CodeMirror 遮盖！） |
| `z-40` | 工具栏下拉弹窗（6×6 表格、Callout、插书签、斜杠菜单 `/`、WikiLink `[[`） | 锚定在按钮自身 `relative` 父容器内 |
| `z-50` | 全局右键浮层菜单、Radix Dialog / AlertDialog、⌘K 命令面板 | 覆盖全应用工作台 |
| `z-60` | 光标锚定编辑器补全浮窗（`[[` Wiki 双链补全、`/` 斜杠命令面板） | 跟随光标浮于编辑区之上 |
| `z-[80]` | 全屏幻灯片演示模式（NotesSlidesModal）、图片/Mermaid 灯箱 | 最顶层沉浸展示 |

---

## 4. 主工作台总体布局几何（Application Shell）

全屏锁定视口 `flex h-screen w-screen overflow-hidden bg-background text-foreground`，**禁止页面级双滚动条**，仅内部滚动容器独立 `overflow-y-auto`。

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Orbit [Local] [⌘1] │ [🔍 全局搜索 ⌘K (max-w-xl h-7)] [+便签][+笔记][+待办][+书签][🎨] │
├───────────────────┬──────────────────────────────────────────────────────────┤
│ ▾ 工作台          │                                                          │
│   ⚡ 今日执行台 ⌘1│                                                          │
│      个人笔记 ⌘2  │                                                          │
│   ☑ 待办事项 ⌘3  │              Active View Canvas                          │
│   🔖 收藏链接 ⌘4  │         (min-h-0 flex-1 overflow-hidden)                 │
│   📌 便利贴 ⌘5    │                                                          │
│   🕸 知识图谱 ⌘6  │                                                          │
│   👥 联络矩阵 ⌘7  │                                                          │
│   🗂 资源库 ⌘8    │                                                          │
│ ▾ 全局标签（可搜）│                                                          │
│    #sbl 18 #gcp 9 │                                                          │
│ ▾ 数据工具        │                                                          │
│    ZIP / JSON 备份│                                                          │
│ 🌿 main · 3 变更  │  ← 仅当数据目录为 Git 仓时出现（绿色胶囊，点一下 Commit & Push）│
│ 📊 数据统计       │                                                          │
│ ⚙ 系统设置 ⌘,     │                                                          │
└───────────────────┴──────────────────────────────────────────────────────────┘
↑ 主侧栏：默认 216px（可拖拽 176–360px，折叠态 48px 图标轨），右缘 6px 透明拖拽热区（ResizeHandle）
```

### 4.1 主侧边栏招牌微特效与状态细节（`sidebar-nav.jsx`）

Orbit 的侧边栏之所以有原生桌面应用（Linear / Raycast）的细腻手感，全靠以下 **6 处微动效与几何细节**：

1. **导航项激活态「发光主题色竖条」**
   - 选中项背景 `bg-accent font-medium text-foreground shadow-2xs`，左侧绝对定位一条 `3px 宽发光圆角竖条`：`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-brand shadow-[0_0_6px_var(--brand)]`；
   - 8 个主模块各自绑定专属激活态图标语义色：`dashboard (amber-400)`、`notes (violet-400)`、`tasks (emerald-400)`、`bookmarks (sky-400)`、`stickies (yellow-400)`、`graph (indigo-400)`、`contacts (cyan-400)`、`assets (pink-400)`。
2. **非选中项「右滑 2px + 渐显竖条 + 图标微放大」三联动 Hover 特效**
   - 行整体：`transition-all duration-150 hover:translate-x-[2px] hover:bg-accent/65 hover:text-foreground`；
   - 左侧隐形指示条：`w-[2px] top-2 bottom-2 bg-brand/0 transition-all duration-150 group-hover:bg-brand/45`；
   - 图标：`transition-all duration-150 group-hover:scale-105`（底部「数据工具」导出/还原按钮同样保留 `hover:translate-x-[2px] + group-hover:scale-110`）。
3. **CSS Grid 丝滑手风琴折叠动画（无生硬跳变）**
   - 三个区块（「工作台」「全局标签」「数据工具」）折叠/展开不使用 `display: none`，而是纯 CSS Grid 过渡：
     - 外层：`grid transition-[grid-template-rows,opacity] duration-200 ease-out`
     - 展开：`grid-rows-[1fr] opacity-100` ↔ 收起：`grid-rows-[0fr] opacity-0`（内层 `overflow-hidden`）
     - 标题左侧 ChevronDown 图标同步旋转：`transition-transform duration-200`（`rotate-0` ↔ `-rotate-90`），折叠状态持久化至 `localStorage['favhub:sidebar-sections']`。
4. **折叠态极简图标轨（48px / `w-12`）**
   - 点击侧栏顶头 `PanelLeftClose` 后收缩为 48px 纯图标垂直轨，顶部显示 OrbitLogo 与展开按钮，中部为 8 个 `size-8` 圆角图标按钮（选中态 `bg-brand/15` + 模块强调色 + Tooltip 含快捷键），底部常驻统计/设置/花园 3 枚微图标，持久化至 `localStorage['favhub:sidebar-collapsed']`。
5. **全局标签池智能折叠搜索**
   - 当标签总数 > 8 时自动浮现 `h-6` 紧凑标签过滤框；点击任意标签激活全局筛选时，区块标题右侧动态出现「重置」微按钮，顶栏同步展示可关闭的 `#tag` 品牌色过滤芯片。
6. **底部常驻 Git 状态胶囊**
   - 仅当后端探测到数据目录为 Git 仓库时动态渲染；有未提交变更或待推送提交时亮起翠绿状态（`border-emerald-500/40 bg-emerald-500/10 text-emerald-500` + `{N} 变更` 或 `↑{ahead}` 角标），点击时图标旋转并一键执行 `Commit & Push`。

### 4.2 拖拽分割线（ResizeHandle）与全局质感细节（`resize-handle.jsx` + `globals.css`）

- **发光拖拽分割线（ResizeHandle）**
  - 占据 `6px 易抓热区`（`-ml-[3px] w-[6px] z-20 cursor-col-resize select-none`），居中藏一条 `2px 视觉细线`；
  - 静止态完全透明（`bg-transparent`），悬停显现 `group-hover:bg-brand/70`，拖拽中点亮 `bg-brand shadow-[0_0_8px_var(--brand)]` 光晕，同时锁定 `document.body.style.cursor = 'col-resize'` 与 `userSelect = 'none'`；
  - 应用于主侧栏（176–360px，默认 216px）与笔记目录栏（默认 260px），双击分割线一键复位默认宽度，松手自动持久化至 `localStorage`。
- **3D 立体快捷键帽（`.kbd-cap`）**
  - `min-w-[20px] h-[20px] rounded-[0.28rem] border bg-muted/75`，配合底部内阴影 `box-shadow: inset 0 -1px 0 color-mix(in oklab, var(--foreground) 8%, transparent)` 模拟机械键帽微立体感。
- **超细隐形滚动条**
  - 全局 `6px × 6px`，轨道完全透明，滑块为 `#999px` 胶囊、16% 前景色半透明（悬停升至 28%），绝不破坏暗黑界面的通透感。
- **极客点阵画布（`.geek-grid-bg`）**
  - `radial-gradient(color-mix(in oklab, var(--foreground) 9%, transparent) 1px, transparent 1px)` + `background-size: 20px 20px`，用于知识图谱等空间画布底纹。
- **字体渲染与平滑换肤**
  - 全局开启 `-webkit-font-smoothing: antialiased` 与 OpenType 特性 `font-feature-settings: "cv02", "cv03", "cv04", "cv11"`（优化数字与小写字母辨识度）；
  - `body` 自带 `transition: background-color 0.25s ease, color 0.25s ease` 使 16 套主题切换如丝般顺滑；代码块与 CodeMirror 使用独立亮/暗双套 `--syn-*` 语义语法高亮变量。

---

## 5. 核心页面像素级界面蓝图（11 大界面）

### 5.1 今日执行台 Focus Home（⌘1 · `dashboard-view.jsx`）

- 设计原则：去 KPI 虚荣卡片，只服务「今天立刻推进什么」。
- 12 栏非对称网格（`grid-cols-1 xl:grid-cols-12 gap-5 max-w-[1600px]`）：
  - **左 8 栏（主线执行区）**：
    a. 问候头 + 日期 + 快捷入口（今日日记 / 新建待办）；
    b. 进行中主线焦点大卡（`border-brand/35 bg-gradient-to-br from-brand/8 via-card to-card rounded-2xl p-5`）：大号任务标题、优先级胶囊、截止日、卡片内直接可勾选子任务列表、关联笔记/书签一键跳转芯片、✓ 完成 按钮；
    c. 今日 / 逾期 / 高优待办队列：紧凑单行列表，悬停右侧显示 ▶ 开始 按钮（一键推入进行中焦点）。
  - **右 4 栏（手边上下文区）**：置顶便利贴微卡（带 2.5px 顶部色条）、最近续写笔记 5 篇（点击直跳编辑器）、常用置顶书签。

### 5.2 个人笔记工作区（⌘2 · `notes-view.jsx` + `notes-explorer-rail.tsx`）

采用经典 **双栏可拖拽 Studio 布局**（左：专业目录树 260px，右：多标签 + 写作/预览区）：

```text
┌── 📁 笔记目录 [84] [+新建] ┬─ [🏠] [ … ] [📄 SBL 架构 ×] [📄 Recall SOP • ×] ────────┐
│ [⊙][1][1][▣]              │ [目录][📅日记][📋模板][…] │ SBL 结算核心架构（可编辑标题） [所属系列 •][#2][🌐][…]
│ [🔍 搜索笔记 ]             │ B I S == </> Σ … 1. ☑表格 [🏷 Callout][🔖插书签] [🔍][#][大纲][导出][编][分][阅]
│ [目录树 | 置顶 | 最近]     ├─────────────────────────┬────────────────────────────────┤
│ 🏠 知识库首页              │ 1 # SBL 结算核心架构      │ SBL 结算核心架构               │
│ ▸ 01-Projects        12   │ 2                        │                                │
│ ▾ 02-Domain•        28   │ 3 > [!NOTE] 核心职责      │  i 核心职责  ────────────────    │
│   ▸ Lifecycle        8   │ 4 > 负责证券借贷 T+1 交收 │  负责证券借贷 T+1 交收         │
│   ▾ Systems•        11   │   📄 Recall SOP 📌    5   │                                │
│     │ 📄 SBL 架构 #1 📎3 6│   … mermaid              │ [ 渲染后的 Mermaid 拓扑图 ]    │
│     │ 🖼 flow.png •   7   │   flowchart LR …         │                                │
│ ▸ 03-Tech           19   │                          │ [ 实时 orbit-query 活表格 ]    │
│ ▸ 🗂 草稿箱          3   │                          │                                │
│   🗑 回收站          1   │                          │                                │
├───────────────────────────┴──────────────────────────┴────────────────────────────────┤
│ 右键可重命名/删目录/建MOC │ 字数 2,480 · 约 6 分钟 · 双向反链 (3) · 关联任务 (2)      │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

#### 目录树像素级规范（极关键！决定专业度）

1. **默认折叠与记忆**：初始所有目录均折叠，仅露出干净的一级目录骨架；展开集合白名单存入 `localStorage`。
2. **精确垂直轴对齐**：
   - 第 depth 层目录行：`paddingLeft: depth * 14 + 6px`，元素为 `[16px 箭头] [14px 文件夹图标] [标题]`；
   - 其直属笔记行（depth + 1）：`paddingLeft: (depth + 1) * 14 + 6px`，元素为 `[16px 附件箭头或等宽空白] [14px 文件图标] [标题]` —— **同级子目录图标与笔记图标精确 0px 偏差对齐！**
3. **纵向缩进引导线**：每个展开目录的子容器绘制 `absolute left: depth * 14 + 13px top-0.5 bottom-1 w-px bg-border/55`。
4. **左缘笔直，徽标右置**：笔记行标题左侧严禁放置顶/公开/系列图标；所有状态信号（`#1`、📌、🌐、`📎3`）安静排在行最右侧。
5. **选中态统一**：普通笔记、已打开 MOC 的目录行、知识库首页选中时统一使用 `bg-brand/12 font-medium text-foreground + 2px 左侧 bg-brand 圆角指示条`。
6. **目录行静止克制**：静止态文件夹右下角若有 MOC 显示 `6px 目录色微点`，右侧仅显极淡数字计数；悬停时平滑切换为 `[📋 MOC] [+ 新建]` 图标。
7. **双击交互**：目录名加 `select-none`，双击目录名展开/折叠；有 MOC 的目录单击目录名以 `preview` 模式打开 MOC。
8. **常驻底部系统区（Sticky Bottom Dock）**：草稿箱（合并原未分类）与 回收站 永久固定在目录栏底部（`shrink-0 border-t bg-surface/95`），默认折叠，展开后内部 `max-h-40 overflow-y-auto`，永不被长树淹没，且随时可接收笔记拖拽。

#### 5.2.2 个人笔记目录树全量交互规范（右键菜单 / 拖拽 / MOC / 附件子树 / 标签页）

1. **浮层右键菜单**（`w-52 rounded-xl border bg-popover/95 p-1.5 shadow-2xl backdrop-blur-md animate-in fade-in zoom-in-95 duration-100`，按 6 种目标动态渲染）：
   - **右键目录**：头部显示带目录色的文件夹名 → 在此目录新建笔记 / 新建子目录 / 重命名分类（原地行内 `<input>` 回车保存、Esc 取消）/ 颜色与层级属性…（弹窗含 8 预设圆点色板 + 锥形渐变自定义 RGB 取色器 + 选父目录默认继承父色）/ 提升为顶级目录（仅子目录显示）/ 打开或创建目录主页（MOC）/ 分割线 / 红色 删除目录（有子目录时 Toast 拦截提示；无子目录弹确认框并提示目录内笔记将安全迁入草稿箱）。
   - **右键普通笔记**：重命名笔记（原地行内编辑，改名自动全库同步重写 `[[Wikilink]]`）/ 置顶或取消置顶 / 独立导出（`.md` / `.zip`）/ 分割线 / 移入草稿箱 / 红色 移入回收站。
   - **右键回收站内笔记**：绿色 还原到原分类 / 独立导出 / 红色 彻底物理删除（二次确认）。
   - **右键草稿箱**：新建草稿笔记；**右键回收站**：红色 清空回收站（N）（二次确认）；**右键目录树空白区**：新建草稿 / 新建顶级目录。
2. **全向拖拽与视觉反馈（Drag & Drop）**
   - 拖拽中源节点：降低不透明度 `opacity-40`；
   - 笔记 → 目录 / 草稿箱 / 回收站：目标区高亮（普通目录 `bg-brand/15 ring-1 ring-brand/70`、草稿箱 `bg-amber-500/15 ring-1 ring-amber-500/60`、回收站 `bg-destructive/15 ring-1 ring-destructive/60`），放下后自动展开目标目录并移动物理 Page Bundle；
   - 目录 → 目录 / 提升顶级：防环校验（禁止拖入自身或子孙目录）；拖动任意子目录时，目录树顶部动态浮现虚线投放区「拖到此处设为顶级目录」；
   - 外部文件拖入：从操作系统拖入 `.md` 文件到工作区时浮现全屏磨砂遮罩「松开即可批量导入 Markdown 笔记」；拖入图片/PDF 到编辑区时显示虚线框并自动存入 `./assets/` 插入光标处。
3. **目录主页 MOC 完整交互闭环**
   - MOC 绑定在 `folder.indexNoteId`（标准子 Page Bundle，绝不占用 `<folder>/index.md`）；目录树列表自动隐藏 MOC 且目录计数不计入 MOC；
   - 单击有 MOC 的目录名自动切换编辑器为 `preview` 纯预览态（切回普通笔记自动还原用户偏好的 `split / edit`）；
   - 正文受控锚点 `<!-- orbit:folder-index:start/end -->` 在预览区完全隐藏，增删修改目录/笔记（含 AI 外部落盘）自动刷新；无 MOC 的子目录渲染为可点击的 `orbit://folder/<id>` 目录芯片（点击即展开并按需创建/打开子 MOC），已有 MOC 的子目录自动升级为 `[[Wikilink]]`。
4. **单篇笔记可折叠附件子树（`📎 N`）**
   - 仅当笔记含附件时右侧显示 `📎 N` 胶囊、左侧显示可展开小箭头；点击后按需懒加载 `./assets/` 列表（带 `border-l` 引导线）；
   - 每行展示文件类型图标（图=天蓝、PDF=玫红）+ 等宽文件名 + 引用状态圆点（绿=正文已引用，琥珀=未引用孤儿）；点击图片/PDF 弹全屏灯箱预览，悬停右侧显示 `+ 插入正文光标处` 与 🗑 删除。
5. **多标签页 + Hover 0ms 瞬切（`note-tabs-bar.jsx`）**
   - 单篇笔记亦常驻标签条（最多 8 个，持久化至 `localStorage`），未保存草稿显示主题色圆点；
   - 鼠标双击任意标签：立即进入禅模式（`Esc` 退出）；
   - 标签右键菜单：禅模式专注 / `Show · 数字花园打开`（新标签直达 `/showcase?note=<id>`，私密笔记自动附带本机专属 `?private=1`）/ `Close` / `Close Other Tabs` / `Close All Tabs`（自动回落知识库首页不留空屏）；
   - 0ms 预取：鼠标悬停目录树笔记行或带 MOC 的目录行 `65ms` 静默预拉正文进 60 篇客户端 LRU 缓存，点击 0ms 瞬切零闪烁。

### 5.3 知识库全局首页 Vault Home（`notes-home-view.jsx`）

- **触发时机**：点击目录树顶部「🏠 知识库首页」或右键「Close All Tabs」后自动回落（彻底告别空屏）。
- **顶部 Hero 卡片**：`rounded-2xl border bg-card/85 p-6` 叠一层柔和左上角主题色径向光晕；大标题与副标题双击即可原地编辑并持久化至 `localStorage`；右侧/下方排布快捷动作胶囊（+ 新建笔记、今日日记、从模板创建、新建目录）。
- **一级目录 Bento 卡片墙**：`grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4`，每张卡片顶部一条 `2.5px` 目录自定义色光条，主体含目录名 + 篇数、二级子目录可点击胶囊、该板块最近 3 篇笔记链接，点击头部直达该目录 MOC 预览。
- **底部双栏**：左栏「专题系列书脊卡」，右栏「置顶核心 & 最近续写时间线」。

### 5.4 个人笔记编辑页面全量设计元素与 Markdown 工具栏（`notes-view.jsx` + `markdown-editor.jsx`）

#### 5.4.1 笔记顶部元信息卡片（Note Meta Header · `rounded-lg border bg-card px-3 py-2.5`）

1. **回收站专属警示条**（仅回收站笔记展示）：淡红背景条 + 一键还原到原分类（绿）+ 彻底物理删除（红）。
2. **第 1 行（标题与主动作区）**
   - 当左侧目录栏收起时，最左自动显示 `PanelLeftOpen` 展开按钮；
   - 无边框大标题输入框（`text-base font-semibold tracking-tight bg-transparent flex-1`）；
   - 右侧紧凑动作条（全高 `h-7`）：① 公开（绿）/ 私密（灰）胶囊切换 → ② 📎 附件管理 → ③ 🎬 幻灯片全屏演示 → ④ Git / 本地版本历史 → ⑤ 📌 置顶（激活态琥珀色）→ ⑥ 主色保存按钮（`bg-brand text-brand-foreground`）→ ⑦ 🗑 移入回收站（悬停变红）。
3. **第 2 行（分类、标签与系列属性）**
   - 归属目录 `<select>`（`h-6 text-[11px]`，展示完整 父 / 子 路径）；
   - 标签输入（`h-6 font-mono text-[11px]`，逗号分隔）；
   - 系列专栏联动组：带 `<datalist>` 自动补全的「所属系列」输入框（选择已有系列时自动推算 `maxOrder + 1` 填入章节号）+ 仅在系列非空时浮现的 `w-14` 等宽 `#序号` 数字框。
4. **第 3 行（自动关键词，可选）**：展示算法提取的 ≤ 10 枚 `font-mono text-[10px]` 关键词微胶囊。
5. **目录主页 MOC 专属提示条**（仅打开 MOC 时展示）：`bg-brand/5 border-b border-brand/20` 极简 1 行提示「目录主页（MOC）· 自动维护」。

#### 5.4.2 Markdown 格式化与工作室工具栏全量清单（`relative z-30 border-b bg-surface/65 px-3 py-1.5 backdrop-blur-xs`）

> **层叠铁律**：工具栏根容器必须带有 `relative z-30`，且所有按钮加 `onMouseDown={(e) => e.preventDefault()}` 防止抢走 CodeMirror 焦点导致光标漂移。

- **左侧格式化与块插入区**（严格按顺序，分隔线 `mx-1 h-4 w-px bg-border` 隔开）：
  i. 标题组：H1 一级标题 · H2 二级标题 · H3 三级标题
  ii. 行内样式组：B 粗体（⌘B）· I 斜体（⌘I）· S 删除线 · Highlighter 重点高亮 `==text==`（⌘⇧H）· 行内代码（⌘E）
  iii. 结构块组：代码块（语法高亮）· KaTeX 数学公式（`$$`）· Mermaid 流程图 · 引用（`>`）· 无序列表（`-`）· 有序列表（`1.`）· 待办复选框（`- [ ]`）· 分割线（`---`）
  iv. 文件与媒体组：上传图片（或 ⌘V 粘贴截图）· 上传附件（PDF/文档/压缩包）· 打开资源库速插
  v. **3 个独立锚定下拉选择器**（各自包裹在独立 `relative` 容器中，`top-8 z-40`）：
    - ▦ 表格（可视化 6×6 网格选择器）：`w-52 rounded-lg border bg-popover p-2.5 shadow-xl`，顶行显示 `插入表格 + 表头×行 × 列`，下方 `grid-cols-6 gap-1` 36 枚 `h-5` 格点，点击自动前后补空行插入标准 GFM 表格；支持点击空白与 Esc 关闭，纯预览态点击自动切分屏插入；
    - 💡 Callout 提示框选择器：`w-48`，提供 6 种一键模板（`[!NOTE]` 天蓝 / `[!TIP]` 翠绿 / `[!IMPORTANT]` 紫罗兰 / `[!WARNING]` 琥珀 / `[!CAUTION]` 玫红 / `[!NOTE]-` 默认折叠详情块）；
    - 🔖 插书签 速插浮层：`w-72`，内置自动聚焦搜索框，实时按标题/URL 匹配最多 8 条书签，点击即插 `[title](url)`。
- **右侧视图与写作控制区**
  - 上传中旋转徽标 → 🔍 文内查找替换（⌘F）→ # 行号显隐开关 → 大纲（TOC + 标题数）→ 导出（`.md` / 含附件自动 `.zip`）→ **编辑 | 分屏 | 预览** 三态分段切换器 → 禅模式（Zen / Esc）（全屏沉浸并限制单栏写作最大宽 `max-w-4xl`）。

#### 5.4.3 核心编辑区、光标锚定浮窗、预览元素与底部状态栏

- **CodeMirror 6 源码窗（左）**：支持双向行号滚动同步、⌘V 粘贴剪贴板截图自动上传至 `./assets/`、粘贴富文本网页自动转干净 Markdown、拖拽外部文件浮现虚线蓝框提示。
- **实时预览窗（右）**：支持 GFM 表格、代码块单 `<pre>` 渲染 + CSS Counter 行号 + 一键复制、KaTeX 行内/块级公式、Mermaid 流程图/时序图（带全屏灯箱与 PNG 下载）、6 色 Callout 与折叠块、预览区直接可勾选的交互 Checklist、`[[Wikilink]]` 双向跳转、`orbit://folder/<id>` 交互目录芯片、以及嵌入式 `orbit-query` 实时活表格（`my-4 rounded-xl border bg-card/85`）。
- **右侧按需停靠抽屉**：文档大纲 TOC（按 H1–H6 缩进 10px，当前阅读段落高亮 `bg-brand/15 text-brand`，点击平滑定位）与 笔记附件侧栏（关闭时零 DOM 挂载）。
- **光标锚定双浮窗**（`fixed z-60 rounded-xl shadow-2xl`）：
  - `[[` Wiki 双链补全（紫框 `w-72`）：键入 `[[` 实时模糊搜索全库笔记标题与标签，↑↓ Enter 补全；
  - `/` 斜杠命令面板（品牌框 `w-[304px]`）：键入 `/` 过滤并插入全部 13 项高频块（H1/H2/H3、Callout TIP/WARNING/折叠、代码高亮块、Mermaid 流程图/时序图、KaTeX 公式、动态查询块 `/query`、GFM 表格、交互待办清单、资源库插图 `/asset`）。
- **底部状态栏与关联抽屉**
  - 编辑器底条（`border-t bg-surface/60 px-3 py-1 text-[11px]`）：左侧显示 字数 · 行数 · 约 N 分钟阅读；右侧显示快捷键微提示 + 同步状态灯（绿点 已同步 / 琥珀点 未保存（⌘S））；
  - 最底部可折叠挂载 `NoteBacklinksPanel`（双向反链上下文片段）与 `CrossLinkPanel`（关联书签与待办卡片）。

#### 5.4.4 全屏幻灯片演示模式（`note-slides-modal.jsx`）

- `fixed inset-0 z-[80]`，背景叠顶部 16% 品牌色径向光；顶部 `h-12` 极简栏（标题 + `3 / 10` + 总览（G）+ 全屏 + 退出）；中央 `max-w-5xl min-h-[68vh] rounded-2xl border bg-card/90 px-14 py-12 shadow-2xl` 舞台渲染大字号 Markdown/Mermaid/代码；按 G 切换 3 列缩略图网格；底部 `2px` 品牌色进度条 + 快捷键提示。

### 5.5 收藏链接工作区（⌘4 · `bookmarks-view.jsx` + `bookmark-tools-dialogs.jsx`）

采用 **左侧可拖拽多级分组树 + 右侧高密度卡片/列表主区** 双栏布局（适配 1,500+ 书签规模）：

```text
┌─ 🔖 书签分组 [+组] ┬─ [🔍 搜索书签（标题/域名/备注/标签）…]   常用置顶 · 24 条 ─────┐
│ ⭐ 常用置顶    24  │ [紧凑列表|卡片网格] [一键收藏][重复检测][死链体检][导入HTML][+新增]│
│ 📚 全部书签  1248  │ ┌──────────────────┬──────────────────┐                        │
│ ▸ Work / SBL   86  │ │ 🌐 ISLA SBL Spec │ 🌐 GCP Console   │                        │
│ ▾ Cloud / GCP  42  │ │ isla.co.uk       │ console.cloud…   │                        │
│   └ 📁 GKE     15  │ │ 核心证券借贷协议规范…│ 生产与测试项目入口…│                       │
│ ▸ AI & Tools  190  │ │ 🔗 2 #sbl #spec 📌 │ #gcp #ops 📌     │                        │
│                    │ └──────────────────┴──────────────────┘                        │
│                    │         [ 加载更多书签（还有 60 条）]                          │
└────────────────────┴────────────────────────────────────────────────────────────────┘
↑ 左侧分组栏带 ResizeHandle（双击复位宽度），支持多级嵌套与按需懒加载
```

1. **左侧多级分组栏**
   - 顶置「⭐ 常用置顶」（首屏零延迟直出）与「📚 全部书签」；下方按自然序渲染多级嵌套分组树，显示递归书签计数，悬停支持新建子分组、编辑名称/父级与删除分组。
2. **右侧顶部控制与 4 大工具箱**
   - 左区：实时防抖搜索框（走后端倒排索引）+ 当前分组名称与 `已加载 / 总数` 计数；
   - 右区：紧凑列表 | 卡片网格 分段切换 + 4 个专业弹窗按钮 + 导入 HTML（Chrome/Edge/Firefox 书签树）+ 主色 + 新增书签：
     - **一键收藏弹窗（BookmarkletDialog）** & `/clip` 独立微窗口：提供拖拽至浏览器书签栏的免安装 Bookmarklet 安装盒；在任意外部网页点击后弹出紧凑 `/clip` 独立收藏页，自动预填 URL/标题/选中摘要，可选择嵌套分组、标签、备注与置顶一键入库；
     - **重复检测弹窗（DuplicateBookmarksDialog）**：扫描全库归一化重复 URL，展示重复组数量与每组明细，支持一键无损合并（自动保留并合并全部分组、标签与跨模块关联）；
     - **死链体检弹窗（DeadLinksDialog）**：8 并发安全检测 404/超时失效链接，状态徽标红/绿分明，每条死链附 Wayback Machine 历史存档一键找回 与批量清理；
     - **新增/编辑书签弹窗**：输入 URL 点击「自动抓取」实时拉取网页标题、描述与 Favicon；支持选择嵌套分组、标签、备注以及勾选双向关联的笔记与待办。
3. **书签卡片**（`grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-2`）**与紧凑列表解剖**
   - 头部：FaviconBadge（本地 `/api/favicon` 代理防死图，失败自动回退彩色首字母徽章）+ 置顶图钉 + 外链标题 + 等宽域名；
   - 中部：最多 2 行备注（`line-clamp-2`）；
   - 底部 `border-t`：左侧 `📎 N` 跨模块双向关联角标 + 最多 2 枚 `#tag`；右侧 5 枚 `size-6` 行内微操作：① 📌 置顶 → ② 🌐 一键剪藏网页正文为离线 Markdown 笔记（自动与该书签双向关联、防原文 404，剪藏中图标旋转）→ ③ 📋 复制 URL（成功变绿勾）→ ④ ✏ 编辑 → ⑤ 🗑 删除；
   - 列表底部分页按钮按 `settings.bookmarks.pageSize`（默认 60 条）增量加载，杜绝千条 DOM 卡顿。

### 5.6 自由桌面便利贴画布（⌘5 · `stickies-view.jsx`）

并非普通网格墙，而是铺设在 `.geek-grid-bg` 极客点阵画布上的 **Windows 桌面级 2D 自由定位与自由缩放便签板**：

1. **顶部速记与筛选控制栏**
   - 一行式速记卡：`StickyNote` 图标 + 无边框输入框（按 `Enter` 立即贴上桌面）+ 6 色默认选色圆点 + 主色 + 新建便签；
   - 第二行筛选与整理条：左为搜索框 + `全部 (N)` | 📌 置顶 | 6 圆点筛选器；右为交互提示与「整理排列（`handleTidyBoard`）」按钮（**仅在用户主动点击时**按各卡片当前实际宽高 `gap=16px` 自动换行整齐平铺）。
2. **6 套暗/亮双态手调色板（`STICKY_COLORS`，杜绝廉价高饱和纯黄底）**

| 色系 | 圆点色值 | 暗色底 / 亮色底 |
| --- | --- | --- |
| 经典黄 `amber` | `#f59e0b` | `#231f14` / `amber-50/95` |
| 薄荷绿 `emerald` | `#10b981` | `#11211b` |
| 晴空蓝 `sky` | `#0ea5e9` | `#111d29` |
| 薰衣草 `violet` | `#8b5cf6` | `#1b1629` |
| 珊瑚粉 `rose` | `#f43f5e` | `#26141a` |
| 极客灰 `slate` | `#64748b` | `#171a22` |

3. **自由拖拽卡片解剖**（默认 `280×220px`，范围宽 `210–680px` × 高 `150–620px`，点击即提升 `zIndex` 置顶）：
   - **顶部 `32px` 彩色拖拽把手**（`cursor-grab active:cursor-grabbing`）：
     - 左侧：置顶图钉 + 公开地球图标 + 6 枚 `size-2.5` 即时换色圆点（默认 `opacity-45`，悬停卡片时 `opacity-100`）；
     - 右侧 6 枚 `size-6` 快捷动作（悬停完全显形）：🌐/🔒 公开至数字花园「随想闪念」/ 私密 → 📌 置顶（首页优先）→ ▤ 复制内容 → ☑ 转为待办事项 → ⬆ 升级为 Markdown 长笔记 → 🗑 删除。
   - **中部无边框原地编辑 `<textarea>`**：`text-[13px] leading-relaxed bg-transparent`，输入自动防抖落盘，`onBlur` 与 `⌘S` 立即保存。
   - **底栏标签与实时坐标/尺寸遥测**：左侧展示 `#tag` 芯片与悬停可见的「改标签/标签」内联输入框；右侧平时显示相对时间、保存中显示 `保存中…`、拖动时实时显示 `x, y` 坐标、缩放时实时显示 `width×height` 像素尺寸。
   - **3 边自由缩放热区**：右边（`cursor-ew-resize`）、底边（`cursor-ns-resize`）与右下角对角缩放柄（`cursor-nwse-resize`）；空画布时中央提供 6 色卡片一键快捷生成按钮。

### 5.7 待办事项工作区（⌘3 · `tasks-view.jsx` + `task-inspector.jsx`）

面向高密度工程排期设计的 **多视图 + 全键盘流 + 番茄专注** 任务工作台：

1. **顶部速记、警示与筛选控制区**
   - 自然语言速记输入框：输入如 `明天 完成 SBL 压测 !high #sbl` 自动解析截止日、优先级与标签，右侧附优先级快捷下拉；
   - 逾期顺延警示横幅（有逾期任务时自动出现）：玫瑰红提示「你有 N 条逾期未完成待办」+ 一键「逾期一键顺延至今天」；
   - 筛选与视图切换条：智能清单筛选（全部/今日/逾期/已完成）+ 优先级/状态/排序下拉 + 清单（List）| 排期（Schedule）| 看板（Kanban · 默认）三态分段切换器 + 清理已完成（附 `Undo` 撤销 Toast）。
2. **三大视图布局**
   - 看板视图（默认）：`grid-cols-3 gap-4` 等宽三列（待办 / 进行中 / 已完成），支持拖拽列间改状态；任务卡含多选框、优先级色条（点击循环切换 `P1–P4`）、循环周期徽标、子任务进度条、跨模块关联胶囊与悬停 `番茄专注按钮 (f)`；
   - 排期时间轴视图（`schedule`）：按 已逾期 / 今天 / 本周 / 后续 / 无截止日 自动分桶，支持直接拖拽任务跨分桶改截止日期；
   - 清单视图（`list`）：紧凑单行高信息密度表格。
3. **效率微机制与详情抽屉**
   - 全键盘流：`j` / `k` 或 `↑` / `↓` 移动焦点行、`Enter` 打开详情、`Space` 勾选完成、`1-4` 速改优先级、`f` 启动番茄钟（完成后自动累计 `+N` 分钟专注时长）、`Esc` 取消选择；
   - 底部悬浮批量操作条：勾选多条任务后浮现「批量完成」「改优先级」「批量删除（可撤销）」；
   - 右侧 `TaskInspector` 详情抽屉：可编辑标题/描述、4 格优先级分段钮、重复周期设置（每日/每周/每月，勾选完成时自动派生下一期任务）、子任务增删勾选清单、以及底部 `CrossLinkPanel` 双向关联面板。

### 5.8 知识图谱工作区（⌘6 · `graph-view.jsx`）

基于 **零依赖 60fps Canvas 2D** 打造的双模式知识网络视图：

1. **画布与性能机制**：全幅 `.geek-grid-bg` 深色点阵 Canvas，支持鼠标滚轮缩放、画布拖拽平移、单节点拖拽固定；物理仿真收敛后（`alpha < 0.004`）自动暂停 `requestAnimationFrame` 零 CPU 占比，交互时即时唤醒。
2. **顶部悬浮磨砂控制 HUD**
   - 节点实时搜索框（按 `Enter` 自动居中聚焦匹配节点）；
   - 双模式切换：全局力导向（Force）vs 局部同心圆雷达（Radar）（雷达模式自动以选中节点为圆心，沿 `1 跳 / 2 跳` 同心环排列邻居，支持切换 `1/2` 跳深度）；
   - 实体类型显示开关（紫=笔记、绿=待办、蓝=书签、黄=便利贴、灰=标签；后端自动排除目录 MOC 避免星型噪音）+ 重置视角按钮。
3. **高亮交互与右侧节点审查面板**
   - 悬停节点高亮 1 跳直连邻居与连线，其余节点自动降不透明度至 `0.15`；
   - 点击节点展开右侧审查栏，按关系类型分组列出全部邻接项并标注 `→ 出链` / `← 反链`；对于文本扫描出的**「隐式引用」提供一键转正为显式双向关联**，点击任意条目直跳对应实体。

### 5.9 上下游联络矩阵（⌘7 · `contacts-view.jsx`）

专为跨团队/跨时区运维与投行 IT 协作设计的 **团队与渠道通讯录**：

1. **顶栏筛选与批量导入**
   - 上下游方向 Tab（全部 / 上游 / 下游 / 同级）+ 内外红线筛选（Internal / External）+ 搜索框（同时检索人名/团队、系统名、Symphony 群、邮箱与升级路径）+ `卡片 | 矩阵表` 切换；
   -「Outlook 批量导入」弹窗：直接粘贴 Outlook 的 `To / CC` 收件人整串，智能拆分姓名与邮箱、自动区分个人邮箱与团队共享邮箱（DL）、预览识别清单并自动跳过已存在邮箱；另有「导入 8 条示例数据」体验按钮。
2. **卡片解剖**（`grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-3.5`）**与详情抽屉**
   - 左上角多选框、姓名/角色/团队、内外部边界徽标与 **实时对方当地时间时钟**（`getContactLiveTime`）；
   - 10 类通讯渠道一键胶囊（Email / Symphony / Teams / Zoom / Slack / Phone / Jira 等，点击直接唤起客户端或复制）；
   - 底部展示 **升级路径（Escalation Path）** 摘要，点击卡片展开右侧完整详情与备忘抽屉。
3. **多选悬浮批量条**（`fixed bottom-5 left-1/2 z-40 rounded-full shadow-2xl backdrop-blur-md`）：勾选多名联络人后在底部居中浮现，一键「复制 Outlook 邮件串（To/CC 分号分隔）」。

### 5.10 统一资源库工作区（⌘8 · `assets-view.jsx`）

聚合「独立上传资料」与「全库所有笔记 `./assets/` 图片与 PDF」的 **防腐烂与防误删数字资产中心**：

1. **左侧智能集合与分类栏**
   - 7 大智能视图：全部 / 独立资源 / 笔记附件 / 图片 / PDF 与文档 / 未引用孤儿（琥珀告警计数） / 重复文件（SHA-256）；
   - 下方支持新建并按自定义「分类文件夹」筛选。
2. **顶栏统计与双图主区**
   - 显示总文件数、总占用与「重复可省空间」；提供搜索框、一键 `清理重复 (N)`、`勾选孤儿 (N)` 及网格/表格双视图；支持整页拖拽上传图片、截图与 PDF；
   - 资源卡片展示缩略图/PDF 预览标识、左上多选框、`×N 重复` 角标、`已引用 / 孤儿` 徽标、悬停一键「复制图片 PNG 位图本体到剪贴板」（可直接 `Ctrl+V` 贴入 Teams/Symphony/Outlook/PPT）与 `在线预览 PDF`。
3. **右侧资产审查抽屉 & 防误删守卫**
   - 内嵌原图或 **嵌入 PDF 预览**（附「全屏读 PDF」）；
   - 一键 `WebP 瘦身`（`quality=0.82`）、在线重命名（**自动同步重写全库引用该文件的 Markdown 笔记正文！**）、分类/标签/搜索备注编辑；
   - 笔记引用追踪（`referencedBy`）：列出所有引用该资源的笔记并支持点击直跳；当用户删除正在被引用的资源时，强制弹出 **琥珀警示确认弹窗** 防止笔记出现死图；底部同样配备多选圆胶囊批量操作条。

### 5.11 数据统计、系统设置与关键全局浮层规范

> 下表为全部视图与全局浮层的速览对照表；便利贴、待办事项、知识图谱、联络矩阵、资源库的完整像素级规范见 5.6–5.10。

| 视图 / 浮层 | 布局结构与关键视觉特征 |
| --- | --- |
| **待办事项（⌘3）** | 顶栏含「自然语言速记输入框（如 `明天 完成 SBL 压测 !high #sbl`）」+ 看板(默认) / 清单 / 日历 切换 + 批量操作条 + 清理已完成；看板为 3 列等宽 `grid-cols-3 gap-4`（待办 / 进行中 / 已完成），任务卡带左侧优先级色条、循环周期图标、子任务进度条、关联笔记/书签胶囊；点击任务右侧滑出 `380px` 详情抽屉（TaskInspector）。 |
| **便利贴（⌘5）** | 顶部快速输入卡 + 6 色过滤条 + 响应式卡片墙；每张便利贴使用 暗/亮自适配底色 + 顶部 `2.5px` 彩色渐变条 + 左上角 8% 径向柔光（杜绝廉价纯黄底黑字），支持原地直接编辑、私密/公开锁切换与一键转为正式笔记或待办。 |
| **知识图谱（⌘6）** | 全幅深色 `.geek-grid-bg` 点阵 Canvas，顶部悬浮磨砂玻璃控制胶囊（搜索节点、实体类型开关、力导向/雷达模式切换、重置视角）；节点按语义色区分（紫=笔记、绿=待办、蓝=书签、黄=便利贴、灰=标签，自动排除 MOC）；悬停高亮 1 跳邻居、其余降不透明度至 `0.15`。 |
| **上下游联络矩阵（⌘7）** | 上下游方向 Tab（全部 / 上游 / 下游 / 同级）+ 内外红线筛选（Internal / External）+ `卡片 \| 矩阵表` 切换 +「Outlook 批量导入」弹窗；卡片（`grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-3.5`）含内外部边界徽标、实时对方当地时间时钟（`getContactLiveTime`）、10 类通讯渠道一键胶囊与升级路径（Escalation Path）摘要；多选后底部 `fixed bottom-5 left-1/2 z-40` 圆胶囊批量条一键「复制 Outlook 邮件串（To/CC 分号分隔）」。 |
| **统一资源库（⌘8）** | 顶部类型筛选（全部 / 图片 / 文档 / 未引用孤儿）+ 分类胶囊 + 拖拽上传区 + 缩略图画廊/表格双视图；点击资源右侧打开审查抽屉：原图预览、体积/格式、反向引用该资源的笔记列表、一键重命名/转 WebP 并同步重写全部 Markdown 引用。 |
| **数据统计 & 系统设置** | 全宽响应式：Insights 顶部 6 列概览卡（`xl:grid-cols-6`）+ 7 日活跃柱图 + 标签/系列分布；Settings 顶部 4 页签（外观 / 存储路径 / 编辑器偏好 / 维护灾备），含 16 套主题 3 圆点色板画廊（`minmax(220px,1fr)`）、`.history/` 开关与一键清理、全库自包含 ZIP 备份/覆盖还原弹窗、6 列磁盘诊断卡。 |
| **版本历史弹窗（NoteHistoryDialog）** | `max-w-4xl` 左右 4:8 分栏弹窗：顶栏带 `Git (N)`（原表单元格至此截断） |
| **模板库（NoteTemplatesDialog）& 资源速插（AssetPickerDialog）** | 模板库：分组展示 9 套内置工程模板（会议/故障复盘/架构设计/项目周报/服务器与环境资产档案等）+ 用户打 `#模板` 标签的自建模板，点击即套用变量占位符生成新笔记；资源速插：由工具栏或 `/asset` 唤起，带搜索与缩略图网格，点击自动在光标处插入 Markdown 图片/下载链接。 |
| **全局命令面板（⌘K）& 主题切换器** | ⌘K：居中 `max-w-xl` 磨砂浮层（`z-50 backdrop-blur-md shadow-2xl`），无边框大搜索栏，按「快捷指令 / 笔记 / 待办 / 书签 / 便利贴 / 联络人」实时分组，支持 ↑↓ Enter Esc；右上主题切换器（ThemeSwitcher）：下拉分「暗色 11 套 / 亮色 5 套」，每项带 3 色预览圆点与当前勾选态，点击静默换肤无 Toast。 |

### 5.12 数字花园展示门户（`/showcase` · Editorial Magazine）

- **定位**：脱离工作台工具感，呈献 **杂志级个人出版阅读站**。
- **顶部粘性导航**（`h-14 backdrop-blur-md bg-background/75 border-b`）：左侧品牌 Logo + 花园名；居中 4 页签胶囊（首页 / 文章专栏 / 随想闪念 / 精选收藏）；右侧主题切换 + 本机专属「显示私密」锁开关 + 返回工作台按钮。
- **首页布局**
  - 居中自适应宽屏容器（`max-w-[1440px] mx-auto px-6`）；
  - 左 8 栏：① 头图精选长文大卡（`rounded-2xl` + 柔和品牌氛围光）；② 专题系列书架卡片墙（每张卡带 `6px` 左侧渐变书脊条、`SERIES · 共 N 篇` 徽标、前 3 章带序号直达按钮、从第 1 篇连读）；③ 最新文章 2–3 列卡片流；
  - 右 4 栏：最新随想闪念微卡 + 主题脉络标签云（绝不重复放置专题筛选条）。
- **文章专栏页**：顶部 3 排清爽胶囊筛选条（目录[同名子目录带 父/子 前缀] → 专题系列 → 标签），选中专题时顶部弹出连载横幅。
- **沉浸阅读抽屉（GardenArticleReader）**：全高滑出阅读层，顶栏提供 3 档阅读宽度切换（标准 / 宽屏 / 极宽），右侧可切「本文目录 TOC / 本系列章节」双标签侧栏，文末自动提供「上一篇 / 下一篇」连读卡片。

---

## 6. 喂给其他 AI 工具的「一键复刻提示词」

下次想用 v0 / Cursor / Claude / Gemini / Stitch 直接生成一模一样的界面时，附上本文档并发送以下提示词：

```text
请严格依据 docs/ORBIT_UI_DESIGN_SPEC.md 构建前端界面：

1. 使用 Next.js App Router + Tailwind CSS v4 + Lucide 图标 + Radix UI 原语，完整实现 linear-dark（默认）、linear-midnight、linear-graphite、linear-light 等 16 套 CSS Custom Property 主题系统，禁止在业务组件中写死具体色值；
2. 严格还原 h-screen w-screen overflow-hidden 桌面级三层框架（左侧可拖拽折叠手风琴主栏 216px + 顶部 h-10 ⌘K 命令栏 + 无双滚动条主画布）：主侧栏必须包含 CSS Grid 丝滑手风琴动画（grid-rows-[1fr]/[0fr]）、选中项 3px 品牌色发光竖条（shadow-[0_0_6px_var(--brand)]）、悬停右滑 2px + 图标 scale-105 联动、48px 折叠图标轨、带发光热区且支持双击复位的 ResizeHandle、3D 微阴影 .kbd-cap 键帽与 6px 隐形滚动条，左下角配备 Git 同步状态胶囊、数据统计与系统设置；
3. 重点高保真还原「个人笔记」界面：Obsidian/Linear 级专业目录树（默认全折叠、1px 纵向引导线、同级图标 0px 精确对齐、标题左缘笔直、状态徽标右置、2px 左侧品牌色选中竖条、底部常驻固定草稿箱/回收站 Dock）、多标签条、带 relative z-30 的编辑器工具栏（6×6 表格选择器）与全屏暗黑幻灯片模式；
4. 同步实现杂志编辑部风格的 /showcase 数字花园（书脊专题卡片 + 3 档宽度沉浸阅读抽屉）。
```

---

> 转写说明：本文档按截图内容逐章还原，含 3 幅 ASCII 线框图。原文中「19 个语义变量」（2.1 表列 15 行）、「11 大界面」等计数表述按原样照录。
>
> **补充记录（第二批截图）**：按原文编号新增 5.6–5.10 五个工作台详细分节（自由桌面便利贴画布、待办事项工作区、知识图谱工作区、上下游联络矩阵、统一资源库工作区）；原「其余 5 大工作台视图与关键全局浮层规范」速览表顺延为 5.11，并依据 5.9 补全「上下游联络矩阵（⌘7）」一行；原 5.7 数字花园改为 5.12。「版本历史弹窗（NoteHistoryDialog）」一行在补充截图中同样仅到「顶栏带 `Git (N)`」，属原表格单元格截断，未作推测补全。
