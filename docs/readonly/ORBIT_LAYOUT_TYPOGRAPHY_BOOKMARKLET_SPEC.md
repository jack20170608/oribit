# Orbit — 界面布局、字体排版与免安装一键收藏（Bookmarklet）设计规范

> **定位**：本文档是从 Orbit (v4.1.0) 实际源码提炼的 **布局几何 + 字体排版系统 + 全站 11 大页面详细布局 + 浏览器免安装一键收藏（Bookmarklet + `/clip`）** 专项工程设计文档，可直接用于设计评审、前端开发或独立模块复刻。
>
> **配套文档**：视觉基因、色板与组件 Anatomy 见 `ORBIT_UI_DESIGN_SPEC.md`；工程 / API / 存储架构见 `ORBIT_REPRODUCIBLE_SPEC.md`。

## 目录

1. [全局应用外壳与自适应布局（Application Shell）](#一全局应用外壳与自适应布局application-shell)
2. [字体与排版系统（Typography System）](#二字体与排版系统typography-system)
3. [全站 11 大页面详细布局蓝图](#三全站-11-大页面详细布局蓝图)
4. [浏览器免安装一键收藏（Bookmarklet + /clip）完整设计](#四浏览器免安装一键收藏bookmarklet--clip完整设计)

---

## 一、全局应用外壳与自适应布局（Application Shell）

Orbit 采用 **桌面端优先、全视口锁定（100vw × 100vh）** 的双层嵌套外壳，核心原则是「**外框零滚动、内部各栏独立滚动、每一条分割线皆可拖拽且双击复位**」。

```text
┌───────────────────┬──────────────────────────────────────────────────────────────┐
│ 左主导航侧栏       │ [ 🔍 全局搜索 / 命令面板…      ⌘K ] [#激活标签×] [+便签][+笔记] │ ← h-10 (40px)
│ (SidebarNav)       │ [+待办][+书签] [✨ 数字花园 ↗] [🎨 主题]                      │   Top Command
│ 默认 212px         ├──────────────────────────────────────────────────────────────┤
│ 拖拽 168-300px     │                                                              │
│ 折叠态 48px 图标轨 │              Active View Viewport                            │
│                    │        (min-w-0 flex-1 flex min-h-0 overflow-*)             │
│ [ResizeHandle]     │ ← 6px 隐形热区 / 2px 发光竖线，拖拽实时调宽，双击恢复默认宽    │
└───────────────────┴──────────────────────────────────────────────────────────────┘
```

### 1.1 外壳精确几何参数

| 区域 | 尺寸 / 类名 | 滚动与行为规范 |
| --- | --- | --- |
| **整页根容器** | `flex h-screen w-screen overflow-hidden bg-background` | 严禁浏览器最外层出现整页双滚动条 |
| **左主侧边栏**（`sidebar-nav.jsx`） | 展开默认 `212px`（可拖拽 `168px–300px`，持久化 `localStorage['orbit:sidebarWidth']`）；折叠态固定 `48px` 纯图标轨 | 背景 `bg-surface`；右侧 `1px border-r` + `<ResizeHandle>`；激活导航项带左侧 `3px` 发光品牌竖条（`shadow-[0_0_6px_var(--brand)]`）与右滑 `2px` 微动效 |
| **顶栏命令条**（`workbench-shell.jsx`） | 固定 `h-10`（`40px`），`border-b bg-surface/80 px-3` | 左：`max-w-xl h-7` 的 `⌘K` 搜索框 + 可选全局标签筛选芯片；右：`+便签(琥珀)` / `+待办(绿)` / `+书签(蓝)` 4 枚快捷新建 + 分隔竖线 + `/showcase` 跳转 + `ThemeSwitcher` |
| **主视图区**（`<main>`） | `flex min-h-0 flex-1` | 滚动铁律：`dashboard` 与 `insights` 设 `overflow-y-auto`；其余复杂多栏视图设 `overflow-hidden`，由内部各栏各自独立滚动 |
| **可拖拽分割线**（`resize-handle.jsx`） | `w-1.5`（`6px` 命中热区）内嵌 `w-0.5`（`2px`）视觉线 | 悬停 `bg-brand/50`，拖动时 `bg-brand shadow-[0_0_8px_var(--brand)]`，拖动期间锁定 `col-resize` 与 `userSelect: none`，双击立即恢复默认宽度 |

### 1.2 全局 Z-Index 层级阶梯（防遮挡铁律）

| Z-Index | 承载体 | 关键约束 |
| --- | --- | --- |
| `z-10` | 列表粘性分组头、卡片多选复选框 | — |
| `z-20` | 表格吸顶表头、编辑器常规局部控件 | — |
| `z-30` | Markdown 格式化工具栏（必须显式 `relative z-30`）、编辑器下拉框（书签选择器） | 防止 `backdrop-blur-xs` 隔离层叠上下文导致弹窗被下方正文遮挡 |
| `z-40` | `6×6` 表格 / Callout 弹窗、底部居中悬浮批量操作胶囊条（`fixed bottom-5 left-1/2`） | 盖过正文与卡片，让位给模态框 |
| `z-50` | 全局右键菜单、Radix Dialog / AlertDialog、`⌘K` 命令面板 | 覆盖全工作台 |
| `z-60` | 光标锚定编辑器补全浮窗（`[[` Wiki 双链补全、`/` 斜杠命令面板） | 跟随输入光标悬浮于最上层 |
| `z-[80]` | 全屏幻灯片演示模式（NotesSlidesModal）、图片 / Mermaid 灯箱 | 全站最高层沉浸舞台 |

---

## 二、字体与排版系统（Typography System）

Orbit 在 `app/globals.css` 与 `app/layout.jsx` 中实现了 **零外部 CDN 依赖、零首屏闪烁（FOUC-Free）、中英混排精致对齐** 的三档字体系统。

### 2.1 三档全局字体切换（`[data-font]`）

- **持久化键**：`localStorage['orbit:font']`（合法值 `'sans' | 'serif' | 'mono'`），由 `app/layout.jsx` 的 `<head>` 同步内联脚本在首帧绘制前写入 `<html data-font="…">`，杜绝刷新闪跳。
- **精确字体栈**（100% 源自 `app/globals.css`）：

| 模式 | 触发器 | 精确 font-family 栈 | 适用场景 |
| --- | --- | --- | --- |
| 现代无衬线（默认） | 默认 / `[data-font="sans"]` | `-apple-system, BlinkMacSystemFont, "Inter", "SF Pro Text", "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif` | 高密度仪表盘、目录树、看板、日常全能办公 |
| 书卷衬线体 | `:root[data-font="serif"] body` | `"Georgia", "Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif` | 长文写作、复盘文档、数字花园沉浸阅读 |
| 极客等宽体 | `:root[data-font="mono"] body` | `"JetBrains Mono", "Fira Code", "SF Mono", "PingFang SC", "Microsoft YaHei", ui-monospace, monospace` | 全站极客代码感、纯终端风格体验 |
| 代码与数字专栈 | `code, pre, kbd, .font-mono` | `"JetBrains Mono", "Fira Code", "SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` | 代码块、URL、Hash、计数徽标、快捷键、日期时间戳 |

### 2.2 渲染微调与字号阶梯

- **渲染增强**：`body` 全局开启 `-webkit-font-smoothing: antialiased`、`-moz-osx-font-smoothing: grayscale` 与 OpenType 清晰字形特性 `font-feature-settings: "cv02", "cv03", "cv04", "cv11"`（单层 `a`、平顶 `3`、开口 `4` 等，大幅提升小字号高密度可读性）。
- **数字对齐原则**：所有侧栏徽标、目录计数、统计数字、时间戳、快捷键均统一使用 `font-mono tabular-nums`，保证纵列数字绝对右对齐不抖动。
- **精确字号与控件规范**：

| 语义角色 | 字号 / 字重 / 行高 | 典型位置 |
| --- | --- | --- |
| 页面主标题 / 编辑器标题 | `16px–20px`（`text-base ~ text-xl`）· `font-semibold · tracking-tight` | 笔记无边框大标题、首页问候、数字花园标题 |
| 卡片 / 分区标题 | `13px–14px`（`text-[13px] / text-sm`）· `font-semibold` | Focus 焦点卡片、分组标题、弹窗标题 |
| 标准 UI 与目录树文本 | `12px–12.5px`（`text-xs / text-[12.5px]`）· `font-medium` | 侧栏导航、笔记目录树、按钮、表单输入、表格行 |
| Markdown 预览正文 | `14.5px · leading-[1.78] · max-w-3xl` | 笔记预览区、数字花园文章正文 |
| 辅助元信息 / 备注 | `11px`（`text-[11px]`）· `text-muted-foreground` | 路径、摘要、时间戳、底栏字数统计 |
| 徽标 / 标签 / 键帽 | `9.5px–10.5px · font-mono tabular-nums` | `#tag`、数量胶囊、`.kbd-cap` 3D 键帽 |

- **全局微质感原语**：
  - **圆角基线**：`--radius: 0.5rem (8px)`，衍生 `sm(5px) / md(7px) / lg(8px) / xl(11px)`；
  - **标准控件高度**：顶栏与小型动作 `h-7 (28px)`、常规表单输入 / 搜索框 `h-8 (32px)`、标准导航与目录树行 `h-7 (28px)`；
  - **`.kbd-cap` 3D 实体键帽**：`min-w: 28px; h: 28px; font-size: 10px; border-radius: 4.5px`，带 `inset 0 -1px 0` 底部微压痕；
  - **隐形滚动条**：全站 `6px × 6px` 透明轨道，滑块仅 12% 前景色、悬停加深至 24%。

---

## 三、全站 11 大页面详细布局蓝图

### 3.1 今日执行台 Focus Home（⌘1 · `dashboard-view.jsx`）

外层 `overflow-y-auto` 垂直流式布局，拒绝臃肿 KPI 堆砌，直奔当下执行：

```text
┌─ [⚡] 今日执行台 · 聚焦当前任务（2 逾期 · 3 今日）  [ 快速新建任务输入框… ] [P1↓] [立刻开始] ─┐
│ 左主区（lg:col-span-8 · 67%）                         │ 右辅助区（lg:col-span-4 · 33%）     │
│ 正在进行焦点卡（xl:grid-cols-2, gap-2.5）             │ 最近编辑的笔记（Top 6）             │
│ 卡片带优先级色点、子任务原地勾选、[⏸ 暂停][✓完成]     │ 标题 + 相对时间，点击直达           │
│ 及底部关联笔记/书签快捷跳转胶囊                       │ 置顶便利贴速览                      │
│ 逾期 & 今日必须完成（高危高亮列表）                   │ 彩色微缩卡，右上 [+新建]            │
│ 悬停露 [▶ 拉入进行中] 与 [✓ 完成]                    │ 常用置顶书签（2 列网格）            │
│ 接下来 · 高优待办候选（Top 6 Backlog）                │ FaviconBadge + 标题直达             │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

### 3.2 个人笔记工作区（⌘2 · `notes-view.jsx` + `notes-explorer-rail.tsx` + `markdown-editor.jsx`）

采用 **左可拖拽目录树 + 右多标签双态主区** 结构，是 Orbit 信息密度与精密度最高的界面：

```text
┌─ 左目录栏（默认 250px）─────────────────┬─ 顶部多标签页条（NoteTabsBar · 32px，双击禅模式/中键关/右键）┐
│ 拖拽范围 180px ~ 420px                  │ [状态 A：未选笔记 → 知识库全局首页 Vault Home]              │
│ [🔍 搜索] [🏠首页][📅日记]               │ [6 列目录健康条 + 最近编辑 2 列卡 + 置顶书架 + 系列/标签聚合] │
│ [+建目录][+写笔记][…更多]               │ [状态 B：选中笔记 → 写作工作室]                             │
│ [全部 | 公开 | 私密]                    │ 1. [可选] 回收站还原/物理删除红条                          │
│ [展开全部][折叠全部][定位]              │ 2. 元信息双行卡：                                          │
│ • 01-Projects    12 [4]                │   行1：[展开树] 无边框大标题 [公开][#][🌐][📌][保存][8]    │
│   📁 SBL-Core     5                    │   行2：[目录下拉] [等宽标签输入] [系列自动补全] [#序号]    │
│   └ 架构方案.md                         │   行3：[可选] 自动关键词微胶囊（≤10）                      │
│   └ 3（可折叠附件）                     │ 3. [可选] MOC 自动维护 1 行淡条                            │
│ • 02-Domain       8                    │ 4. Markdown 工具栏（relative z-30 · 左6组格式+3下拉 / 右6组）│
│ [Sticky Dock 固定底部]                   │ 5. 核心区（flex-1 min-h-0）：                              │
│  📥 草稿箱（含未分类） 3                │    [CodeMirror 6 源码] | [ GFM 实时预览 ] [TOC/附件栏]    │
│  🗑 回收站         1                    │    光标锚定 [ 双链浮窗 / 13项斜杠命令浮窗 z-60 ]          │
│            [ResizeHandle]               │ 6. 底部状态栏（字数/行数/分钟 · 同步灯）+ 反链/跨模块关联区 │
└─────────────────────────────────────────┴────────────────────────────────────────────────────────────┘
```

- **目录树对齐像素**：子节点缩进 `paddingLeft = depth * 14 + 6px`，每层绘制 `1px` 纵向连接引导线（`left: 1 * 14 + 13px`）；选中项左缘贴 `2px` 品牌色竖条；底部 Sticky Dock 永久固定「草稿箱（合并未分类）」与「回收站」不随滚动消失；支持 6 类全场景右键菜单、全向拖拽移动与直接拖入本地 `.md` 导入。
- **全屏幻灯片模式**（NotesSlidesModal · `z-[80]`）：顶部 `h-12` 标题 / 页码 / 总览(G) / 全屏 / 退出栏 + 中央 `max-w-5xl min-h-[68vh]` 舞台卡片 + 底部 `2px` 品牌色进度条。

### 3.3 待办事项工作区（⌘3 · `tasks-view.jsx` + `task-inspector.jsx`）

```text
┌─ [ 自然语言速记: 明天 完成 SBL 压测 !high #sbl ] [优先级+] [ + 新建任务 ] ──────────────┐
│ [可选: 玫瑰红逾期横幅 - 你有 N 条逾期待办 - [逾期一键顺延至今天]]                       │
│ [智能清单*] [优先级*] [状态*] [排序*] [🔍搜索]   [清单 | 排期 | 看板(默认)] [清理完成!]  │
│ 主任务区（flex-1 overflow-auto）                      │ [按需滑出 380px]                   │
│ • 看板(默认): grid-cols-3 gap-4（待办/进行中/已完成，支持拖拽）│ TaskInspector 抽屉             │
│ • 排期时间轴: 已逾期/今天/本周/后续/无截止日 分桶拖拽改期 │ • 标题/描述                    │
│ • 紧凑清单: 单行高密度表                             │ • 4 格优先级分段钮                 │
│ （支持 j/k/Enter/Space/1-4/f 全键盘流 + 卡片番茄钟计时）│ • 重复周期派生                   │
│   [多选时底部居中浮现 z-40 批量完成/改优先级/删除胶囊] │ • 子任务清单                   │
│                                                      │ • 双向关联面板                 │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

### 3.4 收藏链接工作区（⌘4 · `bookmarks-view.jsx` + `bookmark-tools-dialogs.jsx`）

```text
┌─ 书签分组树（可调宽）─┬─ 左: [🔍 实时搜索 (标题/域名/备注/标签)…]   分组名 · 已载/总数条 ───┐
│ [+ 新建分组]          │ 右: [列表|网格] [一键收藏][重复检测][死链体检][导入HTML][+新增]     │
│ ⭐ 常用置顶（秒开）   │ 卡片网格: grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-2    │
│ 📚 全部书签           │ 每张卡含：                                                       │
│  📁 一级目录          │   • 本地代理 Favicon（失败回退首字母）                           │
│   📁 二级子目录       │ [Favicon] 标题（置顶钉）                                         │
│    📁 三级目录        │  等宽域名                                                        │
│           [ResizeHandle]│  备注两行截断、🔗2 #tag ×N 🖊 🗑                                 │
│                       │   • 左: 关联数 + 最多 2 枚 #tag                                │
│                       │   • 右: 置顶/剪藏笔记/复制/编辑/删                             │
│                       │     [ 底部增量分页: 加载更多（默认 60 条/页）]                 │
└───────────────────────┴───────────────────────────────────────────────────────────────┘
```

### 3.5 自由桌面便利贴画布（⌘5 · `stickies-view.jsx`）

```text
┌─ [🟨] [ 随手贴一张便利贴, 按 Enter 立即贴上桌面… ]  [●●●●●● 选色]  [+ 新建便签] ────┐
│ [🔍 搜索便签…]  [全部(N)] [📌置顶] [6色圆点筛选]            [交互提示] [整理排列]     │
│ .geek-grid-bg 自由 2D 空间画布（relative flex-1 overflow-auto）                    │
│ ┌─ [📌 🌐 ●●●●●●  🔖📌📋✅⬆🗑] ────────────────┐  • 绝对定位 (x, y)，默认 280×220px │
│ │ 无边框原地可编辑 textarea                       │  • h-8 彩色拖拽把手（cursor-grab）; │
│ │ (text-[13px] leading-relaxed)                   │    点击置顶 zIndex                 │
│ │ #tag [+标签]          120, 48 / 2m              │  • 6 套暗/亮手调色板，防抖自动保存 │
│ └─────────────────────────────────────────────────┘    + ⌘S                          │
│                                                       • 右边/底边/右下角 3 边缩放    │
│                                                         （210-680 × 150-620）        │
│                                                       • 拖动显坐标 x,y / 缩放显 w×H  │
│                                                         / 平时显相对时间             │
└───────────────────────────────────────────────────────────────────────────────────┘
```

### 3.6 知识图谱工作区（⌘6 · `graph-view.jsx`）

- **布局**：`relative h-full w-full overflow-hidden` 全幅 `.geek-grid-bg` Canvas 2D 画布（收敛 `alpha < 0.004` 自动停帧）。
- **悬浮 HUD（顶部居中 / 左上）**：节点搜索（Enter 定位）+ 力导向 (Force) | 局部雷达 (Radar 1 跳 / 2 跳) 切换 + 实体过滤开关（紫=笔记 / 绿=待办 / 蓝=书签 / 黄=便利贴 / 灰=标签，自动排除 MOC）+ 重置视角。
- **右侧审查栏（点击节点滑出）**：按关系类型分组列出邻接实体并标注 `→ 出链` / `← 反链`，支持「隐式引用一键转正为显式双向关联」。

### 3.7 上下游联络矩阵（⌘7 · `contacts-view.jsx`）

- **顶部双层控制**：上下游方向 Tab + `Internal / External` 红线筛选 + 全局搜索 + `卡片 | 矩阵表` 切换 +「Outlook 批量导入」弹窗 +「导入 8 条示例」。
- **主区**：卡片模式采用 `grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-3.5`，卡内展示多选框、角色 / 团队、实时对方当地时间时钟、10 类渠道一键胶囊与升级路径摘要；表格模式展示全宽矩阵表。
- **抽屉与悬浮条**：点击打开右侧详情 / 升级路径抽屉；多选后底部居中浮现 `z-40` 圆胶囊条一键「复制 Outlook 邮件串（分号分隔）」。

### 3.8 统一资源库工作区（⌘8 · `assets-view.jsx`）

- **三栏自适应架构**：
  1. **左智能集合与分类栏**：7 大集合（全部 / 独立上传 / 笔记附件 / 图片 / PDF 文档 / 未引用孤儿 / SHA-256 重复）+ 自定义分类文件夹；
  2. **主区**：顶部存储统计（含重复可省空间）+ 搜索 + `清理重复` / `勾选孤儿` + 网格 / 表格双视图（整页支持拖拽上传，卡片悬停一键「复制 PNG 位图本体」与「在线预览 PDF」）；
  3. **右资产审查抽屉**：内嵌原图或 PDF 预览（附全屏读 PDF）、一键 WebP 瘦身（`0.82`）、在线重命名自动同步重写笔记正文、分类 / 标签 / 备注与笔记引用追踪列表；删除被引用资源时弹琥珀防误删确认弹窗；底部配多选圆胶囊批量条。

### 3.9 数据统计 (Insights) & 系统设置（⌘,）

- **全宽响应式布局（彻底移除窄居中瓶颈）**：
  - **数据统计**：顶部 `grid-cols-2 md:grid-cols-3 xl:grid-cols-6` 6 栏指标卡 + `lg:grid-cols-12` 推进漏斗与 7 日活跃柱图 + 标签 / 系列分布；
  - **系统设置**：顶部 4 页签（外观 / 存储路径 / 编辑器偏好 / 维护灾备）；主题画廊为 `grid-cols-[repeat(auto-fill,minmax(220px,1fr))]`（16 套主题 3 圆点色板预览）；维护页含 6 列磁盘诊断卡（`xl:grid-cols-6`）、`.history/` 开关与一键清理、全库自包含 ZIP 备份 / 覆盖还原确认弹窗。

### 3.10 数字花园展示门户（`/showcase`）

- **定位**：与工作台工具感区隔的 Editorial Magazine 杂志式阅读布局，仅展示 `isPublic === true` 的公开笔记与随想闪念。
- **结构**：顶部简洁品牌栏（Logo + 书签 / 笔记 / 系列 / 随想导航 + 站内搜索 + 主题切换 +「返回工作台」）→ 中央大留白双栏或单栏专题书架（按系列自动去重聚合、按 `seriesOrder` 连载排序、同名子目录带父级路径消歧）→ 文章详情页居中 `max-w-3xl` 正文 + 右侧浮动大纲 TOC + 文末系列上下篇卡片。

---

## 四、浏览器免安装一键收藏（Bookmarklet + `/clip`）完整设计

### 4.1 设计目标与核心优势

在金融 / 企业办公环境中，Chrome/Edge 浏览器通常由组策略禁用第三方扩展安装。Orbit 采用 **零扩展 Bookmarklet + 独立轻量级 `/clip` 微窗口** 方案：

- **零安装成本**：仅需把一个按钮拖拽到浏览器书签栏，无需任何插件审批或后台常驻内存；
- **动态 Origin 自适应**：自动读取当前 `window.location.origin`（默认 `http://localhost:5800`），换端口或内网地址均无缝生效；
- **选中即摘录**：收藏网页前用鼠标划选一段文字，自动带入备注框作为阅读摘录；
- **毫秒级防重与秒关**：打开即自动对全库查重，`⌘/Ctrl+Enter` 保存后 `950ms` 自动关闭弹窗回到原网页。

### 4.2 Bookmarklet 载荷代码与 React 19 安全拖拽机制（`bookmark-tools-dialogs.jsx`）

#### 1. 核心载荷生成函数（`buildBookmarkletCode`）

```js
function buildBookmarkletCode(origin) {
  const safeOrigin = String(origin || 'http://localhost:5800').replace(/\/+$/, '');
  return (
    `javascript:(function(){` +
    `var u=encodeURIComponent(location.href);` +
    `var t=encodeURIComponent(document.title||'');` +
    `var s=encodeURIComponent((window.getSelection()?String(window.getSelection()):'').trim().slice(0,400));` +
    `window.open('${safeOrigin}/clip?url='+u+'&title='+t+'&note='+s,` +
    `'orbit_clip','width=480,height=600,menubar=no,toolbar=no,location=no,status=no');` +
    `})();`
  );
}
```

- **抓取三要素**：当前网址 `location.href`、网页标题 `document.title`、鼠标选中文本 `window.getSelection()`（`trim()` 并截断至前 400 字符，避免超长 URL 截断）；
- **弹窗规格**：命名窗口 `orbit_clip`（多次点击复用同一小窗不弹满屏）、尺寸 `480 × 600`、隐藏菜单栏 / 工具栏 / 地址栏 / 状态栏。

#### 2. 安装盒设计（`BookmarkletInstallBox` & `BookmarkletDialog`）

- **React 19 零告警拖拽技巧**：React 19 对 JSX 直接写 `href="javascript:…"` 会抛出安全告警；Orbit 通过 `useRef` 在 `useEffect` 中调用 `dragLinkRef.current.setAttribute('href', code)`，既保持 100% 原生浏览器书签栏拖拽，又做到控制台零告警；
- **防误点引导**：点击该 `<a>` 标签时 `e.preventDefault()` 并弹出 Toast 提示「请直接按住此按钮拖拽到浏览器顶部的书签栏」；
- **布局组成（弹窗 `max-w-md`）**：
  1. 品牌色虚线拖拽盒（`border-dashed border-brand/50 bg-brand/8 py-5`），居中放置 `cursor-grab hover:scale-105` 的 `📌 收藏到 Orbit` 主色按钮；
  2. 3 步极简图文指引卡（附 `<kbd className="kbd-cap">Ctrl+Shift+B</kbd>` 与 `<kbd className="kbd-cap">Ctrl+Enter</kbd>` 实体键帽）；
  3. 底部双兜底动作：左 `预览 /clip 弹窗`（直接开 Demo 测试）+ 右 `复制 Bookmarklet 代码`（方便企业受限浏览器手动新建书签粘贴 URL）。

### 4.3 `/clip` 独立收藏微窗口详细布局与交互流（`app/clip/page.jsx`）

独立路由 `app/clip/page.jsx`（包裹在 `<Suspense>` 中，脱离主工作台侧栏与顶栏，专为 `480×600` 弹窗优化）：

```text
┌─ [Orbitlogo 20px] Orbit Quick Clipper  主工作台 ↗ ───────┬─ 窗口尺寸 480 × 600 ──────┐
│                                                          │ ← 极简顶栏                │
│                                                          │  (border-b bg-surface/80) │
│ [可选·实时查重琥珀警示条]                                 │ ← URL 200ms 防抖查重命中   │
│  ⚠ 该网址已在你的书签库中                                 │   时出现，显示已有标题     │
│  已有标题: xxx · 分组: Work / SBL                         │   + 已有分组名             │
│ 网址（URL）                                               │                           │
│ [ https://…  (font-mono, h-8)                         ]  │                           │
│ 标题（autoFocus）                                         │                           │
│ [ 网页标题…  (font-medium, h-8)                       ]  │                           │
│  ↳ 全局标签（逗号分隔）                                   │                           │
│ [ devops, docs, reading (font-mono, h-8)              ]  │                           │
│ 摘录 / 备注（可选）                                       │                           │
│ [ 网页选中的前 400 字自动填在这里… (rows=2)           ]  │                           │
│ 📁 选择分组（已选数）                        [📌 常用置顶]│                           │
│ 🔍 筛选分组… (h-7)                                       │                           │
│ ┌──────────────────────────────┐                       │ ← max-h-36 独立滚动 2 列  │
│ │ 📁 Work / SBL   📁 Cloud / GCP│                       │   分组池：点击多选，选中态 │
│ │ 📁 AI & Tools   📁 Docs       │                       │   bg-brand/15，最多展示   │
│ └──────────────────────────────┘                       │   前 60 匹配项            │
│ ⌘+Enter 快速保存    [取消] [📌 收藏到Orbit]              │ ← 底部操作栏（border-t pt-3）│
└───────────────────────────────────────────────────────────────────────────────────┘
```

#### 核心交互状态机

1. **初始化预填**：从 `useSearchParams()` 自动读取 `url`、`title`、`note`，同时异步拉取 `GET /api/groups` 并用 `buildTree` + `flattenTree` 展平为带完整 父 / 子 路径（`pathLabel`）的分组列表；标题框默认 `autoFocus`。
2. **全库实时防重校验**：监听 `url` 变化（合法 `http(s)://` 且 `200ms` 防抖），请求 `GET /api/bookmarks/duplicates?checkUrl=<encoded>`；若已存在，顶部立即渲染琥珀色警示条，展示原书签标题与所属分组，防止重复收藏。
3. **快捷提交与自动闭窗**：
   - 支持表单按钮提交或任意位置按 `⌘/Ctrl + Enter`；
   - 发送 `POST /api/bookmarks`（携带 `title`、`url`、`note`、`groupIds`、`tags`、`pinned`）；
   - 成功后切换为 **居中绿色成功态卡片**（`CheckCircle2` +「已成功收藏到 Orbit!」+ 标题回显 +「关闭窗口 / 打开 Orbit」按钮），并在 `950ms` 后检测 `window.opener || window.history.length <= 2` 自动调用 `window.close()` 归还焦点给原浏览器标签页。

---

> 转写说明：本文档按 7 张截图逐章还原，包含 7 幅 ASCII 线框图与 1 段 `buildBookmarkletCode` 代码块；表格中的枚举竖线已转义。代码块按截图原样照录（含模板字面量与字符串拼接混排、`&note=` 参数名）；1.1 表中「4 枚快捷新建」仅列出 3 枚色值标注，属原文表述，未作推测补全。
