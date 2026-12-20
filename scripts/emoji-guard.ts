import { pathToFileURL } from "node:url";

import { collectSourceFiles, type SourceFile } from "./source-files.ts";

export type { SourceFile } from "./source-files.ts";

/** An emoji occurrence outside the allowed input default. */
export interface EmojiViolation {
  path: string;
  line: number;
  emoji: string;
}

// Emoji presentation, or an emoji base plus variation selector.
// Typographic marks (e.g. U+2715) are not matched.
const emojiPattern = /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)/gu;
const defaultDescStart = /^\s*(?:export\s+)?const\s+DEFAULT_DESC\s*=/;
const commentStart = /^\s*(?:\/\/|\/\*|\*)/;

// Input default descriptions are the sole emoji exception.
/** Find prohibited emoji while preserving input descriptions. */
export function findEmojiViolations(files: SourceFile[]): EmojiViolation[] {
  const violations: EmojiViolation[] = [];
  for (const file of files) {
    let inDefaultDesc = false;
    file.content.split(/\r?\n/).forEach((line, index) => {
      if (defaultDescStart.test(line)) inDefaultDesc = true;
      const isComment = commentStart.test(line);
      const matches = line.match(emojiPattern);
      if (matches && (!inDefaultDesc || isComment)) {
        for (const emoji of matches) {
          violations.push({ path: file.path, line: index + 1, emoji });
        }
      }
      if (inDefaultDesc && /;\s*$/.test(line)) inDefaultDesc = false;
    });
  }
  return violations;
}

function main(): void {
  const sources = collectSourceFiles();
  const violations = findEmojiViolations(sources);
  if (violations.length === 0) {
    console.log(`Emoji guard: ${sources.length} files OK`);
    return;
  }
  for (const violation of violations) {
    console.error(`${violation.path}:${violation.line}: ${violation.emoji}`);
  }
  console.error(`Emoji guard: ${violations.length} violation(s)`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
