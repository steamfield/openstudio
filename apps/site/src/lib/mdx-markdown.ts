/**
 * Turns an MDX page body into plain Markdown for the exports: the ESM import
 * block MDX pages open with goes; every later line is kept as written.
 */

const IMPORT_LINE = /^import\s/;

/** MDX source as plain Markdown, without its leading import block. */
export function mdxToMarkdown(body: string): string {
  const lines = body.split('\n');
  const firstContent = lines.findIndex((line) => line.trim() !== '' && !IMPORT_LINE.test(line));
  return firstContent === -1 ? '' : lines.slice(firstContent).join('\n');
}
