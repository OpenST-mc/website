// 构建本地 vendor 库：复制第三方 dist 文件 + esbuild 打包/压缩
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import sharp from 'sharp';
import { brotliCompressSync } from 'node:zlib';
import { buildViewerPack } from './build-viewer-pack.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'vendor');
const viewerDir = 'apps/extra/litematic-preview/resource';
const viewerOutputs = ['mesh-worker.js', 'models.zip', 'models.zip.br', 'nucleation.wasm', 'nucleation.wasm.br'];
const manifestPath = path.join(__dirname, 'vendor-manifest.json');

const copies = [
  { from: 'node_modules/jszip/dist/jszip.min.js', to: 'jszip.min.js' },
  { from: 'node_modules/dompurify/dist/purify.min.js', to: 'purify.min.js' },
  { from: 'node_modules/pako/dist/browser/pako.umd.min.js', to: 'pako.min.js' },
  { from: 'node_modules/deepslate/dist/deepslate.umd.js', to: 'deepslate.umd.js' },
  { from: 'node_modules/gl-matrix/gl-matrix-min.js', to: 'gl-matrix-min.js' },
  { from: 'node_modules/@fortawesome/fontawesome-free/css/all.min.css', to: 'font-awesome.css' },
  { from: 'node_modules/material-icons/iconfont/material-icons.css', to: 'material-icons.css' },
  { from: 'node_modules/material-icons/iconfont/material-icons.woff2', to: 'material-icons.woff2' },
  { from: 'node_modules/material-icons/iconfont/material-icons.woff', to: 'material-icons.woff' },
];

const dirCopies = [
  // font-awesome css 内 url 为 ../webfonts/，需放在 /webfonts/ 根目录
  { from: 'node_modules/@fortawesome/fontawesome-free/webfonts', to: 'webfonts' },
];

function filesUnder(directory) {
  return fs
    .readdirSync(path.join(root, directory), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)));
}

function digestFiles(files) {
  const hash = createHash('sha256');
  for (const file of [...new Set(files)].sort()) {
    const digest = createHash('sha256')
      .update(fs.readFileSync(path.join(root, file)))
      .digest('hex');
    hash.update(`${file.split(path.sep).join('/')}\0${digest}\n`);
  }
  return hash.digest('hex');
}

function inputKey(bundleSources) {
  const viewerOutputPaths = viewerOutputs.map((file) => path.join(viewerDir, file));
  const inputs = [
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'scripts/build-vendor.js',
    'scripts/build-viewer-pack.js',
    'node_modules/nucleation/nucleation.wasm',
    ...copies.map(({ from }) => from),
    ...dirCopies.flatMap(({ from }) => filesUnder(from)),
    ...filesUnder(viewerDir).filter((file) => !viewerOutputPaths.includes(file)),
    ...bundleSources,
  ];
  const tools = {
    esbuild: esbuild.version,
    brotli: process.versions.brotli,
    zlib: process.versions.zlib,
    sharp: sharp.versions.sharp,
    vips: sharp.versions.vips,
    png: sharp.versions.png,
    pngCompression: sharp.versions['zlib-ng'],
  };
  return createHash('sha256').update(JSON.stringify(tools)).update(digestFiles(inputs)).digest('hex');
}

function outputDigest() {
  return digestFiles([
    ...copies.map(({ to }) => path.join('vendor', to)),
    ...dirCopies.flatMap(({ to }) => filesUnder(to)),
    'vendor/insights.bundle.js',
    'vendor/marked.min.js',
    ...viewerOutputs.map((file) => path.join(viewerDir, file)),
  ]);
}

async function build() {
  fs.mkdirSync(outDir, { recursive: true });

  const viewerOutputDir = path.join(root, viewerDir);
  await buildViewerPack(viewerOutputDir);
  const mesh = await esbuild.build({
    absWorkingDir: root,
    entryPoints: ['src/pages/litematic-preview/mesh-worker.ts'],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    external: ['fs'],
    outfile: path.join(viewerOutputDir, 'mesh-worker.js'),
    metafile: true,
  });
  fs.copyFileSync(
    path.join(root, 'node_modules/nucleation/nucleation.wasm'),
    path.join(viewerOutputDir, 'nucleation.wasm'),
  );
  fs.writeFileSync(
    path.join(viewerOutputDir, 'nucleation.wasm.br'),
    brotliCompressSync(fs.readFileSync(path.join(viewerOutputDir, 'nucleation.wasm'))),
  );

  for (const c of copies) {
    fs.copyFileSync(path.join(root, c.from), path.join(outDir, c.to));
    console.log(`已复制: ${c.to}`);
  }

  for (const d of dirCopies) {
    fs.cpSync(path.join(root, d.from), path.join(root, d.to), { recursive: true });
    console.log(`已复制目录: ${d.to}`);
  }

  const insights = await esbuild.build({
    absWorkingDir: root,
    entryPoints: [path.join(root, 'packages/js/insights-src.js')],
    bundle: true,
    minify: true,
    format: 'iife',
    outfile: path.join(outDir, 'insights.bundle.js'),
    metafile: true,
  });
  console.log('已打包: insights.bundle.js');

  await esbuild.build({
    entryPoints: [path.join(root, 'node_modules/marked/lib/marked.umd.js')],
    bundle: true,
    minify: true,
    format: 'iife',
    outfile: path.join(outDir, 'marked.min.js'),
  });
  console.log('已压缩: marked.min.js');

  const bundleSources = [...new Set([...Object.keys(mesh.metafile.inputs), ...Object.keys(insights.metafile.inputs)])]
    .filter((file) => !file.startsWith('node_modules/'))
    .sort();
  const manifest = { bundleSources, inputKey: inputKey(bundleSources), outputDigest: outputDigest() };
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

function matchesManifest() {
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    return manifest.inputKey === inputKey(manifest.bundleSources) && manifest.outputDigest === outputDigest();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
}

async function main() {
  if (!process.argv.includes('--force') && matchesManifest()) {
    console.log('已校验 vendor 与预览器产物；无需重新打包');
    return;
  }
  if (process.argv.includes('--check')) {
    throw new Error(
      'Vendor artifacts are stale or modified. Run pnpm run build:vendor and commit the outputs and manifest.',
    );
  }
  await build();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
