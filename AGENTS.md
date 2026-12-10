# OpenST website

与 Minecraft 储电社区相关的 SSG 门户 + 存档提交系统，部署于 Vercel。

# Agent Skills (OpenCode)

This project uses skills installed under `.agents/skills/` (or a compatible path).

## Core Rules

- If a task matches a skill, invoke it with the `skill` tool before acting.
- Skills are located in `.agents/skills/<skill-name>/SKILL.md`.
- Follow the skill workflow strictly; do not partially apply it.
- Never skip required steps such as spec, plan, or test when a skill demands them.

## Intent → Skill Mapping

Map the user's intent to the matching skill automatically:

- Feature / new functionality → `spec-driven-development`, then `incremental-implementation` and `test-driven-development`
- Planning / breakdown → `planning-and-task-breakdown`
- Bug / failure / unexpected behavior → `debugging-and-error-recovery`
- Code review → `code-review-and-quality`
- Refactoring / simplification → `code-simplification`
- API or interface design → `api-and-interface-design`
- UI work → `frontend-ui-engineering`

## Execution Model

For every request:

1. Determine if any skill applies (even a small chance).
2. Load the skill with `skill({ name: "<skill-name>" })`.
3. Follow the skill workflow exactly.
4. Only proceed to implementation once required steps are complete.

## 开发命令

```bash
pnpm run dev              # Vite dev server → localhost:4000 (0.0.0.0, CORS 开启)
pnpm run build            # 完整构建: data/build.ts → sitemap → Tailwind×3 → vendor → Vite/Vike SSG → build:static → check:build
pnpm run preview          # 预览 SSG 生产产物 dist/client（E2E 基座；Vercel 服务同一产物）
pnpm run worker:dev       # Wrangler 本地运行 workers/src
pnpm run worker:check     # Wrangler 打包校验（dry-run，不部署）
pnpm run worker:deploy    # 部署 Worker（先确认 wrangler.jsonc 的 name）
npm --prefix content ci && npm --prefix content run build # 在本地重建 archive 子模块的索引与派生图
```

- `pnpm run build` 依次执行：`data/build.ts`（导入子模块 `content/data/index.json` + `_meta/index-by-id.json`，生成 `archive/data/database.json`）→ `build:sitemap` → `build:ArchiveCSS` → `build:PortalCSS` → `build:AdminCSS` → `build:vendor` → `vite build`（Vike `prerender: true` 产出 `dist/client`）→ `build:static`（拷贝静态资产进输出）→ `check:build`（路由/SEO/资产/CSP 断言）。
- 单独构建 CSS：`pnpm run build:ArchiveCSS` / `build:PortalCSS` / `build:AdminCSS`（生成并提交静态 `css/*Output.css`，用于公开 `/css/*.css` 兼容；页面运行时不再引用它们）。
- 重建已提交的门户字体子集（Python 环境安装 `fonttools==4.46.0` 和 `Brotli==1.1.0`）：`python3 -m fontTools.subset assets/fonts/JetBrainsMono-Bold.woff2 --output-file=assets/fonts/JetBrainsMono-Bold-Latin.woff2 --flavor=woff2 --unicodes='U+0000-007F,U+00A0,U+00A9'`。子集包含门户使用的基本拉丁字符与版权符号，中文沿用系统回退。
- 运行 `pnpm run preview` 后打开终端打印的 Local URL；重新构建后须重启预览进程，以更新静态资源列表。
- `pnpm run build:vendor`：从 node_modules 复制第三方 dist 到 `vendor/` 并以 esbuild 打包（含 `packages/js/insights-src.js` → insights.bundle.js）。vendor 已提交，仅升级依赖后需重跑。
- `pnpm run doctor`：React Doctor（`react-doctor`，钉版 devDependency）扫描 React 反模式/性能/安全/可维护性（advisory）。
- `pnpm run worker:check` 只做 Wrangler dry-run 打包；`worker:deploy` 需 `CLOUDFLARE_API_TOKEN`（或 `wrangler login`），并先确认 `wrangler.jsonc` 的 `name` / `compatibility_date` 与现有 Worker 一致，保留 `BOT_TOKEN` / `WORKER_PROXY_SECRET` 等 vars/secrets。
- Worker 部署也可手动触发 `.github/workflows/deploy-worker.yml`（需仓库 secrets `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`）。
- CI（GitHub Actions）：`.github/workflows/ci.yml`（`quality`：`check:types`/`format:check`/`lint`/`check:emoji`/`worker:check`/`test`/`check:paths`；`build-and-e2e`：`pnpm run build` + `pnpm run test:e2e`；均 `pnpm install --frozen-lockfile`）与 `.github/workflows/react-doctor.yml`（PR 增量扫描 + 评论，advisory）。
- 依赖安装：`pnpm install`（CI 用 `--frozen-lockfile`）。Vercel 不覆盖 `installCommand`，按 `pnpm-lock.yaml`（lockfileVersion 9.0）自动选择受支持的 pnpm 安装；子模块更新在 `vercel.json` `buildCommand` 内执行。

## 稿件数据架构（2026-08 拆分）

- **数据仓库**：`OpenST-mc/archive`（公开），目录结构 `<一级分类>/<二级标签>/<稿件文件夹>/…`，标签树严格物化站点 `src/lib/config.ts` 的 `TAG_CONFIG`（该库内 `scripts/config.snapshot.json` 为同步快照；config 键含 `/` 时目录名以 `-` 落盘，如 `逻辑/传输`→`逻辑-传输`）。空标签目录以 `.gitkeep` 占位。含 82+ 稿件、独立 CI（落位/稳定 id/存档 sha256/索引/预览图 → 自提交 → 向 website 发 `repository_dispatch(archive-update)`）。每稿件的稳定 id 写在目录内 `.meta.json`（`sub-<epoch>`），存量稿件沿用原 id；`data/index.json` 为全量条目，`_meta/index-by-id.json` 为稳定 id→分类/文件定位表。Secrets：`SITE_DISPATCH_TOKEN`（操作 website 用 PAT）。
- **新稿件添加流程**：在 archive 库对应标签目录下新建 `<稿件文件夹>/{info.json,preview.*,存档}` → push → CI 生成 `.meta.json` 稳定 id、`preview.webp`/`thumb.webp` 与索引并联动部署；管理员亦可通过 Worker admin API 直接写入现有稿件。投稿页 `info.json` 不再写 `id`。
- **子模块接入**：website 以 `git submodule add … content` 挂载于 `content/`，站点直接静态服务 `/content/<category>/<稿件文件夹>/…`（immutable 缓存）。
- **自动同步**：`.github/workflows/sync-archive.yml` 接收 dispatch → `submodule update --remote` → `data/build.ts` 导入 archive 索引生成 `archive/data/database.json` + sitemap → 提交推送触发 Vercel 部署。`main.yml` 仅保留手动全量重建入口。
- **数据库 category 字段**：值为稿件的相对父路径（单段到三段，如 `其他杂物/整流器/堆分整流器`），前端直链、api/download.js 与 Worker 定位逻辑均按 `[category, 文件夹 id, filename]` 拼接，层级数无关。站点 `ArchiveItem.id` 为文件夹名，`sub_id` 为 archive CI 稳定 id（深链/分享沿用 `sub-*`）。
- **预览图**：archive CI 保留 `preview.webp`、`thumb.webp` 兼容路径，并生成有界的 AVIF/WebP 详情图和缩略图；放大图使用 `original`。website `data/build.ts` 只做索引映射，不向子模块写派生图。`check:build` 逐条校验响应式索引引用的全部图片。

## 本地开发与生产一致性

- `pnpm run dev` 的 `vite.config.ts devPublicRewrites` 与 `vercel.json rewrites` 镜像：本地访问 `/fonts/*`、`/images/*`、`/Traditional-Simplefild/*`、`/Extra-Function/*`（静态资源）行为与生产一致；页面路由由 Vike 直接接管（`/`、`/archive`、`/upload`、`/admin_tools`、`/health`、`/profile/april/december`、`/Extra-Function/*`），**请勿**用物理路径（如 `/apps/extra/`）判断线上表现。
- `pnpm run preview` 服务的是 SSG 生产产物 `dist/client`（Playwright E2E 基座）；页面 HTML 均为构建期预渲染，不存在「预览 ≠ 生产形态」的差异。
- Tailwind 三入口（`css/{input,ArchiveInput,AdminInput}.css`）由页面 `import` 进入 Vite 模块图：dev 下由 `@tailwindcss/vite` 编译并 HMR，构建期产出哈希资源注入各页 HTML；三入口统一 `source(none)` + `@source "../src"`（只扫 `src/`）。新增独立源码目录时必须同步加入三入口的 @source，否则类名静默丢失。

## 目录结构

| 路径                                     | 说明                                                                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/`                                   | React 19 + Vike SSG 源码：`pages/`（文件式路由 + `+route.ts` 特殊 URL）、`components/`、`hooks/`、`lib/`                   |
| `api/`                                   | Vercel Functions：share、download/stats；`auth/*`（Auth.js Edge）、`admin/*` 与 `submit-issue`（服务签名代理 → CF Worker） |
| `apps/extra/litematic-preview/resource/` | WebGL 预览器运行时资源（经典脚本/贴图），构建期拷入输出；页面本体在 `src/pages/litematic-*`                                |
| `packages/js/insights-src.js`            | 埋点打包源码（esbuild → `vendor/insights.bundle.js`）                                                                      |
| `assets/`                                | fonts、images、s2t 简繁词典                                                                                                |
| `css/`                                   | Tailwind v4 三入口与产物（@source 扫描 `src/`）                                                                            |
| `archive/data/database.json`             | SSG 构建期数据源（`data/build.ts` 从 `content/` 子模块索引重建）                                                           |
| `scripts/` `data/`                       | 构建/守卫/生成脚本（`check-paths.js`、`check-build.ts`、`build-static.ts`）                                                |
| `workers/src/`                           | CF Workers 源码（`index.js` + 路由/库模块，Wrangler 打包部署）                                                             |
| `wrangler.jsonc`                         | Worker 构建/部署配置（`name` 必须与现有 Cloudflare Worker 一致）                                                           |
| `vendor/`                                | 自托管第三方运行时（构建期生成、已提交）                                                                                   |

## 公开 URL 兼容

- 页面路由：Vike 文件式路由（`src/pages/**/+Page.tsx`）构建期预渲染为静态 HTML；特殊 URL 由 `+route.ts` 声明（`/Extra-Function/litematic-*`、`/profile/april/december`）。
- 静态兼容：`vercel.json rewrites` 仅保留 `/fonts→assets/fonts`、`/images→assets/images`、`/Traditional-Simplefild→assets/s2t`、`/Extra-Function→apps/extra`（页面预渲染 HTML 优先命中，资源回退物理目录）、`/favicon.ico`、`/profile/april/december/credits.html`（旧链接）、`/share/:subid→/api/share?id=:subid`。
- `pnpm run check:paths` 守卫 `vercel.json` 与 `vite.config.ts PUBLIC_ALIASES` 双侧一致；新增映射必须两侧同步并过门。

## 前端要点

- React 19 函数组件 + Vike SSG（`prerender: true`），应用代码全部 `.ts/.tsx`；文件式路由，不引入 Router。
- 第三方库自托管于 `vendor/`，禁止外链 CDN；`vendor/` 由 `pnpm run build:vendor` 从 node_modules 生成并已提交。
- 模块引用用相对路径或别名 `@/*`；运行时公开资源一律以根绝对路径字面量出现（如 `/vendor/deepslate.umd.js`）。
- CSS：`css/{input,ArchiveInput,AdminInput}.css` 是唯一样式源（Tailwind v4，`source(none)` + `@source ../src`），页面通过相对路径 `import` 引入；dev HMR、构建产出哈希资源。`pnpm run build:*CSS` 仍生成并提交静态 `css/*Output.css`（公开路径兼容）。
- **注意**：不能使用 `public/` 目录——静态资产由 `build:static` 显式拷贝进 `dist/client`。

## 安全头与认证

- CSP 严格模式（`script-src 'self' https://va.vercel-scripts.com`，**不含** `'unsafe-eval'`），所有页面禁内联 `<script>`/事件属性；`check:build` 断言 CSP。
- 认证：Auth.js（`@auth/core`）GitHub OAuth，JWT 会话 Cookie 为 HttpOnly；前端 `useSession` 只读非敏感资料，不缓存令牌。
- 管理员特权：Vercel `api/admin/*`、`api/submit-issue` 在 Edge 侧解析 Auth.js 会话（`src/lib/edge-session.ts`），以服务签名（`src/lib/proxy-sign.ts`）转发 CF Worker（ADR-005 方案 B）；Worker 侧 `/api/check-admin` 仍在 WAF 白名单内。

## 后端

- CF Workers：`https://api.openstmc.com`，源码 `workers/src/index.js`（Wrangler 打包，env 注入密钥）。
- Worker env/secrets：`BOT_TOKEN`、`CHAT_ID`、`CLIENT_ID`、`CLIENT_SECRET`、`WORKER_PROXY_SECRET`；`GH_REPO` / `ARCHIVE_REPO` / `BLACKLIST_ASNS` 有默认值。密钥必须用 Secret 类型，明文 Text 变量会在 `wrangler deploy` 的远端配置 diff 中回显。
- `GH_REPO`（权限校验/会话）与 `ARCHIVE_REPO`（稿件内容增删改）分离；管理员端点经 archive `data/index.json` 定位真实路径（兼容稳定 sub-id 与文件夹名，10 分钟 Cache API 缓存）。
- 上传：浏览器经同源 `api/upload-token`（校验 Auth.js 会话）取短时 HMAC 上传令牌后直连 Worker `/api/archive-upload`（Telegram 中继，≤50MB；Worker 强制校验令牌，匿名请求一律 401）；wiki 提交建 issue 于 `OpenST-mc/Submissions`。
- 会话：Worker 提供 exchange-token / resolveSession（两级缓存，10 分钟）；站点前端会话统一走 Auth.js `/api/auth/session`，不再使用 localStorage 缓存。
- `/dl/*` Telegram 文件代理；share/download 依赖 Upstash Redis env。

## Cloudflare WAF 注意

api.openstmc.com 采用「端点白名单 + Managed Challenge」，新增 API 端点必须同步加白，
否则 fetch 得到 403 且无 CORS 头。现役端点：`/api/session`、`/api/logout`、`/api/check-admin`、
`/api/exchange-token`、`/api/submit-issue`、`/api/archive-upload`、`/api/admin/*`（update-info /
update-preview / replace-litematic / delete-archive）、`/api/wiki/submit-archive`、`/dl/*`、`/health`。
Vercel 侧同源端点 `/api/auth/*`、`/api/admin/*`、`/api/submit-issue`、`/api/upload-token` 走服务签名/令牌（ADR-005 方案 B），
不经浏览器直连 Worker，无需额外 WAF 白名单。

## 数据流水线

1. 新投稿合并进 `OpenST-mc/archive`（或经 admin API 直接写入）
2. archive CI 自动重建索引、压缩预览图并 dispatch website
3. website sync 工作流 bump 子模块指针、重建 database.json/sitemap 并部署

本地临时辅助脚本目录 `temp-opencode/`（已 gitignore），勿提交正式内容。

## Tech Stack

- Node `>=24.22.1`（以 `engines` 为准）；包管理 `pnpm@11`（`package.json` `packageManager` 钉版；`overrides`/`allowBuilds` 配置在 `pnpm-workspace.yaml`，勿写回 package.json）；`react ^19` + `vike`/`vike-react`（SSG），不引入 Router/CLI；`vite ^7`；`tailwindcss ^4`；`sharp`（仅 `data/archive-images` 工具/测试）、`esbuild`（精确钉版）；计数 `Upstash Redis`；埋点仅 Vercel 官方二件。
- 第三方库自托管于 `vendor/`（已提交），禁止外链 CDN。禁止新建 `public/`。

## Quality Gates

可重复的检查必须由机器守，不靠人眼。门只会变严，不会放宽。

- 风格与静态检查是强制的：格式必须机器统一，不靠 reviewer 肉眼；未定义引用、悬空绑定视为构建失败同级缺陷。
- 门的定义：`format:check` / `lint` / `check:emoji` / `check:types` / `check:worker` / `test` / `check:paths` 全绿。新增门只加命令，不加叙述；门只增不减。
- 构建必须从干净安装可重现：新增构建期工具必须显式声明并钉版，不依赖传递运气。
- 生成物永远由源码加声明命令重算，不接受手改生成物后直接发版。
- 解析器、编解码、金额计数这类不可逆逻辑，改动必须附真实输入的往返验证，不接受只看 diff 即合併。

## AI-assisted Development

AI 可实现或修改代码，但必须沿用既有体系。

AI must NOT：发明新的路由/目录映射、引入 CDN 或 `public/`、另建 DB 或映射表、压制类型/构建错误、为合并不相关的改动、重写能跑的代码只为换写法；不得新增未经重量证明的依赖，不得绕过既有检查门，不得手改生成物。

做视觉或结构变更时，保留：路由表、路径方案、数据流向、CSP、构建顺序。需求模糊时，选与现状一致的最简实现。

## Gotchas

- `pnpm run preview` 即 SSG 生产产物 `dist/client`（E2E 基座）；页面为构建期预渲染 HTML。
- `pnpm run build` 后重启 `pnpm run preview`；已运行的预览服务不会识别重新构建后新增的哈希资源文件名。
- Tailwind 三入口以 `@source "../src"` 扫描；新增独立源码目录必须同步三入口，否则类名静默丢失。
- 构建顺序即 `pnpm run build` 定义（含 `build:static` → `check:build`），不得调换或跳段发版。
- `content/` 子模块缺失会导致 `data/build.ts`、E2E 与构建断言失败；CI 使用 recursive checkout。
- Vercel Edge Functions（`api/*.ts`）引用 `src/lib` 时**相对导入不得带 `.ts` 扩展名**：Vercel 构建把 TS 编译产物重命名 `.ts→.js` 但不重写 import 说明符，带扩展名会在部署期报 `referencing unsupported modules` 而失败（门：`test/vercel-edge-imports.test.ts`）。
- Vercel 对裸 `api/` 目录的 `[...catchall]` 只匹配**单段**路径（多段直接平台 404）：Auth.js 路由须在 `api/auth/` 显式建文件（含 `signin/[provider].ts`、`callback/[provider].ts`），不得用 catch-all（门：`test/vercel-edge-imports.test.ts`）。
- 登录/登出跳转不得用表单 POST：OAuth 302 到 github.com 会被 CSP `form-action 'self'` 拦截；`src/lib/auth.ts` 走 Auth.js `X-Auth-Return-Redirect` JSON 模式 + `location.assign`（门：`test/auth-flow.test.ts`）。
- `wrangler deploy` 的远端配置 diff 会明文回显 Worker 的 Text 变量；密钥必须用 Secret 类型。IDE/非 TTY 终端下覆盖确认可能崩溃，迁移完密钥后再用 `CI=true` 非交互部署，避免再次打印 vars。

## 代码风格

- 使用小驼峰命名法；外部数据字段（`sub_id`、NBT、OAuth）保留源格式
- 普通注释用 `//`；导出 API 的 JSDoc 用 `/** */`
- 使用空格缩进（2 空格）
- 采用 java / K&R 风格的大括号
- Prettier 统一格式：代码 120 列、注释 70 列（不可拆分的字符串/URL 豁免）；文件不超过 800 行
- 注释解释意图，不复述代码，保持简洁
- 禁止 emoji；输入框默认文案（`DEFAULT_DESC`）是唯一例外
- 格式、行宽、文件行数、命名与 emoji 均由 `format:check` / `lint` / `check:emoji` 守

## 稿件写入部署

- Vercel 与 Worker 共享两个不同的随机 Secret：`WORKER_PROXY_SECRET` 用于服务签名，`UPLOAD_TOKEN_SECRET` 用于投稿令牌和短时加密管理员授权。两端的 `GH_REPO` 应指向同一权限仓库。
- 两端先设置 `PROXY_TRANSITION=1` 可兼容旧版代理签名和投稿上传令牌。部署两端后先关闭 Vercel 的过渡开关，等待 10 分钟（现有上传令牌 TTL），再关闭 Worker 开关。新版编辑器必须配套新版 Worker；先使 Worker 可用再切换编辑器流量，旧标签页需要刷新以加载编辑版本。
- WAF 新增 `POST /api/admin/edit-state`；保留 `POST`/`OPTIONS` `/api/admin/update-preview` 与 `/api/admin/replace-litematic`（浏览器持授权直传）。`/api/admin/upload-grant` 仅在 Vercel 同源处理，不需要 Worker 白名单。
- archive 分支合入后发布 `data/release.json`。已部署旧索引仍可使用。下载使用部署子模块的 Git SHA，`raw=1` 保持 GitHub 直链。
