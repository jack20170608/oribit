# Orbit

> Local-First All-in-One 个人知识与效率工作台（v4.1.0）
>
> 集 Markdown 写作工作室、千级书签管理、多视图待办、桌面便利贴、知识图谱、上下游联络矩阵、个人媒体资源库与个人数字花园（`/showcase`）于一体。
>
> 零外部数据库，全部数据以人类可读的 Page Bundle Markdown + 5 大分域 YAML 存储在本地磁盘，数据主权 100% 归你所有。

## 核心模块与特性

## 界面与主题系统（v4.1 UI）

- **框架**：Next.js App Router + Tailwind CSS v4 + Lucide 图标 + Radix UI 原语（Dialog / AlertDialog / Slot / Tabs）。
- **16 套 CSS Custom Property 主题**：`linear-dark`（默认）、`linear-midnight`、`linear-graphite`、`raycast-dark`、`tokyo-night`、`nord-frost`、`catppuccin-mocha`、`rose-pine`、`emerald-noir`、`warm-dark`、`obsidian-oled` + 5 套亮色主题；业务组件不写死具体色值，全部消费语义 Token。
- **桌面级三层框架**：`h-screen w-screen overflow-hidden`，左侧全高可拖拽折叠手风琴侧栏（默认 212px，拖拽 168–300px，折叠 48px，`localStorage['orbit:sidebarWidth']` 持久化；顶部 Orbit 品牌 + 发光选中竖条、悬停联动、全局标签池、Git 同步胶囊、ZIP/JSON 备份、数据统计、系统设置）+ 右侧 `h-10` 顶栏（全局搜索 / 命令面板 ⌘K、标签筛选、+便签 +待办 +书签、数字花园、主题切换器）+ 无双滚动条主画布。
- **笔记 Studio**：双栏目录树 / 多标签 / 元信息卡片（完整目录路径、逗号标签、系列自动序号、关键词）/ `relative z-30` 工具栏（6×6 表格选择器、Callout 6 模板、书签速插、查找替换、行号开关、大纲抽屉、导出 .md/.zip、编辑/分屏/预览、禅模式）/ 交互 Checklist 预览 / Mermaid 灯箱与 PNG 导出 / 全屏暗黑幻灯片。
- **数字花园**：`/showcase` 编辑部杂志风；`?note=<id>` 直达阅读抽屉（兼容旧 `?post=`），`?private=1` 与「显示私密」锁仅本机生效；系列卡 6px 书脊条；阅读抽屉支持标准 / 宽屏 / 极宽三档。


| 快捷键 | 模块 | 核心能力 |
| --- | --- | --- |
| ⌘1 | 今日执行台（Focus Home） | 去虚荣 KPI 化行动首页：正在进行焦点大卡（首页直勾子任务 + 关联笔记/书签上下文 + 一键完成）、逾期/今日截止与高优队列（一键 ▶ 开始）、极简手边笔记/便签/常用书签；全库数据统计独立收纳于左下角「数据统计 · Insights」 |
| ⌘2 | 个人笔记（Notes） | Linear/Obsidian 级双栏 Studio：可拖拽目录树（默认折叠、1px 引导线、选中 2px 品牌竖条、MOC 微点、右键六类菜单、全向拖拽、懒加载附件子树、常驻草稿箱/回收站 Dock）+ CodeMirror 6 内核 + 顶部 8 篇多标签页 + 目录主页（MOC）纯预览导航 + 精准行号双向同步滚动 + `/` Slash 菜单 + `[[wiki 双链]]` 自动补全（改标题自动全库同步所有双链）+ KaTeX 数学公式 / Mermaid 流程图 / Highlight.js / 可折叠 Callout / 6×6 可视化表格插入 + 今日日记（Daily Note）+ 9 套专业模板（含 ADR / Brag Doc / Postmortem）+ 本地滚动版本历史 & 逐行红绿 Diff + 外部编辑器 Frontmatter 读时自动自愈 |
| ⌘3 | 待办事项（Tasks） | 清单 / 拖拽看板双视图、子任务行内展开、重复任务规则、截止提醒与跨模块双向关联 |
| ⌘4 | 收藏链接（Bookmarks） | 支持 1,500+ 书签分页按需加载、嵌套目录、浏览器 HTML 导入、Bookmarklet 免安装一键收藏（`/clip`：自动带入标题与选中摘录、200ms 实时防重、多分组选择、常用置顶、⌘/Ctrl+Enter 保存）、重复链接无损合并、一键剪藏网页正文为本地离线笔记、8 并发死链体检 + Wayback 存档找回 |
| ⌘5 | 自由便利贴（Stickies） | Windows Sticky Notes 式自由桌面：点阵画布上任意拖动标题栏移动、拖右边/下边/右下角缩放（210–680 × 150–620）、点击置顶、位置/尺寸自动持久化，一键「整理排列」按实际宽高 gap 16px 自动换行平铺（可撤销）；「新建便利贴」直接生成空白卡片并聚焦输入、6 色筛选、内联自动保存、改色/标签/置顶/公开、复制、一键转待办/长笔记，支持发布为数字花园「随想闪念（Sparks）」 |
| ⌘6 | 知识图谱（Graph） | 高清 Canvas 2D 引擎（>260 节点自动切换 Spatial Hash Grid 空间网格物理算法，支持千级节点流畅交互）+ 全局力导向 & 1°/2° 焦点雷达双模式 |
| ⌘7 | 联络矩阵（Contacts） | 面向企业/团队协作的绝对私密上下游通讯录（支持上游/下游/同级、Internal/External、Team/Person、10 类渠道含 Email/Symphony/Teams/Zoom/Slack、Outlook 邮箱串批量解析、多选一键复制分号群发串、⌘I 实时对方当地时间、⌘K 回车秒复制首选渠道） |
| ⌘8 | 个人资源库（Assets） | 全屏三栏 Eagle 级媒体与附件库：统一纳管独立资料与笔记 `./assets/`、整页拖拽上传、自定义分类/标签/搜索备注、PDF 在线内嵌预览、一键复制图片本体到剪贴板、在线重命名 & 零依赖浏览器原生 WebP 瘦身（均自动同步重写笔记正文）、SHA-256 重复文件去重、反向引用笔记追踪与防误删守卫；写作时支持 `/asset` 速插与右侧停靠非遮挡资源抽屉（含粘贴 >300KB 截图自动转 WebP） |
| 顶栏右上 | 个人数字花园（`/showcase`） | 独立 Presentation 展示态：四页签胶囊导航（首页 / 文章专栏 / 随想闪念 / 精选收藏）、8/4 杂志首页、专题书脊卡片（6px 渐变书脊 + SERIES 徽标 + 前 3 章直达）、本机静默主题切换与「显示私密」锁、3 档自适应栏宽阅读器（标准 / 宽屏 / 极宽）（进度条/Sticky TOC & 系列章节切换/文末上下篇连读/双链漫游）、Sparks 瀑布流与精选收藏；默认服务端隐私过滤（`/api/showcase`）仅暴露 `isPublic: true` 内容，联络矩阵永不暴露 |
| ⌘, | 系统设置（Settings） | 16 套精选主题（11 深色含 Nord/Catppuccin/Rosé Pine/OLED + 5 浅色含抹茶护眼/晨曦粉白）+ 8 种自定义强调色 + 3 套全局字体（现代无衬线 / 书卷衬线体 / 极客等宽体，`localStorage['orbit:font']` 首帧恢复） + 自定义存储根目录迁移 + 一键全库 ZIP 快照导出/安全还原 |

## 高级搜索使用方法

Orbit 的高级检索引擎在以下 3 个入口完全通用（直接输入即可生效，无需切换模式）：

- 全局命令面板（⌘K / Ctrl + K）：跨笔记、书签、待办、便利贴与联络矩阵实时联动检索；
- 笔记本搜索栏（⌘2）：检索标题、标签、目录与本地 Markdown 正文全文，并展示命中上下文片段；
- 收藏链接搜索栏（⌘4）：检索书签标题、URL、备注、分组与标签。

### 完整语法速查

| 语法 | 示例 | 说明 |
| --- | --- | --- |
| 空格多词 AND | `限流 令牌桶` | 同时包含所有关键词（不要求连续出现） |
| 引号精确短语 | `"token bucket"` | 完整匹配带空格的连续短语 |
| 排除词（`-`） | `限流 -草稿` | 命中前者但排除包含「草稿」的结果 |
| 按标签（`tag:` / `#`） | `tag:架构`、`#风控`、`-tag:归档` | 筛选或排除指定标签 |
| 限定标题（`title:`） | `title:周报` | 仅匹配标题，忽略正文偶然提及 |
| 限定目录/分组（`folder:` / `group:`） | `folder:日记`、`group:工具` | 仅在指定笔记目录或书签分组内搜索 |
| 公开/私密（`is:`） | `is:public` / `is:private` | 筛选已公开到数字花园或仅本地私密的条目 |
| 置顶（`is:pinned`） | `is:pinned` | 仅查看置顶条目 |

### 实用组合示例

```text
redis 限流 -草稿 tag:架构   # 找「架构」标签下同时涉及 redis 和限流的正式文档
is:public                  # 盘点所有已公开到个人数字花园的文章与随想
folder:工具 docker -旧版    # 在「工具」分组下找新版 docker 书签
清算 symphony              # 在 ⌘K 中查上下游联络人，回车直接复制首选渠道
```

> **排序机制**：自动按 精确标题 > 标题包含 > 标签 > 关键词 > URL/目录 > 正文命中频次 加权排序，近 14 天活跃内容自动微调靠前。

## 本地文件存储结构（Zero-DB）

默认存放在项目 `data/` 目录，可在「系统设置 → 存储路径」或 `orbit.config.yaml` 中将 `storage.dataRoot` 指向任意独立目录（如 `C:\Jack\orbit-data`），天然兼容 VS Code、Obsidian 与 Git 同步（所有分域 YAML 均按 `id` 确定性排序落盘，大幅降低多机合并冲突）：

```text
<dataRoot>/
├─ bookmarks/
│  ├─ bookmarks.yaml         # 书签分组与书签索引（按 ID 确定性排序）
│  └─ favicons/              # 域名 Favicon 本地磁盘缓存
├─ notes/
│  ├─ metadata.yaml          # 笔记目录与轻量元数据索引
│  └─ <分类目录>/<笔记标题>/
│     ├─ index.md            # 带 YAML Frontmatter 的纯文本 Markdown
│     ├─ assets/             # 本篇专属截图、图片与 PDF 附件
│     └─ .history/           # 本地滚动版本历史快照（最近 20 份）
├─ tasks/
│  └─ tasks.yaml             # 待办清单与任务
├─ stickies/
│  └─ stickies.yaml          # 自由桌面便利贴
├─ contacts/
│  └─ contacts.yaml          # 上下游联络矩阵（绝对私密，绝不进入数字花园）
└─ assets/
   ├─ metadata.yaml          # 资源库自定义分类、标签与搜索备注
   └─ <YYYY>/<MM>/<files>    # 独立资料库文件（按年月稳定分桶，改分类不断链；旧 uploads/ 自动无损迁入）
```

## 快速启动

> 环境要求：Node.js 20+（推荐 Node.js 22 / 24）。

```bash
# 1. 安装依赖
npm install

# 2. 启动本机工作台（默认仅监听 127.0.0.1:5800，安全隔离）
npm run dev
```

打开浏览器访问 http://127.0.0.1:5800 即可开始使用（数字花园展示页：http://127.0.0.1:5800/showcase）。

> 当前工作区附带了一组可直接浏览的演示数据（`data/`）：10 篇笔记（含 MOC 与 4 篇公开文章）、系列专栏、书签分组、待办看板、便利贴、联络人与一张架构图资源。想从空白开始，删除 `data/` 后重启即可（会重新生成默认目录）。

### 常用命令

```bash
npm run dev        # 本地开发模式（绑定 127.0.0.1:5800）
npm run dev:lan    # 局域网模式（绑定 0.0.0.0:5800，建议配合 ORBIT_LAN_TOKEN 环境变量）
npm run build      # 生产构建
npm run start      # 生产启动（绑定 127.0.0.1:5800）
npm run check      # 静态检查全部 app/ & components/ 源文件的 React Hook 与 JSX 导入
npm run typecheck  # 渐进式 TypeScript 类型检查
npm test           # 运行零依赖 Node 原生隔离回归测试套件（不触碰真实用户数据）
```

若切换或清理路由后遇到 Next.js 开发缓存异常，清理 `.next` 后重启即可：

```powershell
Remove-Item -Recurse -Force .next; npm run dev
```

## 安全与数据保障

- **本机环回隔离**：默认仅监听 `127.0.0.1`，开启 `dev:lan` / `start:lan` 时可通过 `ORBIT_LAN_TOKEN` 强制局域网鉴权，且远端请求严禁修改磁盘存储目录。
- **全站 CSRF & SSRF 防线**：`proxy.js` 拦截跨站写请求（含无预检的 `multipart/form-data`）；所有服务端抓取均通过 `safefetchExternal()` 封禁 Loopback 与云元数据地址并逐跳校验重定向。
- **静态资源防 XSS**：内联图片/SVG 强制施加 `X-Content-Type-Options: nosniff` + `CSP sandbox`（PDF 使用 `frame-ancestors 'self'` 兼顾浏览器内嵌预览）。
- **崩溃安全与一键全库备份**：所有分域 YAML 与 `index.md` 采用 `.tmp` + `rename` 原子写盘并带 Windows 并发读写屏障；随时可在侧栏一键导出完整 `.zip` 快照（还原前自动生成安全回滚备份）。

## 深入文档

完整的系统架构图、数据 Schema、57 个 RESTful / SSE API 清单、千级规模（1,200 笔记 + 1,500 书签）性能压测报告与工程演进实录，请参阅：

- [Orbit 产品设计与系统架构全景文档](docs/ORBIT_DESIGN_AND_ARCHITECTURE.md)
- [Orbit 可复刻产品与工程设计规范](docs/readonly/ORBIT_REPRODUCIBLE_SPEC.md)
- [Orbit 界面设计规范](docs/readonly/ORBIT_UI_DESIGN_SPEC.md)
- [Orbit 界面布局、字体排版与 Bookmarklet 规范](docs/readonly/ORBIT_LAYOUT_TYPOGRAPHY_BOOKMARKLET_SPEC.md)

## 验证基线

- `npm run check`：静态导入 / React Hook / JSX 组件符号 / 动态路由冲突 / highlight.js 瘦身约束，0 错误 0 告警。
- `npm test`：10 套零依赖 Node 隔离测试（存储契约、可靠性、搜索、查询、安全、Git、实时同步、资源库、性能引擎等），全部通过。
- `npm run build`：Next.js 16 生产构建成功（57 个 API 路由 + `/`、`/showcase`、`/clip` 页面）。
- `npm run test:e2e`：Playwright 冒烟测试（首次运行前执行 `npx playwright install chromium`），使用临时配置与 5819 端口隔离，不触碰 `data/`。
