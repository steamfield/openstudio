/**
 * Rewrites every link and image target in a Markdown (or MDX) source: inline
 * `[text](target)` links, reference definitions and `href`/`src` attributes.
 * Fenced code blocks and inline code spans are left as written, since a link
 * shown as code is an example, not a link.
 */

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const CODE_SPAN = /(`+)[^`]*?\1/g;
const INLINE_TARGET = /(\]\(\s*)(<[^>]*>|[^\s)]+)/g;
const DEFINITION = /^(\s{0,3}\[[^\]]+\]:\s*)(<[^>]*>|\S+)/;
const ATTRIBUTE = /(\b(?:href|src)=")([^"]*)(")/g;

/** `markdown` with each link target passed through `rewrite`; code is untouched. */
export function mapMarkdownLinks(markdown: string, rewrite: (href: string) => string): string {
  const target = (raw: string) =>
    raw.startsWith('<') ? `<${rewrite(raw.slice(1, -1))}>` : rewrite(raw);
  let fence: string | undefined;
  return markdown
    .split('\n')
    .map((line) => {
      const marker = FENCE.exec(line)?.[1];
      if (fence !== undefined) {
        if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = undefined;
        return line;
      }
      if (marker) {
        fence = marker;
        return line;
      }
      return mapOutsideCode(line, (text) =>
        text
          .replace(DEFINITION, (_, lead: string, raw: string) => lead + target(raw))
          .replace(INLINE_TARGET, (_, lead: string, raw: string) => lead + target(raw))
          .replace(
            ATTRIBUTE,
            (_, lead: string, raw: string, end: string) => lead + rewrite(raw) + end,
          ),
      );
    })
    .join('\n');
}

/** Applies `edit` to the parts of `line` outside inline code spans. */
function mapOutsideCode(line: string, edit: (text: string) => string): string {
  let result = '';
  let last = 0;
  for (const span of line.matchAll(CODE_SPAN)) {
    result += edit(line.slice(last, span.index)) + span[0];
    last = span.index + span[0].length;
  }
  return result + edit(line.slice(last));
}
