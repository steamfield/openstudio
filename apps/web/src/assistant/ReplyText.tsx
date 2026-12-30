/** Renders assistant markdown in the panel's type, with inline color previews and tables. */
import { gfmTableFromMarkdown } from 'mdast-util-gfm-table';
import { gfmTable } from 'micromark-extension-gfm-table';
import { createContext, useContext } from 'react';
import { Group } from 'react-aria-components';
import ReactMarkdown, { type Components } from 'react-markdown';
import type { Processor } from 'unified';
import { highlight } from '../ui/highlight';

const CodeBlockContext = createContext(false);

/** Recognizes complete CSS hex colors, including alpha channels. */
function isHexColor(text: string): boolean {
  return /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(text);
}

/** Highlights tagged fenced code and adds a preview only to complete inline colors. */
const ReplyCode: Components['code'] = ({ children, className }) => {
  const block = useContext(CodeBlockContext);
  const language = className?.match(/(?:^|\s)language-([^\s]+)/)?.[1];
  const color = !block && typeof children === 'string' && isHexColor(children) ? children : null;
  return (
    <code className={block ? 'type-code' : 'type-code bg-panel px-1'}>
      {color && (
        <span
          aria-hidden="true"
          className="mr-1 inline-block size-3 border border-line align-middle"
          style={{ backgroundColor: color }}
        />
      )}
      {block && typeof children === 'string' ? highlight(children, language) : children}
    </code>
  );
};

/** Keeps every markdown heading at the panel's strong body size. */
const ReplyHeading: Components['h1'] = ({ children }) => (
  <p className="type-body-strong text-ink">
    <strong className="type-body-strong">{children}</strong>
  </p>
);

/** Teaches the markdown parser pipe tables and nothing else from GitHub's dialect. */
function remarkTables(this: Processor) {
  // remark-parse declares these keys on unified's `Data`, but it is not a direct dependency here.
  const data = this.data() as ReturnType<Processor['data']> & {
    micromarkExtensions?: ReturnType<typeof gfmTable>[];
    fromMarkdownExtensions?: ReturnType<typeof gfmTableFromMarkdown>[];
  };
  data.micromarkExtensions = [...(data.micromarkExtensions ?? []), gfmTable()];
  data.fromMarkdownExtensions = [...(data.fromMarkdownExtensions ?? []), gfmTableFromMarkdown()];
}

/** Scrolls a wide table inside its own frame so it never widens the conversation. */
const ReplyTable: Components['table'] = ({ children }) => (
  <Group
    aria-label="Reply table"
    tabIndex={0}
    className="min-w-0 max-w-full overflow-x-auto focus-visible:focus-ring-inset"
  >
    <table className="type-body min-w-full border-collapse text-ink [&_tbody_tr:last-child_td]:border-b-0">
      {children}
    </table>
  </Group>
);

/** Keeps the parser's explicit column alignment, which arrives as an inline style. */
const ReplyHeaderCell: Components['th'] = ({ children, style }) => (
  <th
    scope="col"
    className="type-body-strong whitespace-nowrap border-b border-line-strong px-2 first:pl-0 last:pr-0 text-left"
    style={style}
  >
    {children}
  </th>
);

const ReplyCell: Components['td'] = ({ children, style }) => (
  <td
    className="wrap-normal border-b border-line px-2 first:pl-0 last:pr-0 py-1 text-left"
    style={style}
  >
    {children}
  </td>
);

const components: Components = {
  p: ({ children }) => <p className="type-body whitespace-pre-wrap text-ink">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-4">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-4">{children}</ol>,
  li: ({ children }) => <li className="type-body text-ink">{children}</li>,
  strong: ({ children }) => <strong className="type-body-strong">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  code: ReplyCode,
  pre: ({ children }) => (
    <Group
      aria-label="Code block"
      className="min-w-0 max-w-full overflow-x-auto border border-line"
    >
      <pre className="type-code whitespace-pre p-3 text-ink">
        <CodeBlockContext.Provider value={true}>{children}</CodeBlockContext.Provider>
      </pre>
    </Group>
  ),
  h1: ReplyHeading,
  h2: ReplyHeading,
  h3: ReplyHeading,
  h4: ReplyHeading,
  h5: ReplyHeading,
  h6: ReplyHeading,
  blockquote: ({ children }) => (
    <blockquote className="border-l border-line pl-3">{children}</blockquote>
  ),
  a: ({ children, href }) => (
    <a
      className="underline focus-visible:focus-ring"
      href={href || undefined}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  ),
  img: () => null,
  table: ReplyTable,
  th: ReplyHeaderCell,
  td: ReplyCell,
};

/** Shows one reply, preserving unfinished markdown as the parser's safe text. */
export function ReplyText({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div className="flex min-w-0 flex-col gap-2 wrap-anywhere">
      <ReactMarkdown remarkPlugins={[remarkTables]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
