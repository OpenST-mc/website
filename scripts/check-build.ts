import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHIVE_IMAGES } from '../src/lib/archive-images.ts';

// 构建断言：SSG 产物必须完整。缺项即失败（CI/发布门）。
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist', 'client');

// M 阶段推进时扩充：路由 -> 产物 HTML 文件。
const ROUTES: Array<{ route: string; file: string }> = [
  { route: '/', file: 'index.html' },
  { route: '/health', file: 'health/index.html' },
  { route: '/profile/april/december', file: 'profile/april/december/index.html' },
  { route: '/admin_tools', file: 'admin_tools/index.html' },
  { route: '/admin_tools/admin_edit', file: 'admin_tools/admin_edit/index.html' },
  { route: '/upload', file: 'upload/index.html' },
  { route: '/archive', file: 'archive/index.html' },
  { route: '/Extra-Function/litematic-converter', file: 'Extra-Function/litematic-converter/index.html' },
  { route: '/Extra-Function/litematic-preview', file: 'Extra-Function/litematic-preview/index.html' },
];

// 必须存在于输出的静态资产（公开 URL 可达性守卫）。
const REQUIRED_ASSETS = [
  '404.html',
  'content',
  'vendor/deepslate.umd.js',
  'vendor/gl-matrix-min.js',
  'assets/images',
  'assets/fonts',
  'webfonts',
  'css/output.css',
  'css/ArchiveOutput.css',
  'apps/extra/litematic-preview/resource/assets.js',
  'apps/extra/litematic-preview/resource/opaque.js',
  'apps/extra/litematic-preview/resource/atlas.png',
  'apps/extra/litematic-preview/resource/mesh-worker.js',
  'apps/extra/litematic-preview/resource/nucleation.wasm',
  'apps/extra/litematic-preview/resource/models.zip',
  'apps/extra/litematic-preview/resource/models.zip.br',
  'apps/extra/litematic-preview/resource/nucleation.wasm.br',
];

// 静态资产缓存头（vercel.json）：immutable 必须保留。
const REQUIRED_IMMUTABLE_SOURCES = [
  '/content/(.*).(litematic|webp|png|jpg|jpeg|avif)',
  '/Extra-Function/(.*).js',
  '/vendor/(.*)',
];

// Vue 已完全移除：CSP 不得再含 `'unsafe-eval'`。
const failures: string[] = [];
const fail = (msg: string) => failures.push(msg);

for (const { route, file } of ROUTES) {
  const abs = path.join(out, file);
  if (!fs.existsSync(abs)) {
    fail(`缺少预渲染 HTML: ${route} -> ${path.relative(root, abs)}`);
    continue;
  }
  const html = fs.readFileSync(abs, 'utf-8');
  if (!/<title>[^<]+<\/title>/.test(html)) fail(`${route} 缺少非空 <title>`);
  if (!/<meta name="description" content="[^"]+"/.test(html)) fail(`${route} 缺少非空 meta description`);
  if (!/property="og:title"\s+content="[^"]+"/.test(html) && !/content="[^"]+"\s+property="og:title"/.test(html))
    fail(`${route} 缺少 og:title`);
  if (/<div id="root"><\/div>/.test(html)) fail(`${route} 首屏 root 为空（SSG 未注入内容）`);
}

for (const rel of REQUIRED_ASSETS) {
  if (!fs.existsSync(path.join(out, rel))) fail(`缺少静态资产: ${rel}`);
}

// FDT 守卫：旧版 archive 索引没有响应式字段；升级后全量检查所有图片。
const dbFile = path.join(out, 'archive', 'data', 'database.json');
if (!fs.existsSync(dbFile)) {
  fail('缺少 archive/data/database.json');
} else {
  const items = JSON.parse(fs.readFileSync(dbFile, 'utf-8')) as Array<Record<string, unknown>>;
  if (!Array.isArray(items) || items.length === 0) fail('database.json 为空或不是数组');
  const hasResponsiveImages = items.some((item) => item.original || item.responsive);
  const checkImage = (url: string) => {
    if (!fs.statSync(path.join(out, url.replace(/^\//, '')), { throwIfNoEntry: false })?.isFile())
      fail(`database.json 引用的图片缺失: ${url}`);
  };
  for (const item of items) {
    const id = String(item.id ?? '?');
    for (const field of ['preview', 'display', 'thumb'] as const) {
      const url = item[field];
      if (typeof url !== 'string' || !url) fail(`稿件 ${id} 缺少 ${field}`);
      else checkImage(url);
    }
    if (hasResponsiveImages) {
      if (typeof item.original !== 'string' || !item.original) fail(`稿件 ${id} 缺少 original`);
      else checkImage(item.original);
      if (typeof item.responsive !== 'string' || !item.responsive) {
        fail(`稿件 ${id} 缺少响应式图片`);
        continue;
      }
      for (const { small, large } of Object.values(ARCHIVE_IMAGES)) {
        for (const name of [small, large]) {
          for (const format of ['avif', 'webp']) checkImage(`${item.responsive}/${name}.${format}`);
        }
      }
    }
  }
}

// CSP 断言 + 静态资产缓存头断言
const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf-8')) as {
  headers?: Array<{ source?: string; headers?: Array<{ key: string; value: string }> }>;
};
const policies = (vercel.headers ?? []).flatMap((entry) =>
  (entry.headers ?? [])
    .filter((header) => header.key.toLowerCase() === 'content-security-policy')
    .map((header) => ({ source: entry.source, value: header.value })),
);
const base = policies[0];
const viewer = '/Extra-Function/litematic-preview';
const sources = ['/(.*)', viewer, `${viewer}/resource/mesh-worker.js`];
if (policies.length !== sources.length || policies.some((policy, i) => policy.source !== sources[i]))
  fail('CSP 必须覆盖全站，并仅对预览页面和解析 Worker 例外');
if (
  !base ||
  !base.value.includes("script-src 'self' https://va.vercel-scripts.com;") ||
  base.value.includes("'wasm-unsafe-eval'") ||
  base.value.includes("'unsafe-eval'")
)
  fail('全站 CSP 不允许 eval');
else
  for (const policy of policies.slice(1)) {
    if (policy.value !== base.value.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'"))
      fail(`预览 CSP 错误: ${policy.source}`);
  }

for (const source of REQUIRED_IMMUTABLE_SOURCES) {
  const entry = vercel.headers?.find((h) => h.source === source);
  const cache = entry?.headers?.find((h) => h.key.toLowerCase() === 'cache-control')?.value ?? '';
  if (!cache.includes('immutable')) fail(`vercel.json 缺少 immutable 缓存头: ${source}`);
}

if (failures.length > 0) {
  console.error('[check-build] 失败:');
  for (const f of failures) console.error('  - ' + f);
  process.exit(1);
}
console.log(`[check-build] 通过：${ROUTES.length} 个路由、${REQUIRED_ASSETS.length} 项静态资产、CSP 已校验`);
