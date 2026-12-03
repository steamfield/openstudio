/**
 * Turns an MDX page body into plain Markdown for the exports: the ESM import
 * block MDX pages open with goes; a line that is only a self-closing component
 * named in `components` becomes that component's Markdown; every other line,
 * and every line inside fenced code, is kept as written.
 */

const IMPORT_LINE = /^import\s/;

const COMPONENT_LINE = /^\s*<([A-Z][A-Za-z0-9]*)\s*\/>\s*$/;

/** A fence opener or closer, as markdown-links.ts reads it: three or more backticks or tildes. */
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;

/** MDX source as plain Markdown, without its leading import block. */
export function mdxToMarkdown(
  body: string,
  components: Readonly<Record<string, () => string>> = {},
): string {
  const lines = body.split('\n');
  const firstContent = lines.findIndex((line) => line.trim() !== '' && !IMPORT_LINE.test(line));
  if (firstContent === -1) return '';
  let fence: string | undefined;
  return lines
    .slice(firstContent)
    .map((line) => {
      const marker = FENCE.exec(line)?.[1];
      if (fence !== undefined) {
        // A fence closes on a marker of the same character, at least as long as the opener.
        if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = undefined;
        return line;
      }
      if (marker) {
        fence = marker;
        return line;
      }
      const name = COMPONENT_LINE.exec(line)?.[1];
      const render =
        name !== undefined && Object.hasOwn(components, name) ? components[name] : undefined;
      return render ? render() : line;
    })
    .join('\n');
}
