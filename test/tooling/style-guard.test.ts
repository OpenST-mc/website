import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";

import { collectSourceFiles } from "../../scripts/source-files.ts";
import { findStyleViolations } from "../../scripts/style-guard.ts";

const rules = (content: string, path = "src/example.ts") =>
  findStyleViolations([{ path, content }]).map((violation) => violation.rule);

describe("source style guard", () => {
  it("rejects internal constants and helpers outside lowerCamelCase", () => {
    expect(rules("const WORKER_BASE = 1; function read_value() {}")).toEqual(["naming", "naming"]);
    expect(rules("function readValue(INTERNAL_VALUE: string) {}")).toEqual(["naming"]);
  });

  it("preserves external fields, constructors, components and ambient names", () => {
    expect(
      rules(
        [
          'import { External_API as externalApi } from "external";',
          "declare const VIEWER_ENGINE_VERSION: string;",
          "interface ArchiveItem { sub_id: string; }",
          "class HttpError extends Error {}",
          "const { sub_id } = externalApi;",
          'const DEFAULT_DESC = "input default";',
          "const ignore = (_: unknown) => undefined;",
          "function ArchiveCard() { return <div />; }",
        ].join("\n"),
        "src/example.tsx",
      ),
    ).toEqual([]);
  });

  it("requires JSDoc for exported functions, values and types", () => {
    expect(
      rules("export function readValue() {}\nexport const limit = 1;\nexport type Value = string;"),
    ).toEqual(["jsdoc", "jsdoc", "jsdoc"]);
    expect(
      rules("/** Reject paths outside the archive. */\nexport function readValue() {}"),
    ).toEqual([]);
    expect(rules("// Reject paths outside the archive.\nexport function readValue() {}")).toEqual([
      "jsdoc",
    ]);
    expect(rules("/** */\nexport function readValue() {}")).toEqual(["jsdoc"]);
  });

  it("shares overload documentation and leaves re-exports with their owner", () => {
    expect(
      rules(
        [
          "/** Preserve the caller-selected return type. */",
          "export function readValue(input: string): string;",
          "export function readValue(input: number): number;",
          "export function readValue(input: string | number) { return input; }",
          "export { readValue as read };",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("requires line comments while allowing JSX and compiler directives", () => {
    expect(rules("/* Keep invalid input out of the cache. */")).toEqual(["comment-style"]);
    expect(
      rules("const view = <div>{/* Explain the control. */}</div>;", "src/example.tsx"),
    ).toEqual([]);
    expect(rules("const promise = import(/* @vite-ignore */ url);")).toEqual([]);
    expect(rules("const value = { /* Keep invalid input out of the cache. */ };")).toEqual([
      "comment-style",
    ]);
    expect(
      rules("const view = <div>{ /* Explain the control. */ }</div>;", "src/example.tsx"),
    ).toEqual([]);
  });

  it("checks comment language without touching localized strings", () => {
    const chinese = String.fromCodePoint(0x6d4b, 0x8bd5);
    for (const [path, content] of [
      ["src/example.ts", `// ${chinese}`],
      ["src/example.tsx", `const view = <div>{/* ${chinese} */}</div>;`],
      ["workers/example.js", `// ${chinese}`],
      ["css/example.css", `/* ${chinese} */`],
      ["wrangler.jsonc", `// ${chinese}\n{}`],
      [".github/workflows/example.yml", `# ${chinese}\nname: CI`],
      ["scripts/example.sh", `#!/bin/bash\n# ${chinese}`],
    ]) {
      expect(rules(content!, path!)).toContain("comment-language");
    }
    expect(rules(`const message = "${chinese} // user-facing text";`)).toEqual([]);
  });

  it("enforces 120 characters per line even inside strings", () => {
    expect(rules(`const value = '${"x".repeat(121)}';`)).toEqual(["line-length"]);
    expect(rules(`/** Reason. */ const value = '${"x".repeat(121)}';`)).toEqual(["line-length"]);
  });

  it("enforces 70-character comments and permits unbreakable references", () => {
    expect(rules(`// ${"word ".repeat(15)}`)).toEqual(["comment-length"]);
    expect(rules(`// https://example.com/${"x".repeat(80)}`)).toEqual([]);
    expect(rules(`// ${"word ".repeat(20)} https://example.com/reference`)).toEqual([
      "comment-length",
    ]);
    expect(rules(`// ${"word ".repeat(20)} https://example.com/${"x".repeat(80)}`)).toEqual([
      "comment-length",
    ]);
  });

  it("counts blank lines and comments toward the 800-line limit in every language", () => {
    expect(rules("\n".repeat(800))).toEqual([]);
    expect(rules("\n".repeat(801))).toEqual(["file-length"]);
    expect(rules("/* Reason. */\n".repeat(801), "css/example.css")).toEqual(["file-length"]);
    expect(rules("// Reason.\n".repeat(801), "workers/example.js")).toEqual(["file-length"]);
  });

  it("scans root configs and archive pages while excluding generated assets", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "style-sources-"));
    const sources = [
      "vite.config.ts",
      "src/pages/archive/+Page.tsx",
      "workers/src/index.js",
      "css/input.css",
      "package.json",
      "scripts/publish.sh",
    ];
    const generated = [
      "content/example.ts",
      "archive/database.js",
      "vendor/test.js",
      "css/output.css",
      "skills-lock.json",
      "data/function-index.json",
    ];
    try {
      for (const file of [...sources, ...generated]) {
        const full = path.join(root, file);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, "");
      }
      expect(
        collectSourceFiles(root)
          .map((file) => file.path)
          .sort(),
      ).toEqual(sources.sort());
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
