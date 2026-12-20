import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, it, expect } from "vite-plus/test";

// Vercel renames compiled Edge modules to .js without rewriting
// imports;
// relative .ts/.tsx specifiers therefore fail deployment validation.
const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..", "api");
const tsExtImport = /(?:from|import\s*\()\s*['"](\.[^'"]*\.tsx?)['"]/g;

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTsFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

describe("api/** 导入约束（Vercel Edge）", () => {
  it("相对导入不得带 .ts/.tsx 扩展名", () => {
    const offenders: string[] = [];
    for (const file of collectTsFiles(apiDir)) {
      const source = fs.readFileSync(file, "utf-8");
      for (const match of source.matchAll(tsExtImport)) {
        offenders.push(`${path.relative(apiDir, file)}: ${match[1]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

// Vercel's bare API catch-all matches a single path segment only.
// Create an explicit file for each Auth.js route.
const requiredAuthRoutes = [
  "session.ts",
  "csrf.ts",
  "providers.ts",
  "signin.ts",
  "signout.ts",
  "error.ts",
  "verify-request.ts",
  "signin/[provider].ts",
  "callback/[provider].ts",
];

describe("api/auth 路由（单段 catch-all 限制）", () => {
  it("Auth.js 每条路由都有显式文件", () => {
    for (const rel of requiredAuthRoutes) {
      const file = path.join(apiDir, "auth", ...rel.split("/"));
      expect(fs.existsSync(file), `缺少显式路由: api/auth/${rel}`).toBe(true);
    }
  });

  it("不再使用 [...catchall] 形态", () => {
    const entries = fs.readdirSync(path.join(apiDir, "auth"));
    expect(entries.filter((name) => name.includes("[..."))).toEqual([]);
  });
});
