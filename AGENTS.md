# OpenST website

先读根目录 `GOALS.md` 和相关 `*.adr.md`。

## 开发与验证

- 首次检出：`git submodule update --init content`，再 `pnpm install`；开发、构建和 E2E 都依赖 `content/`。
- `pnpm run dev`：默认 `localhost:4000`；`predev` 先导入稿件数据并执行 `build:vendor`。
- `pnpm run build`：发版不要跳步；`vp build` 不会自动预渲染，须接着执行 `scripts/prerender.ts`。
- `pnpm run preview`：服务 `dist/client`；重新构建后重启预览，否则可能找不到新增的哈希资源。
- `pnpm run test`：也需要初始化 `content/`；测试会自行重建稿件数据库。
- `pnpm run test:e2e`：先 `pnpm run build`；首次用 `pnpm exec playwright install chromium` 安装浏览器；测试自行启动预览，本地会复用 3000 端口已有的服务。
- `pnpm run build:vendor`：单独重建 `vendor/`、`webfonts/` 和投影预览器运行时资源。
- `pnpm run worker:dev` 本地运行；`pnpm run worker:check` 仅打包，不部署。
- `pnpm run worker:deploy` 是正式部署；手动工作流默认只检查，取消 `dry_run` 且从 `main` 运行才部署。
- `pnpm run doctor`：React Doctor，仅供参考。

## 约束与踩坑

- `overrides`、`allowBuilds` 放在 `pnpm-workspace.yaml`。
- 质量门只收紧；`check:types`、`format:check`、`lint`、`check:emoji`、`worker:check`、`test`、`check:paths` 均须通过。
- 干净安装后须能构建；新增构建工具须显式声明并钉版。
- `vendor/`、`webfonts/`、`archive/data/database.json`、`sitemap.xml` 等生成物用命令重建，勿手改或提交。
- 临时脚本放 `temp-opencode/`，该目录已忽略。
- 不建 `public/`；新增公开静态资产接入 `scripts/build-static.ts`。
- 第三方前端库自托管，勿从外部 CDN 加载。
- 静态目录的公开映射须同步改 `vercel.json` rewrites 和 `vite.config.ts` 的 `PUBLIC_ALIASES`，用 `pnpm run check:paths` 验证。
- `css/{input,ArchiveInput,AdminInput}.css` 只扫描 `src/`；在目录外新增 Tailwind 类时，三个入口都要补 `@source`。
- CSP 禁止内联可执行脚本、事件属性和 `unsafe-eval`；`check:build` 校验策略，仅投影预览页及其解析 Worker 放行 `wasm-unsafe-eval`。
- `api/` 中相对导入不要带 `.ts` 或 `.tsx`；Vercel Edge 打包改扩展名，不重写导入路径。
- Auth.js 路由在 `api/auth/` 显式建文件；Vercel 裸 `api/` 的 catch-all 只匹配一段。
- 登录和登出用 Auth.js 的 `X-Auth-Return-Redirect` JSON 模式；表单 POST 的 OAuth 跳转会被 `form-action 'self'` 拦截。
- Worker 密钥用 Secret；Wrangler 的远端配置差异可能打印 Text 变量原值。
