import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { viewerEngineFiles, viewerEngineVersion, viewerResourceDir } from "./viewer-assets.ts";

// SSG emits HTML and hashed assets into dist/client.
// Copy public directories there to preserve their published URLs.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist", "client");

const dirs = ["archive", "assets", "content", "vendor", "webfonts"];
// Preserve the legacy font URL using the Fontsource package.
const compatFonts = [
  {
    from: "node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2",
    to: "assets/fonts/JetBrainsMono-Bold.woff2",
  },
];
// Vike generates index.html and 404.html; never overwrite them.
const files = ["robots.txt", "sitemap.xml"];

const skipDotGit = (src: string) => !path.basename(src).startsWith(".git");

let dirCount = 0;
for (const rel of dirs) {
  const src = path.join(root, rel);
  if (!fs.existsSync(src)) {
    console.warn(`[build-static] 跳过缺失目录: ${rel}`);
    continue;
  }
  fs.cpSync(src, path.join(out, rel), { recursive: true, filter: skipDotGit });
  dirCount++;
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

const required = [path.join(out, "index.html"), path.join(out, "404.html")];
for (const f of required) {
  if (!fs.existsSync(f)) {
    console.error(`[build-static] 缺少必需产物: ${path.relative(root, f)}`);
    process.exit(1);
  }
}

console.log(`[build-static] 已拷贝 ${dirCount} 个目录、${fileCount} 个根文件到 dist/client`);
