/**
 * Turns an MDX page body into plain Markdown for the exports: the ESM import
 * block MDX pages open with goes; a line that is only a self-closing component
 * named in `components` becomes that component's Markdown; every other line is
 * kept as written.
 */

const IMPORT_LINE = /^import\s/;

const COMPONENT_LINE = /^\s*<([A-Z][A-Za-z0-9]*)\s*\/>\s*$/;

/** MDX source as plain Markdown, without its leading import block. */
export function mdxToMarkdown(
  body: string,
  components: Readonly<Record<string, () => string>> = {},
): string {
  const lines = body.split('\n');
  const firstContent = lines.findIndex((line) => line.trim() !== '' && !IMPORT_LINE.test(line));
  if (firstContent === -1) return '';
  return lines
    .slice(firstContent)
    .map((line) => {
      const name = COMPONENT_LINE.exec(line)?.[1];
      const render =
        name !== undefined && Object.hasOwn(components, name) ? components[name] : undefined;
      return render ? render() : line;
    })
    .join('\n');
}
