# 沿用平台设置，仅新增 Worker 部署凭据

Date: 2026-12-11
Source: user

Worker 代码可以通过 `.github/workflows/deploy-worker.yml` 部署，由 Linvin 配置仓库 secrets `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`。Vercel 可以随代码更新。除这两个仓库 secrets 外，改动不得要求新增环境变量、Secret、WAF 规则或 GitHub environment。

## Revisit when

主要维护者同意调整 Vercel、Cloudflare 或 GitHub 的设置。
