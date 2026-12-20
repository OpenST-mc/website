# website

[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/OpenST-mc/website)

![github repo sth](https://socialify.git.ci/OpenST-mc/website/image?custom_language=React&forks=1&issues=1&language=1&name=1&owner=1&pattern=Circuit+Board&pulls=1&stargazers=1&theme=Dark)

OpenST的官方网站

采用 React + TypeScript + Vike（SSG 预渲染）+ Tailwind CSS + CF Workers + Vercel Functions 架构

## 代码组织

- `src/pages/`：Vike 路由入口、配置、页面元数据和服务端数据加载。
- `src/features/`：按业务功能维护页面、组件、Hooks 和局部样式。
- `src/components/`：按用途分类的通用组件。
- `src/hooks/`：通用 Hooks。
- `src/lib/`：按存档、认证、数据契约、通知、文件、HTTP 和投影工具分类的共享逻辑。
- `test/`：按功能分类的单元、组件和集成测试。

目录明细和新增文件的归属规则见[功能目录约定](src/organize-code-by-feature.adr.md)。

## Litematic 构建与下载

构建会调用 content 子模块中的 Go 工具，还原当前投影并导出可达历史的原始下载文件。当前下载接口保持不变；历史版本使用 `/api/download?rev=<完整提交SHA>&path=<仓库内路径>`。详情见[接入和发布顺序](.docs/migration/litematic-downloads.md)。

## 鸣谢 & 参考 (Acknowledgments)

本项目的实现离不开以下优秀开源项目的启发与代码支持：

- [Litematic-Convertor](https://github.com/Harusarri/litematica-converter) - 投影转换功能的实现
- [Litematic-Viewer](https://github.com/EndingCredits/litematic-viewer) - 3d预览的实现

## 部署方法：

> 前置：Node ≥ 24.22.1（见 `engines`）、Go ≥ 1.24 与 pnpm（`packageManager` 已钉版；`corepack enable` 或全局安装 pnpm 即可）。

1. 初次设置

```bash
git clone https://github.com/OpenST-mc/website.git
```

```bash
cd website
```

```bash
git submodule update --init --recursive
```

```bash
pnpm install
```

2. 启动

```bash
pnpm run dev
```

- vite服务器会自动部署于localhost:4000，并开启局域网内访问功能

3. 构建与预览（SSG 产物 `dist/client`，Vercel 构建部署同一产物）

```bash
pnpm run build
pnpm run preview
```

4. Worker（Cloudflare）

```bash
pnpm run worker:check   # dry-run 打包校验
pnpm run worker:deploy  # 先 wrangler login，或设置 CLOUDFLARE_API_TOKEN
```

- 也可在 GitHub Actions 手动运行 `Deploy Worker`，需 secrets `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`。
- 部署前确认 `wrangler.jsonc` 的 `name` 为 `openst-api`，并保留现有 vars/secrets。
- 投稿文件使用私有 R2 临时存储，下载链接有效期为 7 天。部署前配置 `SUBMISSION_BUCKET` 绑定与
  对应前缀的对象生命周期规则，详见 [R2 投稿存储配置](.docs/r2-submission-storage.md)。

> [OpenST开发文档](https://openst-mc.github.io/OpenST-Docs/#/)
