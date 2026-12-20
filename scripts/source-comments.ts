import ts from "typescript";

import type { SourceFile } from "./source-files.ts";

/** A syntactic comment span, excluding strings. */
export interface SourceComment {
  start: number;
  end: number;
  text: string;
}

function stylesheetComments(content: string, yaml: boolean): SourceComment[] {
  const comments: SourceComment[] = [];
  let quote = "";
  for (let index = 0; index < content.length; index++) {
    const char = content[index];
    if (quote) {
      if (char === "\\") index++;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    const isComment = yaml
      ? char === "#" && (index === 0 || /\s/.test(content[index - 1]!))
      : content.slice(index, index + 2) === "/*";
    if (!isComment) continue;
    const start = index;
    const closing = content.indexOf(yaml ? "\n" : "*/", index + 1);
    const end = closing === -1 ? content.length : closing + (yaml ? 0 : 2);
    comments.push({ start, end, text: content.slice(start, end) });
    index = end - 1;
  }
  return comments;
}

/** Parse comments while preserving URLs and localized strings. */
export function getSourceComments(file: SourceFile): SourceComment[] {
  if (file.path.endsWith(".json")) return [];
  if (/\.(css|ya?ml|sh)$/.test(file.path))
    return stylesheetComments(file.content, !file.path.endsWith(".css"));
  const service = ts.createLanguageService({
    getScriptFileNames: () => [file.path],
    getScriptVersion: () => "0",
    getScriptSnapshot: (name) =>
      name === file.path ? ts.ScriptSnapshot.fromString(file.content) : undefined,
    getCurrentDirectory: () => process.cwd(),
    getCompilationSettings: () => ({ allowJs: true }),
    getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
    fileExists: (name) => ts.sys.fileExists(name),
    readFile: (name) => ts.sys.readFile(name),
  });
  try {
    return service
      .getSyntacticClassifications(file.path, { start: 0, length: file.content.length })
      .filter((span) => span.classificationType === "comment")
      .map(({ textSpan }) => ({
        start: textSpan.start,
        end: textSpan.start + textSpan.length,
        text: file.content.slice(textSpan.start, textSpan.start + textSpan.length),
      }));
  } finally {
    service.dispose();
  }
}
