# Orbit 产品设计与系统架构全景文档

> 版本：Orbit v4.1.0
>
> 本文档描述当前仓库中已经落地的实现：数据结构、API 契约、核心引擎、前端架构、安全基线与验证方式。可复刻规范见 `docs/readonly/ORBIT_REPRODUCIBLE_SPEC.md`；布局、字体与 Bookmarklet 规范见 `docs/readonly/ORBIT_LAYOUT_TYPOGRAPHY_BOOKMARKLET_SPEC.md`。

## 1. 产品定位

Orbit 是一个 **Local-First、Zero-DB** 的个人知识与效率工作台：Markdown 写作、待办看板、书签管理、自由便利贴、知识图谱、联络矩阵、统一资源库、统计与数字花园全部融合在一个轻量应用里。所有数据都以人类可读的 YAML + Markdown Page Bundle 存放在本地磁盘，天然兼容 VS Code、Obsidian 与 Git。

### 不可妥协的原则

| 原则 | 实现 |
| --- | --- |
| Zero-DB 文件主权 | 没有 SQLite/Postgres/Redis；只有 `orbit.config.yaml` 与 `<dataRoot>/` 下的 YAML/Markdown |
| 隐私默认关闭 | 笔记与便利贴默认私密；`/api/showcase` 在服务端硬过滤；任务与联络人永不进入花园 |
| 可重建索引 | `notes/metadata.yaml` 只是缓存；每篇 `index.md` 的 Frontmatter 保存标题、标签、系列、公开状态与关联 ID |
| 防丢数写入 | 所有分域 YAML 采用 `.tmp -> fsync -> rename` + `.bak` 镜像 + 损坏隔离自愈 + 防空库断路器 |
| Git / AI 原生 | YAML 按 id 确定性排序；`fs.watch` 监听外部写入的裸 `.md` 并自动规整为 Page Bundle |
| 默认本机安全 | 默认监听 `127.0.0.1:5800`；`proxy.js` CSRF 守卫；局域网模式令牌鉴权；服务端抓取 SSRF 防护 |

## 2. 技术栈

- **Next.js 16（App Router）+ React 19 + TypeScript 5.7（渐进式，`allowJs`）**
- **Tailwind CSS v4** + CSS Custom Properties（16 套主题、8 套强调色、3 套内容字体）
- **CodeMirror 6**（`@codemirror/lang-markdown`、`language-data`、autocomplete/search）
- **marked v15 + highlight.js（slim lib/common）+ KaTeX 0.16 + Mermaid 11**
- **js-yaml**（全部以 `JSON_SCHEMA` 读写，避免把 `2026-12-29` 这类日期误解析为 Date）
- **lucide-react** + **sonner**
- **Node.js 原生测试（`node --test`）** 与 **Playwright E2E**

## 3. 目录结构

```text
orbit/
├─ app/
│  ├─ layout.jsx / globals.css / page.jsx
│  ├─ showcase/page.jsx            # 数字花园（独立展示门户）
│  ├─ clip/page.jsx                # Bookmarklet 落地页
│  └─ api/                         # 57 个 REST / SSE 路由
├─ components/
│  ├─ codemirror-markdown.jsx      # CM6 封装（斜杠菜单、双链补全、粘贴图片/HTML）
│  ├─ markdown-preview.jsx         # 缓存渲染 + Mermaid/查询块 + 双链点击
│  ├─ mermaid-diagram.jsx          # 串行渲染队列 + 交叉观察懒渲染 + SVG LRU
│  ├─ garden/                      # 数字花园阅读器与卡片
│  ├─ ui/                          # Button/Input/Badge/Dialog/Drawer/Confirm… 基础原语
│  └─ workbench/                   # 10 大视图 + 外壳 + 命令面板 + 上下文
├─ lib/
│  ├─ config.js / fs-safe.js       # 配置、路径解析、原子写与 YAML 自愈
│  ├─ store/core.js                # 写锁、mtime 指纹缓存、合并刷盘、4 层可靠性
│  ├─ store/{notes,bookmarks,tasks,stickies,contacts,assets,graph,backup}.js
│  ├─ search-index.js / search-engine.js
│  ├─ orbit-query.js / markdown-render.js / markdown-lexer-cache.js
│  ├─ notes-watcher.js / git-vault.js / net-safety.js / zip.js
│  ├─ task-parser.js / contact-utils.js / keywords.js / web-clipper.js
│  └─ api.js / themes.js / i18n.js / http.js
├─ tests/                          # 10 套隔离的 Node 测试（63 个用例）
├─ e2e/                            # Playwright 冒烟测试
├─ scripts/{check-imports.mjs, run-lan.mjs}
├─ proxy.js                        # 全局 CSRF + LAN 令牌守卫
├─ orbit.config.yaml
└─ data/                           # 默认数据根目录（已被 .gitignore 忽略）
```

## 4. 本地存储与可靠性

### 4.1 目录布局

```text
<dataRoot>/
├─ bookmarks/bookmarks.yaml (+.bak) + favicons/
├─ notes/
│  ├─ metadata.yaml (+.bak)        # folders + notes（可重建缓存）
│  ├─ .trash/<noteId>/             # 逻辑回收站的物理目录
│  └─ <目录>/<子目录>/<标题>/
│     ├─ index.md                  # Frontmatter + 正文（唯一真相）
│     ├─ assets/                   # 本篇专属图片与附件
│     └─ .history/                 # 可选滚动快照（最多 20 份）
├─ tasks/tasks.yaml (+.bak)
├─ stickies/stickies.yaml (+.bak)
├─ contacts/contacts.yaml (+.bak)
└─ assets/
   ├─ metadata.yaml (+.bak)
   └─ YYYY/MM/<id>-<slug>.<ext>
```

配置 `storage.dataRoot` 支持相对/绝对路径；`storage.notesDir` / `bookmarksDir` 可独立覆盖。`ORBIT_CONFIG_FILE` 环境变量用于测试与 E2E 隔离。

### 4.2 四层可靠性（`lib/fs-safe.js` + `lib/store/core.js`）

1. **原子写**：`open -> write -> fsync -> close -> rename`，Windows 上遇到 EPERM/EBUSY 时回退直写并清理临时文件。
2. **`.bak` 镜像**：覆盖非空分域 YAML 前复制旧文件。
3. **损坏隔离 + 自愈**：解析失败时将坏文件另存为 `<file>.corrupt.<ts>`，并从 `.bak` 恢复写回主文件。
4. **防空库断路器**：任何列表从 `>=10` 条变 `0` 且未显式 `allowEmptyWipe` 时拒绝写入；**先持久化、后更新内存缓存**，被拒绝的写入不会污染缓存。

其他机制：

- **进程级单例**（`globalThis.__ORBIT_STORE_SYNC__`）：写队列、写锁深度、待刷盘域、storeVersion。Next 的每个路由是独立编译 chunk，状态必须挂在全局。
- **`mtimeMs:size` 文件指纹**：只比较 mtime 在粗粒度文件系统上会漏检同毫秒写入。
- **350ms 合并刷盘**：`updateNote` 等高频写入可 `deferFlush`，读取走"Read-Your-Own-Writes"；ZIP/Git 前强制 `flushPendingDiskWrites()`。
- **YAML Schema**：读写统一 `JSON_SCHEMA`，`dueDate` 等纯日期字段永远保持字符串。

### 4.3 笔记引擎

- **Page Bundle 标题策略**：`computeBundleDir` 基于目录链 + 安全标题生成，冲突自动加 `-2`；重命名/移动/删目录同步移动物理目录并重写全库 `[[wiki 双链]]`。
- **目录 MOC**：每个目录自动绑定一个 `folderIndex: true` 的 `00-<目录名> · 目录总览` 笔记；受控区块由 `<!-- orbit:folder-index:start/end -->` 锚点维护，锚点外内容原样保留。子目录建好 MOC 后，父目录的 `orbit://folder/` 链接自动升级为双链。
- **读时自愈**：`getNote()` 读取 `index.md` 的 mtime，发现 Frontmatter 与索引不一致时以磁盘为准回写索引（标题、公开状态、系列等）。
- **外部文件同步**：`lib/notes-watcher.js` 监听 `notesDir`，650ms 防抖后 `rebuildNotesIndexFromDisk()`：
  - 裸 `*.md` 自动提升为 `<name>/index.md`，补齐 Frontmatter/摘要/关键词，标题取首个 H1 或文件名；
  - 从磁盘目录补齐缺失的 folder 记录与 MOC；
  - 过滤 `.tmp/.bak/.corrupt/.history/.trash/.git/metadata.yaml/assets`；
  - 2 秒内部写入屏蔽窗，避免自写回声；
  - 若递归 `fs.watch` 不可用，降级为 2 秒轮询。
- **回收站**：`deleteNote` 将目录移动到 `notes/.trash/<id>/`；`restoreNote` 还原到原目录或草稿箱；`emptyTrash` 物理删除。
- **每日日记**：`POST /api/notes/daily` 幂等创建/打开 `YYYY-MM-DD`，自动复用 `06-Daily`/`07-Daily`/`日记`，双向关联今日到期与逾期任务。
- **统一资源库引用同步**：重命名/替换为 WebP 后自动重写所有笔记正文中的旧路径；反向引用 `usedByNotes` 动态计算；孤儿扫描覆盖未引用笔记附件与未引用资源库文件。

## 5. 全量 API 契约（57 个路由）

| 模块 | 路由 |
| --- | --- |
| 聚合与系统 | `GET /api/workbench`（ETag）、`GET /api/showcase`（隐私过滤，`?includePrivate=1` 仅环回）、`GET /api/events`（SSE）、`POST /api/query`、`GET /api/graph`、`GET/PUT /api/settings`、`POST /api/settings/actions`、`GET /api/git/status`、`POST /api/git/sync` |
| 笔记 | `GET/POST /api/notes`、`GET/PUT/DELETE /api/notes/[noteId]`、`POST /api/notes/[noteId]/restore`、`DELETE /api/notes/trash`、`POST /api/notes/daily`、`POST /api/notes/import`、`GET /api/notes/[noteId]/backlinks`、`GET /api/notes/[noteId]/export`、`GET /api/notes/[noteId]/export-zip`、`GET/POST/DELETE /api/notes/[noteId]/assets`、`GET /api/notes/[noteId]/assets/[filename]`、`GET/POST /api/notes/[noteId]/history`、`DELETE /api/notes/history`、`GET /api/notes/[noteId]/git-history`、`GET/POST /api/note-folders`、`PUT/DELETE /api/note-folders/[folderId]`、`POST /api/note-folders/[folderId]/index` |
| 待办 | `GET/POST /api/tasks`、`GET/PUT/DELETE /api/tasks/[taskId]`、`POST /api/tasks/batch`、`POST /api/tasks/clear-completed`、`GET/POST /api/task-lists`、`PUT/DELETE /api/task-lists/[listId]` |
| 书签 | `GET/POST /api/bookmarks`、`GET/PUT/DELETE /api/bookmarks/[bookmarkId]`、`GET/POST /api/groups`、`PUT/DELETE /api/groups/[groupId]`、`POST /api/bookmarks/metadata`、`POST /api/bookmarks/import-html`、`GET/POST /api/bookmarks/duplicates`、`POST /api/bookmarks/check-links`、`POST /api/bookmarks/clip-note`、`GET /api/favicon` |
| 便利贴 | `GET/POST /api/stickies`、`PUT /api/stickies/layout`（批量位置/尺寸，不更新内容时间）、`PUT/DELETE /api/stickies/[stickyId]`、`POST /api/stickies/[stickyId]/convert` |
| 联络人 | `GET/POST /api/contacts`、`PUT/DELETE /api/contacts/[contactId]`、`POST /api/contacts/parse-emails` |
| 资源库 | `GET/POST/PUT/DELETE /api/assets`、`GET /api/assets/files/[...relPath]`、`POST /api/uploads`、`GET /api/uploads/[filename]` |
| 备份 | `GET /api/export`、`POST /api/import`、`POST /api/restore`、`GET/POST /api/backup/zip` |

统一响应：JSON 错误为 `{ error, code }` + 恰当 HTTP 状态码；`handle()` 包装器捕获异常。`/api/workbench` 与 `/api/showcase` 支持 `ETag`/`If-None-Match -> 304`。

### 关键行为细节

- **所有写接口都经过 `updateDomains` 写锁**；跨域联动（笔记 ↔ 书签 ↔ 待办的双向关联、MOC 刷新）与数据变更在同一把锁内完成。
- **SSE**：`/api/events` 用 `ReadableStream` 实现，25s 心跳；`notes-synced` 事件携带重建统计；前端收到后静默刷新（正在编辑的脏草稿不会被覆盖）。
- **ZIP 备份**：自研 `lib/zip.js`（zlib，UTF-8 文件名，CRC 校验，防 Zip-Slip）；导出含 `_orbit/manifest.json`；还原前自动生成 `${dataRoot}.pre-restore-<ts>` 回滚快照。
- **Git**：`execFile('git', args)` 参数化调用；提交失败若因缺少身份则回退 `-c user.name=Orbit -c user.email=orbit@local`；`git log --follow` 与 `git show <hash>:<path>` 提供单篇历史。

## 6. 引擎与算法

### 6.1 高级搜索

- `parseQuery()`：空格多词 AND、`"精确短语"`、`-排除词`、`tag:` / `#tag`、`title:`、`folder:` / `group:` / `list:`、`series:`、`status:`、`priority:`、`is:public|private|pinned`。
- 打分：精确标题 > 标题包含 > 标签 > 关键词/正文频次 > URL/目录；14 天内活跃内容微调靠前。
- `InvertedIndex`：CJK bigram + Latin trigram（含完整词），`O(1)` 增量维护；1000 篇文档暖机查询中位数 < 1ms。
- 前端命中 3 个入口：全局命令面板（⌘K，跨 5 个模块）、笔记列表搜索、书签搜索。

### 6.2 `orbit-query` 声明式查询

`key: value` 每行一条，`#`/`//` 注释，零 eval。支持 `type`（notes/tasks/bookmarks）、`title`、`folder`（递归、排除回收站与 MOC）、`group`（递归）、`list`、`series`、`tag(s)`（多标签 AND）、`status`（open/todo/in_progress/done/overdue）、`priority`、`pinned`、`public`、`q`、`sort`、`limit`（钳制 1..50）。未知字段/类型/值显式报错。笔记中的 ` ```orbit-query ` 代码块在预览中动态执行并渲染为表格。

### 6.3 Markdown 渲染链

- `renderMarkdown()`：先保护数学公式与 `[[wikilinks]]`（代码块/行内代码内不处理），再交给 marked；自定义 renderer 处理代码高亮（slim highlight.js）、Mermaid/查询块占位、带唯一 id 的标题、外链 `target=_blank`、表格包裹。
- Callout（`> [!NOTE]` 等 9+ 类型）后处理为带图标的彩色提示框；HTML 经过 sanitize（移除 script/iframe/event handler）。
- `renderMarkdownCached()`：60 条 LRU，长文再次渲染直接命中；`extractToc()` 与渲染器使用同一 slug 规则。
- Mermaid：全局串行队列（避免 v11 全局 DOM 竞争）、IntersectionObserver 延迟渲染、120 条 SVG LRU。
- 预览交互：wikilink 点击直达、`orbit://folder` 目录芯片、代码块复制、动态查询填充。
- 编辑器：斜杠菜单（标题/待办/引用/代码/Mermaid/KaTeX/查询块/表格/Callout/资源/预览）、`[[` 双链补全、内部复制识别、外部 HTML 粘贴转 Markdown、图片粘贴上传（>300KB 自动 WebP）。

### 6.4 其他

- **任务自然语言解析**：今天/明天/后天/下周五/`3天后`、`!high|medium|low`、`#tag`、每天/每周/每月/工作日。
- **循环任务**：完成时自动生成下一次任务并重置子任务。
- **Web 剪藏**：`safeFetchExternal` 抓取 → 去脚本/导航/页脚 → `html-to-markdown` → 笔记。
- **书签 HTML 导入**：解析 Netscape 书签树（H3/DL/A + TAGS 属性），按层级建组、URL 去重。
- **死链体检**：8 并发 HEAD/GET 探测，跟随重定向，逐跳校验。
- **节点图谱**：笔记/书签/待办/标签/目录五类节点；Wikilink、显式关联、层级边；画布 2D 力导向 + >260 节点空间哈希网格。

## 7. 前端架构

### 7.1 外壳与状态

- `components/workbench/workbench-context.jsx`：加载 `/api/workbench?full=1`（ETag 缓存）、应用主题、订阅 SSE、导航状态（`view` 与 URL hash 双向同步，首屏直接按 hash 恢复视图；全局标签筛选 `tagFilter`）。
- `components/workbench/workbench-shell.jsx` + `sidebar-nav.jsx` + `resize-handle.jsx` + `components/theme-switcher.jsx`：左侧全高可拖拽/折叠手风琴侧栏（默认 212px，168–300px，`orbit:sidebarWidth`）、右侧 `h-10` 顶栏（全局搜索 / 标签筛选 / 快捷创建 / 数字花园 / 主题切换器）、⌘K 命令面板。
- `components/workbench/stickies-view.jsx`：Windows Sticky Notes 式自由桌面（绝对定位 + pointer 拖动/三边缩放 + zIndex 置顶 + 6px `.geek-grid-bg` 点阵画布 + 一键整理/撤销），几何字段持久化到 Sticky（`x/y/width/height`），批量保存走 `PUT /api/stickies/layout`。
- `components/workbench/notes-explorer-rail.jsx` + `note-editor-toolbar.jsx`：笔记 Studio 目录树/底部 Dock/附件子树/右键菜单/拖拽，以及 `relative z-30` Markdown 工具栏（6×6 表格、Callout、书签速插）。
- 快捷键：`⌘K` 命令面板、`⌘1..8` 切换模块、`⌘,` 设置、`⌘S` 保存当前笔记。
- `workbench-shell.jsx`：全高分类侧栏（Orbit 品牌、目录、标签、Git/备份/设置）+ 右侧顶栏（全局搜索、标签筛选、快捷创建、数字花园、主题）+ 移动端抽屉导航 + 视图路由。所有视图最大宽度/内边距一致，260px 宽度下无横向溢出。

### 7.2 视图

| 视图 | 组件 | 要点 |
| --- | --- | --- |
| 今日执行台 | `dashboard-view.jsx` | 正在进行/建议焦点大卡（子任务直勾、关联上下文、完成/开始/暂停）、逾期今日高优队列、置顶便利贴、最近续写、常用书签 |
| 个人笔记 | `notes-view.jsx` 等 6 个文件 | 目录树 + 列表 + 编辑器三栏；多标签页；知识库首页 Bento；目录 MOC；分屏双向滚动同步；模板；版本历史（本地快照 + Git，逐行红绿 diff）；反链抽屉；附件抽屉；全屏幻灯片；禅模式；拖拽移动/回收 |
| 待办 | `tasks-view.jsx` + `task-inspector.jsx` | 看板/清单/日历；拖拽改状态；自然语言快速添加（实时解析预览）；清单管理；详情抽屉（子任务、循环、关联）；清理已完成 |
| 收藏链接 | `bookmarks-view.jsx` + `bookmark-tools-dialogs.jsx` | 分组树；卡片/紧凑；分页；元数据抓取；HTML 导入；重复合并；死链体检；剪藏；Bookmarklet 弹窗 |
| 自由便利贴 | `stickies-view.jsx` | Windows Sticky Notes 式自由桌面（拖动/缩放/置顶/一键整理/撤销）；6 色筛选；内联自动保存与 Ctrl/⌘+S；置顶/公开；转笔记/转任务；服务端筛选 |
| 知识图谱 | `graph-view.jsx` | 全局 / 1°–2° 焦点雷达；物理冷却后停止 RAF；缩放、拖拽、悬停、点击路由；类型显隐；节点列表抽屉 |
| 联络矩阵 | `contacts-view.jsx` | 卡片/表格；分组筛选；10 种渠道直达与复制；当地时间；多选分号群发串；邮箱串解析；详情抽屉 |
| 个人资源库 | `assets-view.jsx` | 分类 + 搜索；拖拽上传；预览；元数据编辑；反向引用；复制 Markdown；重命名/WebP 瘦身；孤儿清理 |
| 数据统计 | `insights-view.jsx` | 手写 SVG 14 天趋势图；标签云；系列/目录分布；任务完成状态；最近活动；存储占用 |
| 系统设置 | `settings-view.jsx` | 16 主题预览、强调色、字体、语言；数据路径探针与迁移；编辑器偏好；历史/索引维护；JSON/ZIP 备份还原；Git 初始化与同步 |
| 数字花园 | `app/showcase/page.jsx` + `garden-*` | 杂志式首页/文章/专题/闪念/收藏；沉浸阅读器（3 档宽度、3 档字号、目录/系列面板、进度条、上下篇）；`?note=` 深链（兼容旧 `?post=`）；`?private=1` 仅环回预览；公开模式禁用 `orbit-query` 防止私密数据泄露 |

### 7.3 设计系统

- 16 套主题（11 暗 + 5 亮）通过 `[data-theme]` 提供语义变量：`--background/--surface/--card/--surface-elevated/--muted/--muted-foreground/--border/--foreground/--brand/--brand-hover/--brand-foreground/--destructive/--success/--warning/--code-bg/--glow-a/--glow-b`。
- 8 套强调色通过 `html[data-accent]` 覆盖 `--brand`；3 套正文字体通过 `data-font` 切换（正文/预览/编辑器共用 `--content-font`）。
- `THEME_BOOT_SCRIPT` 在水合前应用 localStorage 中的主题，避免闪烁。
- 组件原语位于 `components/ui/`：Button/IconButton、Input/Textarea/Field、Badge/Chip、Segmented、Switch/Select/Spinner/EmptyState/SectionTitle/Kbd、Modal/Drawer/ConfirmDialog。
- 无障碍：语义按钮、aria-label、键盘支持（命令面板 ↑↓↵、幻灯片 ←→/G/Esc、标签页右键菜单、对话框 Esc + 自动聚焦）、`prefers-reduced-motion` 降级、焦点可见。

## 8. 安全基线

1. **CSRF**（`proxy.js`）：写方法请求若 `Sec-Fetch-Site: cross-site` 或 `Origin` 主机与 `Host` 不符则 403（覆盖无预检的 multipart 表单）。
2. **局域网模式**：`scripts/run-lan.mjs` 注入 `ORBIT_LAN_MODE=1`，`isLoopbackHostHeader()` 恒为 false 防 Host 伪造；设置 `ORBIT_LAN_TOKEN` 时非环回请求需携带 `x-orbit-token`/Cookie（`?token=` 一次换取 HttpOnly Cookie）。
3. **SSRF**：所有服务端 fetch 走 `safeFetchExternal`（逐跳校验重定向、拒绝回环/链路本地/云元数据/组播、凭据 URL、非 http(s) 协议、响应体大小上限）。
4. **静态内联资源**：`/api/notes/[id]/assets/[name]`、`/api/assets/files/[...]`、`/api/uploads/[name]`、`/api/favicon` 统一 `X-Content-Type-Options: nosniff` + 严格 CSP（图片 sandbox，SVG 禁止脚本，PDF 仅 `frame-ancestors 'self'`）；路径校验拒绝 `..`、`%`、冒号、控制字符，并二次 `path.resolve` 检查。
5. **隐私过滤**：`GET /api/showcase` 只输出公开笔记/便利贴与置顶书签；`includePrivate=1` 仅在环回 Host 时生效；任务与联络人结构上不进入响应。
6. **HTML 清洗**：Markdown 渲染结果移除 `<script>/<iframe>/<object>/<embed>/<form>`、`on*` 事件与 `javascript:` 协议。
7. **ZIP 安全**：路径归一化拒绝 `..`；限制条目数与解压总大小；CRC 校验；JSON 解析与还原异常显式报错。
8. **配置路径**：PUT 设置更改 dataRoot 前探针可写；迁移拒绝覆盖非空目标目录。

## 9. 性能

- **搜索**：倒排索引增量维护；1000 文档暖机查询（CJK bigram/Latin trigram 交并）实测亚毫秒级。
- **写入**：350ms 合并刷盘 + 只序列化变更域；读请求命中内存缓存。
- **渲染**：Markdown 结果 LRU、Mermaid 懒渲染 + SVG LRU、KaTeX/高亮按需、预览回调稳定。
- **前端**：侧边栏列表/主页悬停 65ms 预取正文并去重；ETag 304 复用 `/api/workbench` 载荷；图谱物理冷却后停止 RAF；工作台壳在移动端按需挂载抽屉。
- **测试基线**：`tests/search-engine.test.mjs` 与 `tests/perf-engines.test.mjs` 对 1000 篇索引建立与查询延迟做上限断言。

## 10. 运行、构建与验证

```bash
npm install
npm run dev        # http://127.0.0.1:5800 （数据目录默认 ./data）
npm run dev:lan    # 0.0.0.0:5800，支持 ORBIT_LAN_TOKEN
npm run build && npm run start
npm run check      # 静态导入 / Hook / JSX / 动态路由冲突 / 瘦身约束检查
npm test           # 10 套 Node 隔离测试
npm run test:e2e   # Playwright 冒烟（首次需 npx playwright install chromium）
```

当前仓库基线：`npm run check` 0 错误 0 告警；`npm test` 10 个测试文件 63 个用例全部通过；`npm run build` 成功生成 57 个 API 路由与 `/`、`/showcase`、`/clip` 页面。E2E 使用临时 `ORBIT_CONFIG_FILE`（`.orbit-e2e/`，已被 .gitignore 忽略）与 `5819` 端口隔离，不接触 `data/`。

> 附带说明：仓库内 `data/` 可放置任意示例数据，删除后重启会重新生成默认目录（`00-Inbox`、`01-Projects`、`06-Daily`）与默认清单。所有示例内容都只是普通 Page Bundle / YAML，可像任何本地文件一样删除或换用 Git 管理。

## 11. 与规划稿的差异（如实记录）

- 规范第 8 节提到"16 套预设主题"，而 README 旧版写"12 套"；本实现按规范落地为 **16 套**（11 暗 + 5 亮），README 已同步更新。
- 规划中的 `components/ui/` Radix 原语被替换为零依赖的本地可访问原语（Radix 依赖仍保留在 `package.json`，可按需替换），以减少客户端包体与样式变量冲突。
- 笔记顶部多标签页上限为 12 个（规划为 8 个）。
- 独立资源库的 WebP 转换采用浏览器 Canvas（与规划一致），后端仅接收转换后的 Base64。
- `orbit-query` 在公开数字花园中默认不执行，避免通过查询块绕过隐私过滤。
