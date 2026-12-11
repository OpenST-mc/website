import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHIVE_IMAGES } from '../src/lib/archive-images.ts';
import ts from 'typescript';
import {
  viewerEngineFiles,
  viewerEngineSource,
  viewerEngineVersion,
  viewerResourceDir,
  viewerResourceUrl,
  viewerVersionPattern,
} from './viewer-assets.ts';

// 构建断言：SSG 产物必须完整。缺项即失败（CI/发布门）。
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist', 'client');

// M 阶段推进时扩充：路由 -> 产物 HTML 文件。
const ROUTES: Array<{ route: string; file: string; clientEntry?: string }> = [
  { route: '/', file: 'index.html', clientEntry: 'index_portal-client' },
  { route: '/404', file: '404.html', clientEntry: 'error_error-client' },
  { route: '/health', file: 'health/index.html' },
  {
    route: '/profile/april/december',
    file: 'profile/april/december/index.html',
    clientEntry: 'credits_credits-client',
  },
  { route: '/admin_tools', file: 'admin_tools/index.html' },
  { route: '/admin_tools/admin_edit', file: 'admin_tools/admin_edit/index.html' },
  { route: '/upload', file: 'upload/index.html' },
  { route: '/archive', file: 'archive/index.html' },
  {
    route: '/Extra-Function/litematic-converter',
    file: 'Extra-Function/litematic-converter/index.html',
    clientEntry: 'litematic-converter_converter-client',
  },
  {
    route: '/Extra-Function/litematic-preview',
    file: 'Extra-Function/litematic-preview/index.html',
    clientEntry: 'litematic-preview_preview-client',
  },
];

// 必须存在于输出的静态资产（公开 URL 可达性守卫）。
const REQUIRED_ASSETS = [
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
  ...viewerEngineFiles.map((name) => `${viewerResourceDir}/${name}`),
];

const versionedViewerSource = `${viewerResourceUrl}:version(${viewerVersionPattern})`;
// 静态资产缓存头（vercel.json）：immutable 必须保留。
const REQUIRED_IMMUTABLE_SOURCES = [
  '/content/(.*).(litematic|webp|png|jpg|jpeg|avif)',
  '/Extra-Function/(.*).js',
  '/vendor/(.*)',
  `${versionedViewerSource}/:file(mesh-worker\\.js|models\\.zip|nucleation\\.wasm)`,
];

// Vue 已完全移除：CSP 不得再含 `'unsafe-eval'`。
const failures: string[] = [];
const fail = (msg: string) => failures.push(msg);

function checkHtmlOnly(route: string, html: string, clientEntry: string): void {
  if (/\bid="vike_(?:page|global)Context"/.test(html)) fail(`${route} 仍包含 Vike 客户端数据`);
  for (const [tag] of html.matchAll(/<script\b[^>]*>/g)) {
    if (!/\bsrc="[^"]+"/.test(tag) && !/\btype="application\/ld\+json"/.test(tag)) fail(`${route} 包含内联脚本`);
  }
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((match) => match[1]!);
  const entryPattern = new RegExp(`^/assets/entries/src_pages_${clientEntry}\\.[\\w-]+\\.js$`);
  if (scripts.filter((src) => entryPattern.test(src)).length !== 1) fail(`${route} 缺少独立客户端入口`);
  for (const script of scripts) {
    if (script !== '/vendor/insights.bundle.js' && !entryPattern.test(script)) fail(`${route} 加载额外脚本: ${script}`);
  }
  const preloads = [...html.matchAll(/<link\b(?=[^>]*\brel="modulepreload")[^>]*\bhref="([^"]+)"/g)];
  const pending = [...scripts, ...preloads.map((match) => match[1]!)].map((src) => path.join(out, src));
  const seen = new Set<string>();
  for (const module of pending) {
    if (seen.has(module)) continue;
    seen.add(module);
    if (!fs.existsSync(module)) {
      fail(`${route} 引用缺失脚本: ${path.relative(out, module)}`);
      continue;
    }
    const code = fs.readFileSync(module, 'utf8');
    if (/react\.transitional\.element|vike_(?:page|global)Context/.test(code))
      fail(`${route} 加载前端框架: ${path.relative(out, module)}`);
    for (const { fileName } of ts.preProcessFile(code).importedFiles) {
      if (fileName.startsWith('.')) pending.push(path.resolve(path.dirname(module), fileName));
    }
  }
}

for (const { route, file, clientEntry } of ROUTES) {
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
  if (clientEntry) checkHtmlOnly(route, html, clientEntry);
}

for (const rel of REQUIRED_ASSETS) {
  if (!fs.existsSync(path.join(out, rel))) fail(`缺少静态资产: ${rel}`);
}

if (viewerEngineFiles.every((name) => fs.existsSync(path.join(out, viewerResourceDir, name)))) {
  const version = viewerEngineVersion(out);
  for (const name of viewerEngineFiles) {
    const stable = path.join(out, viewerResourceDir, viewerEngineSource(name));
    const hashed = path.join(out, viewerResourceDir, version, name);
    if (!fs.existsSync(hashed) || !fs.readFileSync(hashed).equals(fs.readFileSync(stable))) {
      fail(`缺少或不匹配的版本化预览器资产: ${version}/${name}`);
    }
  }
  const previewHtmlPath = path.join(out, 'Extra-Function/litematic-preview/index.html');
  const previewScript =
    fs.existsSync(previewHtmlPath) &&
    fs
      .readFileSync(previewHtmlPath, 'utf8')
      .match(/src="(\/assets\/entries\/src_pages_litematic-preview_preview-client[^"]+)"/)?.[1];
  if (previewScript && fs.existsSync(path.join(out, previewScript))) {
    const code = fs.readFileSync(path.join(out, previewScript), 'utf8');
    if (!code.includes(`${viewerResourceUrl}${version}/mesh-worker.js`))
      fail(`预览页面未引用版本化 Worker: ${version}/mesh-worker.js`);
  }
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
const sources = ['/(.*)', viewer, `${versionedViewerSource}?/mesh-worker.js`];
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
