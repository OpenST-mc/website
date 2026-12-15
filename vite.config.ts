// vp migrate: merged .oxlintrc.json (a5f234259332f7ccf0bf21f6be41e33f).
import { defineConfig, lazyPlugins, type Connect, type Plugin } from 'vite-plus';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import vike from 'vike/plugin';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

// 公开 URL 根 -> 物理目录（与 vercel.json rewrites 一一对应，
// check-paths 守卫；页面路由由 Vike 接管）
const PUBLIC_ALIASES: Record<string, string> = {
  '/fonts/': 'assets/fonts/',
  '/images/': 'assets/images/',
  '/Traditional-Simplefild/': 'assets/s2t/',
  '/Extra-Function/': 'apps/extra/',
};

// dev 兼容层：把公开别名路径下的静态资源重写到物理目录，行为对齐生产 vercel.json rewrites。
// 无扩展名的请求是 Vike 页面路由（如 /Extra-Function/litematic-preview），不在此处理。
function devPublicRewrites(): Plugin {
  return {
    name: 'dev-public-rewrites',
    apply: 'serve',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const raw = req.url ?? '';
        const pathname = raw.split('?')[0] ?? '';
        const query = raw.slice(pathname.length);
        // Vercel 注入的分析端点（dev 无平台侧）：直接空响应，避免 Vike 误当路由。
        if (pathname.startsWith('/_vercel/')) {
          res.statusCode = 204;
          res.end();
          return;
        }

        for (const [pub, phys] of Object.entries(PUBLIC_ALIASES)) {
          const base = pub.replace(/\/$/, '');
          if (pathname !== base && !pathname.startsWith(base + '/')) continue;
          if (!path.extname(pathname)) break;
          const rest = pathname.slice(base.length).replace(/^\//, '');
          req.url = '/' + phys + rest + query;
          break;
        }
        next();
      });
    },
  };
}

// 预览（vite preview）下镜像 vercel.json 的公开路径 rewrite：把 /Extra-Function、
// /images 等公开路径映射到输出内的物理目录，便于对构建产物做 E2E（生产由 Vercel 应用同一映射）。
// 与 Vercel 一致：静态文件优先，命中输出文件时不 rewrite（如 Vike 预渲染页面）。
function publicRewritesPreview(): Plugin {
  const outDir = path.join(rootDir, 'dist', 'client');
  const existsAsStatic = (pathname: string): boolean => {
    const abs = path.join(outDir, pathname.replace(/^\//, ''));
    return fs.existsSync(abs) || fs.existsSync(abs + '.html') || fs.existsSync(path.join(abs, 'index.html'));
  };

  const handle: Connect.NextHandleFunction = (req, _res, next) => {
    const raw = req.url ?? '';
    const pathname = raw.split('?')[0] ?? '';
    const query = raw.slice(pathname.length);
    for (const [pub, phys] of Object.entries(PUBLIC_ALIASES)) {
      const base = pub.replace(/\/$/, '');
      if (pathname !== base && !pathname.startsWith(base + '/')) continue;
      if (existsAsStatic(pathname)) break;
      const rest = pathname.slice(base.length).replace(/^\//, '');
      req.url = '/' + phys + rest + query;
      break;
    }
    next();
  };
  return {
    name: 'public-rewrites-preview',
    configurePreviewServer(server) {
      server.middlewares.use(handle);
    },
  };
}

export default defineConfig({
  lint: {
    plugins: ['oxc', 'typescript', 'unicorn'],
    categories: {
      correctness: 'warn',
    },
    env: {
      builtin: true,
    },
    ignorePatterns: [
      'vendor/',
      'dist/',
      'node_modules/',
      'css/*Output.css',
      '**/*.min.js',
      '**/resource/assets.js',
      'apps/extra/litematic-preview/resource/',
      'workers/dist/',
      '.wrangler/',
      'content/',
      'archive/',
      '.docs/',
      '.agents/',
      'temp-opencode/',
      'test-results/',
      'playwright-report/',
      'blob-report/',
    ],
    overrides: [
      {
        files: ['**/*.ts', '**/*.tsx'],
        rules: {
          'constructor-super': 'off',
          'getter-return': 'off',
          'no-class-assign': 'off',
          'no-const-assign': 'off',
          'no-dupe-class-members': 'off',
          'no-dupe-keys': 'off',
          'no-func-assign': 'off',
          'no-import-assign': 'off',
          'no-new-native-nonconstructor': 'off',
          'no-obj-calls': 'off',
          'no-redeclare': 'off',
          'no-setter-return': 'off',
          'no-this-before-super': 'off',
          'no-undef': 'off',
          'no-unreachable': 'off',
          'no-unsafe-negation': 'off',
          'no-var': 'error',
          'no-with': 'off',
          'prefer-const': 'error',
          'prefer-rest-params': 'error',
          'prefer-spread': 'error',
          'no-array-constructor': 'error',
          'no-unused-expressions': 'error',
          'no-unused-vars': [
            'warn',
            {
              argsIgnorePattern: '^_',
              varsIgnorePattern: '^_',
            },
          ],
          'typescript/ban-ts-comment': 'error',
          'typescript/no-duplicate-enum-values': 'error',
          'typescript/no-empty-object-type': 'error',
          'typescript/no-explicit-any': 'error',
          'typescript/no-extra-non-null-assertion': 'error',
          'typescript/no-misused-new': 'error',
          'typescript/no-namespace': 'error',
          'typescript/no-non-null-asserted-optional-chain': 'error',
          'typescript/no-require-imports': 'error',
          'typescript/no-this-alias': 'error',
          'typescript/no-unnecessary-type-constraint': 'error',
          'typescript/no-unsafe-declaration-merging': 'error',
          'typescript/no-unsafe-function-type': 'error',
          'typescript/no-wrapper-object-types': 'error',
          'typescript/prefer-as-const': 'error',
          'typescript/prefer-namespace-keyword': 'error',
          'typescript/triple-slash-reference': 'error',
          'max-lines': [
            'error',
            {
              max: 800,
              skipBlankLines: true,
              skipComments: true,
            },
          ],
        },
        env: {
          es2026: true,
        },
        globals: {
          window: 'readonly',
          document: 'readonly',
          navigator: 'readonly',
          location: 'readonly',
          history: 'readonly',
          localStorage: 'readonly',
          sessionStorage: 'readonly',
          fetch: 'readonly',
          alert: 'readonly',
          confirm: 'readonly',
          setTimeout: 'readonly',
          clearTimeout: 'readonly',
          setInterval: 'readonly',
          clearInterval: 'readonly',
          requestAnimationFrame: 'readonly',
          cancelAnimationFrame: 'readonly',
          console: 'readonly',
          URL: 'readonly',
          URLSearchParams: 'readonly',
          FormData: 'readonly',
          Blob: 'readonly',
          File: 'readonly',
          FileReader: 'readonly',
          CustomEvent: 'readonly',
          Event: 'readonly',
          HTMLElement: 'readonly',
          HTMLCanvasElement: 'readonly',
          Image: 'readonly',
          Audio: 'readonly',
          Worker: 'readonly',
          WebSocket: 'readonly',
          indexedDB: 'readonly',
          crypto: 'readonly',
          btoa: 'readonly',
          atob: 'readonly',
          prompt: 'readonly',
          AbortController: 'readonly',
          IntersectionObserver: 'readonly',
          ResizeObserver: 'readonly',
          process: 'readonly',
          Buffer: 'readonly',
          __dirname: 'readonly',
          __filename: 'readonly',
          module: 'readonly',
          require: 'readonly',
          exports: 'readonly',
          global: 'readonly',
          setImmediate: 'readonly',
          clearImmediate: 'readonly',
        },
      },
      {
        files: ['**/*.tsx', '**/*.jsx'],
        rules: {
          'react/rules-of-hooks': 'error',
          'react/exhaustive-deps': 'warn',
        },
        plugins: ['react'],
      },
      {
        files: ['**/*.js', '**/*.mjs', '**/*.cjs'],
        rules: {
          'max-lines': [
            'error',
            {
              max: 800,
              skipBlankLines: true,
              skipComments: true,
            },
          ],
          'no-undef': 'error',
          'no-unused-vars': [
            'warn',
            {
              argsIgnorePattern: '^_',
            },
          ],
          'no-empty': 'warn',
          eqeqeq: ['warn', 'smart'],
        },
        globals: {
          window: 'readonly',
          document: 'readonly',
          navigator: 'readonly',
          location: 'readonly',
          history: 'readonly',
          localStorage: 'readonly',
          sessionStorage: 'readonly',
          fetch: 'readonly',
          alert: 'readonly',
          confirm: 'readonly',
          setTimeout: 'readonly',
          clearTimeout: 'readonly',
          setInterval: 'readonly',
          clearInterval: 'readonly',
          requestAnimationFrame: 'readonly',
          cancelAnimationFrame: 'readonly',
          console: 'readonly',
          URL: 'readonly',
          URLSearchParams: 'readonly',
          FormData: 'readonly',
          Blob: 'readonly',
          File: 'readonly',
          FileReader: 'readonly',
          CustomEvent: 'readonly',
          Event: 'readonly',
          HTMLElement: 'readonly',
          HTMLCanvasElement: 'readonly',
          Image: 'readonly',
          Audio: 'readonly',
          Worker: 'readonly',
          WebSocket: 'readonly',
          indexedDB: 'readonly',
          crypto: 'readonly',
          btoa: 'readonly',
          atob: 'readonly',
          prompt: 'readonly',
          AbortController: 'readonly',
          IntersectionObserver: 'readonly',
          ResizeObserver: 'readonly',
          process: 'readonly',
          Buffer: 'readonly',
          __dirname: 'readonly',
          __filename: 'readonly',
          module: 'readonly',
          require: 'readonly',
          exports: 'readonly',
          global: 'readonly',
          setImmediate: 'readonly',
          clearImmediate: 'readonly',
          Response: 'readonly',
          Request: 'readonly',
          Headers: 'readonly',
          TextEncoder: 'readonly',
          TextDecoder: 'readonly',
          ReadableStream: 'readonly',
          WritableStream: 'readonly',
          TransformStream: 'readonly',
          caches: 'readonly',
          clients: 'readonly',
          addEventListener: 'readonly',
          removeEventListener: 'readonly',
        },
        env: {
          es2026: true,
        },
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: 'vite-plus',
        specifier: 'vite-plus/oxlint-plugin',
      },
    ],
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',
    },
  },
  fmt: {
    singleQuote: true,
    semi: true,
    trailingComma: 'all',
    printWidth: 120,
    endOfLine: 'lf',
    sortPackageJson: false,
    ignorePatterns: [
      '/vendor/',
      '/dist/',
      '/node_modules/',
      'package-lock.json',
      'pnpm-lock.yaml',
      'skills-lock.json',
      '/test-results/',
      '/playwright-report/',
      '/blob-report/',
      '/css/*Output.css',
      '/css/output.css',
      '*.min.js',
      '**/resource/assets.js',
      '/apps/extra/litematic-preview/resource/',
      '/workers/dist/',
      '/.wrangler/',
      '/content/',
      '/archive/',
      '/assets/',
      '/webfonts/',
      '/.docs/',
      '/.agents/',
      '/.idea/',
      '/sitemap.xml',
      '/robots.txt',
      '/archive/data/database.json',
      '**/database.json',
    ],
  },
  plugins: lazyPlugins(() => [devPublicRewrites(), publicRewritesPreview(), react(), tailwindcss(), vike()]),
  resolve: {
    alias: Object.entries(PUBLIC_ALIASES).map(([pub, phys]) => ({
      find: new RegExp('^' + pub.replace(/\//g, '\\/')),
      replacement: path.resolve(rootDir, phys) + '/',
    })),
  },
  server: {
    host: '0.0.0.0',
    port: 4000,
    open: true,
    cors: true,
  },
});
