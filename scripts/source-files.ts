import fs from "node:fs";
import path from "node:path";

/** A source snapshot shared by repository quality guards. */
export interface SourceFile {
  path: string;
  content: string;
}

const extensions = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".css",
  ".yml",
  ".yaml",
  ".json",
  ".jsonc",
  ".sh",
]);
const ignoredDirs = new Set([
  ".git",
  ".agents",
  ".agent",
  ".codex",
  ".docs",
  ".idea",
  ".wrangler",
  ".vitest",
  "node_modules",
  "vendor",
  "dist",
  "dist-ssr",
  "test-results",
  "playwright-report",
  "blob-report",
  "coverage",
]);
const ignoredRoots = new Set(["content", "archive", "assets", "webfonts", "temp-opencode"]);

/** Read owned sources, including configs and untracked files. */
export function collectSourceFiles(root = process.cwd()): SourceFile[] {
  const files: SourceFile[] = [];
  function visit(dir: string): void {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const relative = path.relative(root, full).replaceAll("\\", "/");
        if (ignoredDirs.has(entry.name) || (dir === root && ignoredRoots.has(entry.name))) continue;
        if (relative !== "apps/extra/litematic-preview/resource") visit(full);
      } else if (entry.isFile() && extensions.has(path.extname(entry.name))) {
        if (
          /\.min\.js$|Output\.css$|^output\.css$|^(pnpm|package|skills)-lock\.(yaml|json)$/.test(
            entry.name,
          )
        )
          continue;
        const relative = path.relative(root, full).replaceAll("\\", "/");
        // The archive importer generates this database snapshot.
        if (relative === "data/function-index.json") continue;
        files.push({ path: relative, content: fs.readFileSync(full, "utf8") });
      }
    }
  }
  visit(root);
  return files;
}
