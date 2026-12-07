/** The docs model: areas, navigation, the pager, the outline and the exports. */
import { describe, expect, it } from 'vitest';
import { docsAreas } from '../config';
import {
  AREA_AUDIENCE,
  areaOf,
  assertSection,
  assertUniqueIds,
  DuplicatePageError,
  docsAreasNav,
  docsHome,
  docsNav,
  llmsFull,
  llmsIndex,
  outline,
  pageLinks,
  toMarkdownExport,
  UnknownSectionError,
  UnknownStartPageError,
} from './docs';
import type { DocPage } from './docs-types';

function page(id: string, fields: Partial<DocPage> = {}): DocPage {
  const section = id.split('/')[0] ?? '';
  return {
    id,
    area: areaOf(section),
    section,
    title: id,
    description: `About ${id}`,
    order: 100,
    source: 'site-mdx',
    ...fields,
  };
}

const pages = [
  page('operations/highlight', { title: 'Highlight' }),
  page('chart-types/column', { title: 'Column', order: 2 }),
  page('chart-types/bar', { title: 'Bar', order: 1, sidebarLabel: 'Bars' }),
  page('get-started/introduction', { title: 'Introduction', source: 'repo-md' }),
  page('chart-types/lollipop', { title: 'Lollipop', order: 2 }),
];

describe('areaOf', () => {
  it("derives a page's area from its section", () => {
    expect(areaOf('chart-types')).toBe('reference');
    expect(areaOf('local-mode')).toBe('run');
    expect(areaOf('agents')).toBe('run');
    expect(areaOf('get-started')).toBe('use');
    expect(areaOf('assistant')).toBe('use');
  });

  it('rejects a section no area declares', () => {
    expect(() => areaOf('tables')).toThrow(UnknownSectionError);
  });

  it("checks a file's section, naming the file and the valid sections", () => {
    expect(() => assertSection('local-mode', 'docs/local-mode.md')).not.toThrow();
    expect(() => assertSection('comparison', 'src/content/docs/editor/bars.mdx')).toThrow(
      new UnknownSectionError(
        'src/content/docs/editor/bars.mdx has section "comparison". Use one of: get-started, add-data, make-the-chart, style, share, assistant, choose-how-to-run, self-hosting, local-mode, agents, configuration, chart-types, operations, project-format.',
      ),
    );
  });

  it('finds every section id in exactly one area', () => {
    const ids = docsAreas.flatMap((area) => area.sections.map((section) => section.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('docsNav', () => {
  it('returns only sections with pages, in docsAreas order, pages by order then title', () => {
    expect(docsNav(pages, 'reference')).toEqual([
      {
        id: 'chart-types',
        label: 'Chart types',
        items: [
          { id: 'chart-types/bar', label: 'Bars', href: '/docs/chart-types/bar/' },
          { id: 'chart-types/column', label: 'Column', href: '/docs/chart-types/column/' },
          { id: 'chart-types/lollipop', label: 'Lollipop', href: '/docs/chart-types/lollipop/' },
        ],
      },
      {
        id: 'operations',
        label: 'Operations',
        items: [
          { id: 'operations/highlight', label: 'Highlight', href: '/docs/operations/highlight/' },
        ],
      },
    ]);
  });

  it('lists every area with pages in the switcher, linking to its first page', () => {
    expect(docsAreasNav(pages).map(({ id, href }) => ({ id, href }))).toEqual([
      { id: 'use', href: '/docs/get-started/introduction/' },
      { id: 'reference', href: '/docs/chart-types/bar/' },
    ]);
  });

  it('leaves out an area, and the empty sections of one, that has no pages yet', () => {
    const onlyUse = [page('get-started/introduction'), page('assistant/ask-the-assistant')];
    expect(docsAreasNav(onlyUse).map(({ id }) => id)).toEqual(['use']);
    expect(docsNav(onlyUse, 'use').map(({ id }) => id)).toEqual(['get-started', 'assistant']);
    expect(docsNav(onlyUse, 'run')).toEqual([]);
  });
});

describe('docsHome', () => {
  const sitePages = [
    page('get-started/make-your-first-chart', { order: 2 }),
    page('get-started/introduction', { order: 1 }),
    page('get-started/where-your-charts-are-saved', { order: 3 }),
    page('make-the-chart/choose-a-type'),
    page('self-hosting/docker'),
    page('local-mode/overview'),
    page('agents/connect-an-agent'),
    page('configuration/environment'),
    page('operations/highlight'),
    page('chart-types/bar'),
  ];

  it('gives each track its first three pages in sidebar order, then every Reference page', () => {
    const home = docsHome(sitePages);
    expect(
      home.tracks.map(({ id, label, first }) => ({ id, label, first: first.map((i) => i.id) })),
    ).toEqual([
      {
        id: 'use',
        label: 'Use OpenStudio',
        first: [
          'get-started/introduction',
          'get-started/make-your-first-chart',
          'get-started/where-your-charts-are-saved',
        ],
      },
      {
        id: 'run',
        label: 'Run OpenStudio',
        first: ['self-hosting/docker', 'local-mode/overview', 'agents/connect-an-agent'],
      },
    ]);
    expect(home.tracks.every((track) => track.audience.length > 0)).toBe(true);
    expect(home.reference.map((item) => item.id)).toEqual([
      'chart-types/bar',
      'operations/highlight',
    ]);
  });

  it('leaves out a track with no pages', () => {
    expect(docsHome([page('chart-types/bar')]).tracks).toEqual([]);
  });
});

describe('pageLinks', () => {
  it('gives the previous and next page within the area', () => {
    const links = pageLinks(pages, 'chart-types/lollipop');
    expect(links.prev?.id).toBe('chart-types/column');
    expect(links.next?.id).toBe('operations/highlight');
  });

  it('is undefined at the ends of an area, never crossing into another', () => {
    expect(pageLinks(pages, 'chart-types/bar').prev).toBeUndefined();
    expect(pageLinks(pages, 'operations/highlight').next).toBeUndefined();
    expect(pageLinks(pages, 'get-started/introduction')).toEqual({
      prev: undefined,
      next: undefined,
    });
  });
});

describe('outline', () => {
  it('returns h2 and h3 headings with their slugs, skipping h1 and deeper levels', () => {
    const headings = [
      { depth: 1, slug: 'bar', text: 'Bar' },
      { depth: 2, slug: 'sorted', text: 'Sorted' },
      { depth: 3, slug: 'by-value', text: 'By value' },
      { depth: 4, slug: 'detail', text: 'Detail' },
    ];
    expect(outline(headings)).toEqual([
      { depth: 2, slug: 'sorted', text: 'Sorted' },
      { depth: 3, slug: 'by-value', text: 'By value' },
    ]);
  });
});

describe('assertUniqueIds', () => {
  it('throws for two pages with the same id, naming both sources', () => {
    const sources = [
      { id: 'local-mode/setup', file: 'src/content/docs/local-mode/setup.mdx' },
      { id: 'local-mode/setup', file: '../docs/setup.md' },
    ];
    expect(() => assertUniqueIds(sources)).toThrow(DuplicatePageError);
    expect(() => assertUniqueIds(sources)).toThrow(
      /local-mode\/setup.*src\/content\/docs\/local-mode\/setup\.mdx.*\.\.\/docs\/setup\.md/,
    );
  });

  it('accepts distinct ids', () => {
    expect(() =>
      assertUniqueIds([
        { id: 'a/b', file: 'x' },
        { id: 'a/c', file: 'y' },
      ]),
    ).not.toThrow();
  });
});

describe('Markdown exports', () => {
  it('drops the import block of an MDX page and keeps its other lines as written', () => {
    const body = 'import Callout from "../Callout.astro";\n\nIntro.\n\n<Callout>Note.</Callout>\n';
    expect(toMarkdownExport(page('chart-types/bar', { title: 'Bar' }), body, new Map())).toBe(
      '# Bar\n\n> About chart-types/bar\n\nIntro.\n\n<Callout>Note.</Callout>\n',
    );
  });

  it('keeps import lines inside fenced code and later prose', () => {
    const fenced = [
      '```astro',
      'import Callout from "../components/Callout.astro";',
      '<Callout />',
      '```',
    ].join('\n');
    const body = `import Callout from "../Callout.astro";\n\nUse it like this:\n\n${fenced}\n\nimport is a keyword.\n`;
    expect(toMarkdownExport(page('chart-types/bar', { title: 'Bar' }), body, new Map())).toBe(
      `# Bar\n\n> About chart-types/bar\n\nUse it like this:\n\n${fenced}\n\nimport is a keyword.\n`,
    );
  });

  it("drops a repo doc's own h1 so the title appears once", () => {
    const repoPage = pages[3] as DocPage;
    expect(toMarkdownExport(repoPage, '# Introduction\n\nFirst steps.\n', new Map())).toBe(
      '# Introduction\n\n> About get-started/introduction\n\nFirst steps.\n',
    );
  });

  it('makes every link absolute: repo links as the HTML page has them, site paths and anchors on the site', () => {
    const repoPage = page('agents/connect-an-agent', {
      title: 'Working with an agent',
      source: 'repo-md',
      repoFile: 'agents.md',
    });
    const body = [
      '# Working with an agent',
      '',
      'See [Local mode](local-mode.md#docker), [MCP](mcp-architecture.md) and [dev](../apps/api/docs/mcp.md).',
      'The [intro](/docs/get-started/introduction/), [below](#tools) and [site](https://example.com/x).',
      '',
      '[ref]: <local-mode.md>',
      '',
      '```md',
      '[kept](local-mode.md)',
      '```',
      '',
      'Inline `[kept](testing.md)` too.',
    ].join('\n');
    expect(
      toMarkdownExport(repoPage, body, new Map([['local-mode.md', 'local-mode/overview']])),
    ).toBe(
      [
        '# Working with an agent',
        '',
        '> About agents/connect-an-agent',
        '',
        'See [Local mode](https://studio.steamfield.io/docs/local-mode/overview/#docker), [MCP](https://github.com/steamfield/openstudio/blob/main/docs/mcp-architecture.md) and [dev](https://github.com/steamfield/openstudio/blob/main/apps/api/docs/mcp.md).',
        'The [intro](https://studio.steamfield.io/docs/get-started/introduction/), [below](https://studio.steamfield.io/docs/agents/connect-an-agent/#tools) and [site](https://example.com/x).',
        '',
        '[ref]: <https://studio.steamfield.io/docs/local-mode/overview/>',
        '',
        '```md',
        '[kept](local-mode.md)',
        '```',
        '',
        'Inline `[kept](testing.md)` too.',
        '',
      ].join('\n'),
    );
  });

  it('fails naming the id when a start page has no page', () => {
    expect(() => llmsIndex(pages, { use: ['get-started/missing'] })).toThrow(
      new UnknownStartPageError(
        'llms.txt starts use with "get-started/missing", but no docs page has that id. Fix START_PAGES in docs.ts.',
      ),
    );
  });

  it('lists every page in llms.txt under its area and section with an absolute URL', () => {
    const text = llmsIndex(pages, {
      use: ['get-started/introduction'],
      reference: ['operations/highlight', 'chart-types/bar'],
    });
    expect(text.startsWith('# OpenStudio\n\n> ')).toBe(true);
    expect(text).toContain(
      [
        '## Reference',
        '',
        AREA_AUDIENCE.reference,
        '',
        'Start with: [Highlight](https://studio.steamfield.io/docs/operations/highlight.md), [Bar](https://studio.steamfield.io/docs/chart-types/bar.md).',
        '',
        '### Chart types',
        '',
        '- [Bar](https://studio.steamfield.io/docs/chart-types/bar.md): About chart-types/bar',
      ].join('\n'),
    );
    for (const { id } of pages) expect(text).toContain(`/docs/${id}.md)`);
  });

  it("concatenates every page's export in sidebar order in llms-full.txt", () => {
    const entries = pages.map((entry) => ({ page: entry, body: `Body of ${entry.id}.` }));
    const text = llmsFull(entries, new Map());
    const order = ['# Introduction', '# Bar', '# Column', '# Lollipop', '# Highlight'];
    const positions = order.map((title) => text.indexOf(`${title}\n`));
    expect(positions.every((position) => position > 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });
});
