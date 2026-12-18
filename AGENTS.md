# OpenST website

与 Minecraft 储电社区相关的 SSG 门户 + 存档提交系统，部署于 Vercel。

技术栈：Node `>=24.22.1`（以 `engines` 为准）；包管理 `pnpm@12`（`package.json` `packageManager` 钉版；`overrides`/`allowBuilds` 在 `pnpm-workspace.yaml`，勿写回 `package.json`）；React 19 + `vike`/`vike-react`（SSG，不引入 Router/CLI）；`vite-plus 1.7`（catalog 钉版，`vite` 别名指向其内置 core，内置 oxlint/oxfmt/vitest）；Tailwind CSS v4；`sharp`（仅 `data/archive-images` 工具/测试）；`esbuild`（精确钉版）；计数 `Upstash Redis`；埋点仅 Vercel 官方二件。

## 开发命令

```bash
pnpm run dev              # Vite dev server → localhost:4000（0.0.0.0，CORS 开启）
pnpm run build            # data/build.ts → sitemap → vendor → vp build → prerender → build:static → check:build
pnpm run preview          # 预览 SSG 生产产物 dist/client（与 Vercel 服务同一产物；E2E 基座）
pnpm run worker:dev       # Wrangler 本地运行 workers/src
pnpm run worker:check     # Wrangler dry-run 打包校验
pnpm run worker:deploy    # 部署 Worker（先确认 wrangler.jsonc 的 name/compatibility_date 与现有 Worker 一致）
pnpm run doctor           # React Doctor 扫描（advisory）
```

- `pnpm run build` 顺序固定，不得调换或跳段：`data/build.ts` 导入 `content/` 子模块的 `data/index.json` 与 `_meta/index-by-id.json`，生成 `archive/data/database.json`；随后执行 `build:sitemap`、`build:vendor`、`vp build`、`node scripts/prerender.ts`（Vike API 生成 SSG HTML；`vp build` 走 Vite JS API，不会触发 Vike CLI 的自动预渲染）、`build:static`、`check:build`（路由/SEO/资产/CSP 断言）。`content/` 子模块缺失会导致构建、E2E 与断言失败（CI 使用 recursive checkout）。
- `pnpm run build:vendor` 从 node_modules 复制第三方 dist 到 `vendor/` 并以 esbuild 打包 `packages/js/insights-src.js` → `insights.bundle.js`。产物不入库；`pnpm run dev` 的 `predev` 会先执行 `data/build.ts` 与 `build:vendor`。
- Worker 部署也可手动触发 `.github/workflows/deploy-worker.yml`（需仓库 secrets `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`）。
- 依赖安装：`pnpm install`（CI 用 `--frozen-lockfile`）。Vercel 不覆盖 `installCommand`，按 `pnpm-lock.yaml`（lockfileVersion 9.0）自动选择受支持的 pnpm；子模块更新在 `vercel.json` `buildCommand` 内执行。
- CI：`.github/workflows/ci.yml` 的 `quality` 跑 `check:types`/`format:check`/`lint`/`check:emoji`/`worker:check`/`test`/`check:paths`，`build-and-e2e` 跑 `pnpm run build` + `pnpm run test:e2e`；`.github/workflows/react-doctor.yml` 做 PR 增量扫描（advisory）。

## 稿件数据架构（2026-08 拆分）

- **数据仓库**：`OpenST-mc/archive`（公开），目录为 `<一级分类>/<二级标签>/<稿件文件夹>/…`；标签树严格物化站点 `src/lib/config.ts` 的 `TAG_CONFIG`（库内 `scripts/config.snapshot.json` 为同步快照；`config` 键含 `/` 时目录名以 `-` 落盘，如 `逻辑/传输`→`逻辑-传输`），空标签目录以 `.gitkeep` 占位。archive CI 负责落位、稳定 id、存档 sha256、索引与预览图，自提交后向 website 发 `repository_dispatch(archive-update)`。每稿件的稳定 id 写在目录内 `.meta.json`（`sub-<epoch>`），存量稿件沿用原 id；`data/index.json` 为全量条目，`_meta/index-by-id.json` 为稳定 id→分类/文件定位表。Secrets：`SITE_DISPATCH_TOKEN`（操作 website 用 PAT）。
- **新稿件**：在 archive 对应标签目录下新建 `<稿件文件夹>/{info.json,preview.*,存档}` → push → CI 生成 `.meta.json`、`preview.webp`/`thumb.webp` 与索引并联动部署；管理员也可通过 Worker admin API 直接写入现有稿件。投稿页 `info.json` 不再写 `id`。
- **子模块接入**：website 以 git submodule 将 archive 挂载于 `content/`，站点静态服务 `/content/<category>/<稿件文件夹>/…`（immutable 缓存）。
- **自动同步**：`.github/workflows/sync-archive.yml` 接收 dispatch → `submodule update --remote` → `data/build.ts` 导入 archive 索引生成 `archive/data/database.json` + sitemap → 提交推送触发 Vercel 部署；`main.yml` 仅保留手动全量重建入口。
- **category 字段**：值为稿件的相对父路径（单段到三段，如 `其他杂物/整流器/堆分整流器`）；前端直链、`api/download.js` 与 Worker 定位均按 `[category, 文件夹 id, filename]` 拼接，层级数无关。站点 `ArchiveItem.id` 为文件夹名，`sub_id` 为 archive CI 稳定 id（深链/分享沿用 `sub-*`）。
- **预览图**：archive CI 产出 `preview.webp`（≤1000px，详情/OG 用）与 `thumb.webp`（≤480px，卡片用）；`data/build.ts` 只做索引映射（`display` 复用 `preview`），不向子模块写派生图；`check:build` 断言全部条目的 thumb 已产出。

## 本地开发与生产一致性

- `vite.config.ts` 的 `devPublicRewrites` 镜像 `vercel.json` rewrites：本地访问 `/fonts/*`、`/images/*`、`/Traditional-Simplefild/*`、`/Extra-Function/*`（静态资源）行为与生产一致；页面路由（`/`、`/archive`、`/upload`、`/admin_tools`、`/health`、`/profile/april/december`、`/Extra-Function/*`）由 Vike 接管，不要用物理路径（如 `/apps/extra/`）判断线上表现。
- 门户字体 JetBrains Mono 由 `@fontsource/jetbrains-mono` 提供（`css/input.css` 导入 latin 权重 CSS），Vite 打包为哈希资源；历史公开 URL `/fonts/JetBrainsMono-Bold.woff2` 由 dev 中间件与 `build:static` 从 Fontsource 读取/复制，仓库不保存字体二进制。
- `preview` 服务 SSG 产物 `dist/client`，页面 HTML 均在构建期预渲染，不存在「预览 ≠ 生产形态」的差异。

## 目录结构

| 路径                                     | 说明                                                                                                                    |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `src/`                                   | React 19 + Vike SSG 源码：`pages/`（文件式路由 + `+route.ts` 特殊 URL）、`components/`、`hooks/`、`lib/`                |
| `api/`                                   | Vercel Functions：share、download/stats；`auth/*`（Auth.js Edge）、`admin/*` 与 `submit-issue`（服务签名代理到 Worker） |
| `apps/extra/litematic-preview/resource/` | WebGL 预览器运行时资源（经典脚本/贴图），构建期拷入输出；页面本体在 `src/pages/litematic-*`                             |
| `packages/js/insights-src.js`            | 埋点打包源码（esbuild → `vendor/insights.bundle.js`）                                                                   |
| `assets/`                                | images、s2t 简繁词典                                                                                                    |
| `css/`                                   | Tailwind v4 三入口样式源（`@source` 扫描 `src/`，由 Vite 编译）                                                         |
| `archive/data/database.json`             | SSG 构建期数据源（`data/build.ts` 从 `content/` 子模块索引重建，不入库）                                                |
| `scripts/` `data/`                       | 构建/守卫/生成脚本（`check-paths.js`、`check-build.ts`、`build-static.ts`）                                             |
| `workers/src/`                           | CF Workers 源码（`index.js` + 路由/库模块，Wrangler 打包部署）                                                          |
| `wrangler.jsonc`                         | Worker 构建/部署配置（`name` 必须与现有 Cloudflare Worker 一致）                                                        |
| `vendor/` `webfonts/`                    | 自托管第三方运行时（`build:vendor` 构建期生成，不入库）                                                                 |

## 公开 URL 兼容

- 页面为 Vike 文件式路由（`src/pages/**/+Page.tsx`）构建期预渲染；特殊 URL 由 `+route.ts` 声明（`/Extra-Function/litematic-*`、`/profile/april/december`）。
- `vercel.json` rewrites 仅保留 `/fonts→assets/fonts`、`/images→assets/images`、`/Traditional-Simplefild→assets/s2t`、`/Extra-Function→apps/extra`（预渲染 HTML 优先命中，资源回退物理目录）、`/favicon.ico`、`/profile/april/december/credits.html`（旧链接）、`/share/:subid→/api/share?id=:subid`。
- `pnpm run check:paths` 守卫 `vercel.json` 与 `vite.config.ts PUBLIC_ALIASES` 两侧一致；新增映射必须两侧同步并过门。

## 前端要点

- React 19 函数组件 + Vike SSG（`prerender: true`），应用代码全部 `.ts/.tsx`，不引入 Router。
- 模块引用用相对路径或别名 `@/*`；运行时公开资源一律以根绝对路径字面量出现（如 `/vendor/deepslate.umd.js`）。
- 第三方库自托管于 `vendor/`，禁止外链 CDN；`vendor/`、`webfonts/` 由 `pnpm run build:vendor` 从 node_modules 生成，不入库。不能使用 `public/` 目录——静态资产由 `build:static` 显式拷贝进 `dist/client`。
- CSS 唯一样式源为 `css/{input,ArchiveInput,AdminInput}.css`（Tailwind v4，`source(none)` + `@source "../src"`，只扫 `src/`）：页面通过相对路径 `import` 引入，dev 下由 `@tailwindcss/vite` 编译并 HMR，构建期产出哈希资源注入各页 HTML；三入口需同步维护，新增独立源码目录必须加入三入口的 `@source`，否则类名静默丢失。

## 安全头与认证

- CSP 严格模式（`script-src 'self' https://va.vercel-scripts.com`，不含 `'unsafe-eval'`），所有页面禁内联 `<script>`/事件属性；`check:build` 断言 CSP。
- 认证：Auth.js（`@auth/core`）GitHub OAuth，JWT 会话 Cookie 为 HttpOnly；前端 `useSession` 只读非敏感资料，不缓存令牌。
- 管理员特权：Vercel `api/admin/*`、`api/submit-issue` 在 Edge 侧解析 Auth.js 会话（`src/lib/edge-session.ts`），以绑定用途、方法和路径的服务签名（`src/lib/proxy-sign.ts`）转发 CF Worker（ADR-005 方案 B）。编辑状态从 `POST /api/admin/update-info` 的 `edit-state` 模式读取；保存按修订号提交变更字段，过期返回 409。

## 后端

- CF Workers：`https://api.openstmc.com`，源码 `workers/src/index.js`（Wrangler 打包，env 注入密钥）。
- Worker env/secrets：`BOT_TOKEN`、`CHAT_ID`、`CLIENT_ID`、`CLIENT_SECRET`、`WORKER_PROXY_SECRET`；`GH_REPO` / `ARCHIVE_REPO` / `BLACKLIST_ASNS` 有默认值。
- `GH_REPO`（权限校验/会话）与 `ARCHIVE_REPO`（稿件内容增删改）分离；管理员端点经 archive `data/index.json` 定位真实路径（兼容稳定 sub-id 与文件夹名，10 分钟 Cache API 缓存）。
- 上传：浏览器经同源 `api/upload-token`（校验 Auth.js 会话）取短时 HMAC 上传令牌后直连 Worker `/api/archive-upload`（Telegram 中继，≤50MB；Worker 强制校验令牌，匿名请求一律 401）；wiki 提交建 issue 于 `OpenST-mc/Submissions`。
- 会话：Worker 提供 exchange-token / resolveSession（两级缓存，10 分钟）；站点前端会话统一走 Auth.js `/api/auth/session`，不再使用 localStorage 缓存。
- `/dl/*` Telegram 文件代理；share/download 依赖 Upstash Redis env。

## Cloudflare WAF 注意

api.openstmc.com 采用「端点白名单 + Managed Challenge」，新增 API 端点必须同步加白，否则 fetch 得到 403 且无 CORS 头。现役端点：`/api/session`、`/api/logout`、`/api/check-admin`、`/api/exchange-token`、`/api/submit-issue`、`/api/archive-upload`、`/api/admin/*`（update-info / update-preview / replace-litematic / delete-archive）、`/api/wiki/submit-archive`、`/dl/*`、`/health`。Vercel 侧同源端点 `/api/auth/*`、`/api/admin/*`、`/api/submit-issue`、`/api/upload-token` 走服务签名/令牌（ADR-005 方案 B），不经浏览器直连 Worker，无需额外 WAF 白名单。

## Quality Gates

门只会变严，不会放宽；以下检查必须全绿：`format:check` / `lint` / `check:emoji` / `check:types` / `worker:check` / `test` / `check:paths`（CI 定义见 `.github/workflows/ci.yml`）。

- 新增门只加命令，不加叙述。
- 构建必须能从干净安装重现；新增构建期工具必须显式声明并钉版，不依赖传递运气。
- 生成物永远由源码加声明命令重算，不接受手改生成物后发版。
- 解析器、编解码、金额计数这类不可逆逻辑，改动必须附真实输入的往返验证。

## Gotchas

- Vercel Edge Functions（`api/*.ts`）引用 `src/lib` 时**相对导入不得带 `.ts` 扩展名**：Vercel 构建把 TS 编译产物重命名为 `.js` 但不重写 import 说明符，带扩展名会在部署期报 `referencing unsupported modules` 而失败（门：`test/vercel-edge-imports.test.ts`）。
- Vercel 对裸 `api/` 目录的 `[...catchall]` 只匹配单段路径（多段直接平台 404）：Auth.js 路由须在 `api/auth/` 显式建文件（含 `signin/[provider].ts`、`callback/[provider].ts`），不得用 catch-all（门：`test/vercel-edge-imports.test.ts`）。
- 登录/登出跳转不得用表单 POST：OAuth 302 到 github.com 会被 CSP `form-action 'self'` 拦截；`src/lib/auth.ts` 走 Auth.js `X-Auth-Return-Redirect` JSON 模式 + `location.assign`（门：`test/auth-flow.test.ts`）。
- `wrangler deploy` 的远端配置 diff 会明文回显 Worker 的 Text 变量；密钥必须用 Secret 类型。IDE/非 TTY 终端下覆盖确认可能崩溃，迁移完密钥后再用 `CI=true` 非交互部署，避免再次打印 vars。
- 本地临时辅助脚本放 `temp-opencode/`（已 gitignore），勿提交正式内容。

## 代码风格

- 小驼峰命名；外部数据字段（`sub_id`、NBT、OAuth）保留源格式。
- 普通注释用 `//`；导出 API 的 JSDoc 用 `/** */`。
- 禁止 emoji；输入框默认文案（`DEFAULT_DESC`）是唯一例外。
- 格式由 `vite.config.ts` 的 `fmt` 配置（Oxfmt）统一：120 列、注释 70 列（不可拆分的字符串/URL 豁免）、文件不超过 800 行；由 `format:check` / `lint` / `check:emoji` 守。
