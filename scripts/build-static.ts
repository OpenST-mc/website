import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { viewerEngineFiles, viewerEngineVersion, viewerResourceDir } from './viewer-assets.ts';
import { isPublicArchiveEntry, isPublicStaticPath } from './static-files.ts';
import type { DownloadManifest } from '../data/download-contract.js';
import { preparedArchiveSource } from './prepare-archive.ts';
import { verifyHistoryPublication } from './prepare-archive-history.ts';

// SSG emits HTML and hashed assets into dist/client.
// Copy public directories there to preserve their published URLs.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist', 'client');
const prepared = preparedArchiveSource(root);
const historyDescriptor = JSON.parse(
  fs.readFileSync(path.join(root, 'data/archive-history-generation.json'), 'utf8'),
) as {
  generation: string;
};
const historySource = path.join(root, 'archive/data/history');
fs.rmSync(path.join(out, 'archive/data/history'), { recursive: true, force: true });

const dirs = ['archive', 'assets', 'content', 'vendor', 'webfonts'];
// Preserve the legacy font URL using the Fontsource package.
const compatFonts = [
  {
    from: 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2',
    to: 'assets/fonts/JetBrainsMono-Bold.woff2',
  },
];
// Vike generates index.html and 404.html; never overwrite them.
const files = ['robots.txt', 'sitemap.xml'];

const publicFile = (src: string) => {
  const relative = path.relative(historySource, src);
  if (!relative.startsWith('..') && !path.isAbsolute(relative) && relative !== '') {
    if (relative.split(path.sep)[0] !== historyDescriptor.generation) return false;
  }
  return isPublicStaticPath(root, src);
};

let dirCount = 0;
for (const rel of dirs) {
  const src = rel === 'content' ? prepared.contentDir : path.join(root, rel);
  if (!fs.existsSync(src)) {
    console.warn(`[build-static] 跳过缺失目录: ${rel}`);
    continue;
  }
  fs.cpSync(src, path.join(out, rel), {
    recursive: true,
    filter: rel === 'content' ? (filename) => isPublicArchiveEntry(root, src, filename) : publicFile,
  });
  dirCount++;
}

const downloads = prepared.downloadsDir;
const downloadManifest: DownloadManifest = JSON.parse(
  fs.readFileSync(path.join(root, 'data/litematic-downloads.json'), 'utf8'),
);
const downloadOutput = path.join(out, 'archive-downloads');
fs.mkdirSync(downloadOutput, { recursive: true });
for (const hash of new Set(Object.values(downloadManifest.files).map((file) => file.sha256))) {
  fs.copyFileSync(path.join(downloads, hash), path.join(downloadOutput, hash));
}

const version = viewerEngineVersion(root);
const versionDir = path.join(out, viewerResourceDir, version);
fs.mkdirSync(versionDir, { recursive: true });
for (const file of viewerEngineFiles) {
  fs.copyFileSync(path.join(root, viewerResourceDir, file), path.join(versionDir, file));
}

let fileCount = 0;
for (const rel of files) {
  const src = path.join(root, rel);
  if (!fs.existsSync(src)) continue;
  fs.copyFileSync(src, path.join(out, rel));
  fileCount++;
}

for (const { from, to } of compatFonts) {
  const dest = path.join(out, to);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(root, from), dest);
  fileCount++;
}

const required = [path.join(out, 'index.html'), path.join(out, '404.html')];
for (const f of required) {
  if (!fs.existsSync(f)) {
    console.error(`[build-static] 缺少必需产物: ${path.relative(root, f)}`);
    process.exit(1);
  }
}

const historyFailures = verifyHistoryPublication(root, out);
if (historyFailures.length) throw new Error(historyFailures.join('\n'));
console.log(`[build-static] 已拷贝 ${dirCount} 个目录、${fileCount} 个根文件到 dist/client`);
