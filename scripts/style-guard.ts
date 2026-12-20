import { pathToFileURL } from "node:url";

import ts from "typescript";

import { getSourceComments } from "./source-comments.ts";
import { collectSourceFiles, type SourceFile } from "./source-files.ts";

/** A source convention failure with an actionable location. */
export interface StyleViolation {
  path: string;
  line: number;
  rule: string;
  message: string;
}

const lowerCamelCase = /^(?:_|_?[a-z][a-zA-Z0-9]*)$/;

function hasJsdoc(node: ts.Node): boolean {
  return ts.getJSDocCommentsAndTags(node).some((doc) => ts.isJSDoc(doc) && Boolean(doc.comment));
}

function hasJsx(node: ts.Node): boolean {
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node))
    return true;
  return ts.forEachChild(node, hasJsx) ?? false;
}

function isAmbient(node: ts.Node): boolean {
  if (
    ts.canHaveModifiers(node) &&
    ts.getModifiers(node)?.some((mod) => mod.kind === ts.SyntaxKind.DeclareKeyword)
  ) {
    return true;
  }
  return node.parent ? isAmbient(node.parent) : false;
}

/** Check source conventions without modifying files. */
export function findStyleViolations(files: SourceFile[]): StyleViolation[] {
  const violations: StyleViolation[] = [];
  for (const file of files) {
    const source = ts.createSourceFile(file.path, file.content, ts.ScriptTarget.Latest, true);
    const add = (offset: number, rule: string, message: string) => {
      violations.push({
        path: file.path,
        line: source.getLineAndCharacterOfPosition(offset).line + 1,
        rule,
        message,
      });
    };
    const lines = file.content.split(/\r?\n/);
    if (lines.at(-1) === "") lines.pop();
    if (lines.length > 800)
      add(0, "file-length", `${lines.length} lines; maximum is 800 including comments and blanks`);

    const typescript = /\.tsx?$/.test(file.path);
    const comments = getSourceComments(file);
    const jsxComments: ts.JsxExpression[] = [];
    function findJsxComments(node: ts.Node): void {
      if (ts.isJsxExpression(node) && !node.expression) jsxComments.push(node);
      ts.forEachChild(node, findJsxComments);
    }
    findJsxComments(source);
    let offset = 0;
    for (const line of lines) {
      const onlyComment = comments.some(
        (span) =>
          span.start <= offset + line.search(/\S|$/) && span.end >= offset + line.trimEnd().length,
      );
      if (typescript && Array.from(line).length > 120 && !onlyComment)
        add(offset, "line-length", "Maximum line length is 120");
      offset += line.length + (file.content[offset + line.length] === "\r" ? 2 : 1);
    }
    for (const comment of comments) {
      if (/\p{Script=Han}/u.test(comment.text))
        add(comment.start, "comment-language", "Write comments in English");
      const commentLine = source.getLineAndCharacterOfPosition(comment.start).line;
      const prefix = file.content.slice(
        source.getPositionOfLineAndCharacter(commentLine, 0),
        comment.start,
      );
      const indent = prefix.trim() ? 0 : prefix.length;
      comment.text.split(/\r?\n/).forEach((line, index) => {
        const width = (index === 0 ? indent : 0) + Array.from(line).length;
        const words = line
          .replace(/^\s*(?:\/\/|\/\*\*?|\*|#)\s?/, "")
          .replace(/\s*\*\/$/, "")
          .trim()
          .split(/\s+/);
        const unbreakable = words.length === 1 && Array.from(words[0]!).length > 70;
        if (width > 70 && !unbreakable) {
          add(comment.start, "comment-length", "Wrap comments at 70 characters");
        }
      });
      const jsx = jsxComments.some((node) => node.pos <= comment.start && node.end >= comment.end);
      const directive = /^\/\*\s*(?:@vite-ignore|[#@]__PURE__)\s*\*\/$/.test(comment.text);
      if (
        typescript &&
        comment.text.startsWith("/*") &&
        !comment.text.startsWith("/**") &&
        !jsx &&
        !directive
      ) {
        add(comment.start, "comment-style", "Use // for ordinary comments");
      }
    }
    if (!typescript) continue;

    const documentedOverloads = new Set(
      source.statements
        .filter(hasJsdoc)
        .filter(ts.isFunctionDeclaration)
        .map((node) => node.name?.text),
    );
    const visit = (node: ts.Node): void => {
      const name =
        ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isParameter(node)
          ? node.name
          : undefined;
      if (name && ts.isIdentifier(name) && !isAmbient(node) && name.text !== "DEFAULT_DESC") {
        const component = /^[A-Z][a-zA-Z0-9]*$/.test(name.text) && hasJsx(node);
        if (!lowerCamelCase.test(name.text) && !component) {
          add(name.getStart(source), "naming", `Use lowerCamelCase for ${name.text}`);
        }
      }
      const exported =
        ts.canHaveModifiers(node) &&
        ts.getModifiers(node)?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword);
      if (
        exported &&
        (ts.isFunctionDeclaration(node) ||
          ts.isVariableStatement(node) ||
          ts.isInterfaceDeclaration(node) ||
          ts.isTypeAliasDeclaration(node) ||
          ts.isClassDeclaration(node) ||
          ts.isEnumDeclaration(node))
      ) {
        const documented =
          hasJsdoc(node) ||
          (ts.isFunctionDeclaration(node) && documentedOverloads.has(node.name?.text));
        if (!documented) add(node.getStart(source), "jsdoc", "Document exported APIs with JSDoc");
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return violations;
}

function main(): void {
  const files = collectSourceFiles();
  const violations = findStyleViolations(files);
  for (const violation of violations) {
    console.error(`${violation.path}:${violation.line}: ${violation.rule}: ${violation.message}`);
  }
  if (violations.length) process.exitCode = 1;
  else console.log(`Style guard: ${files.length} files OK`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
