/**
 * CodeBlock: code in `type-code` inside a `line` frame, with a `panel` title bar
 * holding the title and a text "Copy" button. Copy writes the exact code,
 * line breaks included, to the clipboard and the button reads "Copied" for a
 * moment.
 */

/** Props for {@link CodeBlock}. */
export interface CodeBlockProps {
  /** The title bar's text and the code region's accessible name, such as "Embed code". */
  title: string;
  /** The code, shown as is and wrapped at the frame's edge. */
  code: string;
}

/** A titled, copyable code block. */
export function CodeBlock(_props: CodeBlockProps) {
  return <span data-stub="CodeBlock" />;
}
