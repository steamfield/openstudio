/** MDX bodies as Markdown: the import block goes, known components render from their props, the rest is kept as written. */
import { describe, expect, it } from 'vitest';
import type { DemoMeta } from '../demo/registry';
import { type ComponentProps, MdxComponentError, mdxToMarkdown } from './mdx-markdown';
import { UnknownDemoError, walkthroughRenderer } from './walkthrough-markdown';

const PAGE = 'get-started/sample';

/** Renders a component as its props, so a test sees exactly what the renderer was given. */
const echo = (props: ComponentProps) => `PROPS ${JSON.stringify(props)}`;

/** A three-chapter walkthrough's metadata, as a docs demo's module exports it. */
const fixtureMeta: DemoMeta = {
  title: 'Sample walkthrough',
  chapters: [
    { caption: 'Paste your data.', checkpoint: { calls: [] } },
    { caption: 'Pick "Bar".', checkpoint: { calls: [] } },
    { caption: 'Write a title.', checkpoint: { calls: [] } },
  ],
};

const walkthroughs = new Map([['docs/sample', fixtureMeta]]);

describe('mdxToMarkdown', () => {
  it('drops the leading import block and keeps later lines that start with import', () => {
    const body = 'import Callout from "../Callout.astro";\n\nText.\n\nimport is a keyword.';
    expect(mdxToMarkdown(body, { page: PAGE })).toBe('Text.\n\nimport is a keyword.');
  });

  it('drops an import between paragraphs, in any form, and keeps import inside fenced code', () => {
    const body = [
      'One.',
      '',
      'import FirstChart from "../../docs-demos/get-started/FirstChart";',
      "import 'side-effect.css'",
      'import Def, { A } from "x"',
      '',
      'Two.',
      '',
      '```js',
      'import kept from "kept";',
      '```',
    ].join('\n');
    expect(mdxToMarkdown(body, { page: PAGE })).toBe(
      'One.\n\n\nTwo.\n\n```js\nimport kept from "kept";\n```',
    );
  });

  it('drops a multi-line import through its closing line', () => {
    const body =
      'import {\n  FirstChart,\n  Other,\n} from "x";\n\nText.\n\nimport {\n  A,\n} from \'y\'\nEnd.';
    expect(mdxToMarkdown(body, { page: PAGE })).toBe('Text.\n\nEnd.');
  });

  it('keeps a component in a list item indented, on every rendered line', () => {
    const multi = () => 'First line.\n\nSecond line.';
    const body = '- Step one\n\n  <Echo />\n\n- Step two';
    expect(mdxToMarkdown(body, { page: PAGE, components: { Echo: multi } })).toBe(
      '- Step one\n\n  First line.\n\n  Second line.\n\n- Step two',
    );
  });

  it('passes string props, single-quoted props and bare attributes to the renderer', () => {
    const body = `Intro.\n\n<Echo demo="docs/a b" title='Say "hi"' client:visible />\n\nOutro.`;
    expect(mdxToMarkdown(body, { page: PAGE, components: { Echo: echo } })).toBe(
      `Intro.\n\nPROPS {"demo":"docs/a b","title":"Say \\"hi\\"","client:visible":true}\n\nOutro.`,
    );
  });

  it('renders a tag spread over several lines, and the wrapping form, children and all, as one block', () => {
    const body = [
      'Intro.',
      '',
      '<Echo',
      '  demo="docs/one"',
      '  title="One"',
      '/>',
      '',
      '<Echo demo="docs/two">',
      '  <FirstChart client:visible />',
      '  <Echo demo="nested" />',
      '</Echo>',
      '',
      'Outro.',
    ].join('\n');
    expect(mdxToMarkdown(body, { page: PAGE, components: { Echo: echo } })).toBe(
      [
        'Intro.',
        '',
        'PROPS {"demo":"docs/one","title":"One"}',
        '',
        'PROPS {"demo":"docs/two"}',
        '',
        'Outro.',
      ].join('\n'),
    );
  });

  it('keeps an unknown component as written, every line of it, so the leftover-JSX check fails the build', () => {
    const body = 'Intro.\n\n<Callout\n  kind="note">\nNote.\n</Callout>\n\n<Echo />';
    expect(mdxToMarkdown(body, { page: PAGE, components: { Echo: () => 'ECHO' } })).toBe(
      'Intro.\n\n<Callout\n  kind="note">\nNote.\n</Callout>\n\nECHO',
    );
  });

  it('keeps a component inside fenced code as written, and renders one after the fence closes', () => {
    const body = 'Embed it like this:\n\n````mdx\n<Echo />\n```\n<Echo />\n````\n\n<Echo />';
    expect(mdxToMarkdown(body, { page: PAGE, components: { Echo: () => 'LIST' } })).toBe(
      'Embed it like this:\n\n````mdx\n<Echo />\n```\n<Echo />\n````\n\nLIST',
    );
  });

  it.each([
    ['an expression prop', '<Echo demo={id} />', 'sets demo to an expression'],
    ['a tag that never ends', '<Echo demo="x"', 'never closes its tag'],
    ['a wrapper that is never closed', '<Echo demo="x">\nText.', 'is never closed. Add </Echo>'],
    ['text after the tag', '<Echo /> and more', 'is followed by "and more"'],
  ])('refuses %s, naming the page', (_case, body, problem) => {
    const run = () => mdxToMarkdown(body, { page: PAGE, components: { Echo: echo } });
    expect(run).toThrow(MdxComponentError);
    expect(run).toThrow(`Docs page "${PAGE}": <Echo> ${problem}`);
  });
});

describe('the Walkthrough renderer', () => {
  const components = { Walkthrough: walkthroughRenderer(walkthroughs) };

  it("writes the walkthrough's title and its captions as numbered steps, in the wrapping form too", () => {
    const body = [
      'Try it:',
      '',
      '<Walkthrough',
      '  demo="docs/sample"',
      '>',
      '  <SampleIsland client:visible />',
      '</Walkthrough>',
      '',
      'Next.',
    ].join('\n');
    expect(mdxToMarkdown(body, { page: PAGE, components })).toBe(
      [
        'Try it:',
        '',
        '**Walkthrough: Sample walkthrough**',
        '',
        '1. Paste your data.',
        '2. Pick "Bar".',
        '3. Write a title.',
        '',
        'Next.',
      ].join('\n'),
    );
  });

  it.each([
    ['a demo with no metadata', '<Walkthrough demo="docs/missing" />', 'names demo "docs/missing"'],
    ['no demo prop', '<Walkthrough />', 'has a <Walkthrough> with no demo="..." prop'],
  ])('fails on %s with UnknownDemoError naming the page', (_case, body, problem) => {
    const run = () => mdxToMarkdown(body, { page: PAGE, components });
    expect(run).toThrow(UnknownDemoError);
    expect(run).toThrow(`Docs page "${PAGE}" ${problem}`);
  });
});
