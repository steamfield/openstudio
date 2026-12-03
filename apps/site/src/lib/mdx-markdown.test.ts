/** MDX bodies as Markdown: the leading import block goes and everything else is kept as written. */
import { describe, expect, it } from 'vitest';
import { mdxToMarkdown } from './mdx-markdown';

describe('mdxToMarkdown', () => {
  it('drops the leading import block and keeps later lines that start with import', () => {
    const body = 'import Callout from "../Callout.astro";\n\nText.\n\nimport is a keyword.';
    expect(mdxToMarkdown(body)).toBe('Text.\n\nimport is a keyword.');
  });

  it('keeps a Demo-looking line as written, since nothing inlines demos', () => {
    const body = 'Intro.\n\n<Demo id="tables/basic" />\n\nOutro.';
    expect(mdxToMarkdown(body)).toBe(body);
  });

  it('renders a self-closing component named in components as its Markdown, and keeps the rest', () => {
    const body = 'Intro.\n\n<OperationList />\n\n<Other />\n\nOutro.';
    expect(mdxToMarkdown(body, { OperationList: () => '### `text.set`' })).toBe(
      'Intro.\n\n### `text.set`\n\n<Other />\n\nOutro.',
    );
  });

  it('keeps a component line inside fenced code as written, and renders one after the fence closes', () => {
    const body =
      'Embed it like this:\n\n````mdx\n<OperationList />\n```\n<OperationList />\n````\n\n<OperationList />';
    expect(mdxToMarkdown(body, { OperationList: () => 'LIST' })).toBe(
      'Embed it like this:\n\n````mdx\n<OperationList />\n```\n<OperationList />\n````\n\nLIST',
    );
  });
});
