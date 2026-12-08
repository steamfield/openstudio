/**
 * Turns an MDX page body into plain Markdown for the exports: the ESM import
 * block MDX pages open with goes; a component named in `components` becomes
 * that component's Markdown, whether it is self-closing or wraps children and
 * whether its tag spans one line or several; every other line, and every line
 * inside fenced code, is kept as written. An unknown component is kept too, so
 * the build's leftover-JSX check fails on it.
 */

/** The start of an ESM import: a binding, a `{` or `*` list, or a bare module string. Prose like "import is a keyword." does not match. */
const IMPORT_START = /^import\s*(?:["']|[{*]|[\w$]+\s*(?:,|\sfrom\b))/;

/** The end of an import statement: its module string, then an optional `;`. */
const IMPORT_END = /["'][^"']*["']\s*;?\s*$/;

/** A line that opens a component tag: optional indent, `<`, then a capitalized name. */
const COMPONENT_START = /^\s*<([A-Z][A-Za-z0-9]*)(?=[\s/>]|$)/;

/** A fence opener or closer, as markdown-links.ts reads it: three or more backticks or tildes. */
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;

const ATTRIBUTE_NAME = /[A-Za-z_][\w:.-]*/y;

/** A component's props as written: string props as their text, bare attributes as `true`. */
export type ComponentProps = Readonly<Record<string, string | true>>;

/** Writes one component as Markdown; `page` names the page, for errors. */
export type ComponentRenderer = (props: ComponentProps, page: string) => string;

/** What `mdxToMarkdown` renders and which page it is, so errors can name it. */
export type MdxExportOptions = {
  page: string;
  components?: Readonly<Record<string, ComponentRenderer>>;
};

/** Thrown when a rendered component's tag can't be read: unterminated, unclosed, or with an expression prop. */
export class MdxComponentError extends Error {}

/** The index of the line that ends the import starting at `start`, or -1 when it is not an import. */
function importEnd(lines: readonly string[], start: number): number {
  if (!IMPORT_START.test(lines[start] ?? '')) return -1;
  for (let index = start; index < lines.length; index++) {
    if (IMPORT_END.test(lines[index] ?? '')) return index;
  }
  return -1;
}

/** MDX source as plain Markdown, without its import statements. */
export function mdxToMarkdown(body: string, { page, components = {} }: MdxExportOptions): string {
  const lines = body.split('\n');
  const output: string[] = [];
  let fence: string | undefined;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? '';
    if (fence === undefined) {
      const importLast = importEnd(lines, index);
      if (importLast !== -1) {
        index = importLast;
        continue;
      }
      if (output.length === 0 && line.trim() === '') continue;
    }
    const marker = FENCE.exec(line)?.[1];
    if (fence !== undefined) {
      // A fence closes on a marker of the same character, at least as long as the opener.
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = undefined;
      output.push(line);
      continue;
    }
    if (marker) {
      fence = marker;
      output.push(line);
      continue;
    }
    const name = COMPONENT_START.exec(line)?.[1];
    const render =
      name !== undefined && Object.hasOwn(components, name) ? components[name] : undefined;
    if (name === undefined || render === undefined) {
      output.push(line);
      continue;
    }
    const block = readComponent(lines.slice(index).join('\n'), name, page);
    const indent = /^\s*/.exec(line)?.[0] ?? '';
    for (const renderedLine of render(block.props, page).split('\n')) {
      output.push(renderedLine === '' ? renderedLine : indent + renderedLine);
    }
    index += block.lineCount - 1;
  }
  return output.join('\n');
}

/** One component read from the MDX: its props and how many source lines it takes. */
type ComponentBlock = { props: ComponentProps; lineCount: number };

/**
 * Reads the component `name` that opens `text`, through its `/>` or its matching
 * closing tag, which must end its line.
 *
 * @throws {MdxComponentError} Naming the page when the tag can't be read.
 */
function readComponent(text: string, name: string, page: string): ComponentBlock {
  const fail = (problem: string) =>
    new MdxComponentError(`Docs page "${page}": <${name}> ${problem}`);
  const { props, end, selfClosing } = readOpeningTag(
    text,
    text.indexOf('<') + 1 + name.length,
    fail,
  );
  const blockEnd = selfClosing ? end : closingTagEnd(text, name, end, fail);
  const lineEnd = text.indexOf('\n', blockEnd);
  const rest = text.slice(blockEnd, lineEnd === -1 ? undefined : lineEnd);
  if (rest.trim() !== '') {
    throw fail(
      `is followed by "${rest.trim()}" on the same line. Put the component on its own lines.`,
    );
  }
  return { props, lineCount: text.slice(0, blockEnd).split('\n').length };
}

/** Reads attributes from `start` up to the opening tag's `>` or `/>`. */
function readOpeningTag(
  text: string,
  start: number,
  fail: (problem: string) => MdxComponentError,
): { props: ComponentProps; end: number; selfClosing: boolean } {
  const props: Record<string, string | true> = {};
  let at = start;
  for (;;) {
    while (/\s/.test(text[at] ?? '')) at++;
    if (text.startsWith('/>', at)) return { props, end: at + 2, selfClosing: true };
    if (text[at] === '>') return { props, end: at + 1, selfClosing: false };
    if (at >= text.length) throw fail('never closes its tag. End it with ">" or "/>".');
    ATTRIBUTE_NAME.lastIndex = at;
    const attribute = ATTRIBUTE_NAME.exec(text)?.[0];
    if (attribute === undefined) {
      throw fail(
        `has "${text.slice(at, at + 20)}" where a prop should be. The Markdown export reads only string props, such as demo="...".`,
      );
    }
    at += attribute.length;
    if (text[at] !== '=') {
      props[attribute] = true;
      continue;
    }
    const quote = text[at + 1];
    if (quote !== '"' && quote !== "'") {
      throw fail(
        `sets ${attribute} to an expression. The Markdown export reads only string props; write ${attribute}="...".`,
      );
    }
    const close = text.indexOf(quote, at + 2);
    if (close === -1) throw fail(`never closes the quote of ${attribute}.`);
    props[attribute] = text.slice(at + 2, close);
    at = close + 1;
  }
}

/** Where the `</name>` matching an opening tag that ends at `from` ends, counting nested `<name>` tags. */
function closingTagEnd(
  text: string,
  name: string,
  from: number,
  fail: (problem: string) => MdxComponentError,
): number {
  const tags = new RegExp(`<(/?)${name}\\b[^>]*?(/?)>`, 'g');
  tags.lastIndex = from;
  let depth = 1;
  for (let tag = tags.exec(text); tag !== null; tag = tags.exec(text)) {
    if (tag[1] === '/') depth--;
    else if (tag[2] !== '/') depth++;
    if (depth === 0) return tag.index + tag[0].length;
  }
  throw fail(`is never closed. Add </${name}> or make it self-closing.`);
}
