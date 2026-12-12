// The docs in the build: repository docs published as pages, the docs layout, and a docs page naming an unknown section.
// Acceptance tests over the real build in dist/ (`bun run build` runs them after `astro build`); shared readers and probe builds are in build.test-support.ts.

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { DOCS_HOME } from '../../src/config';
import {
  absolute,
  astroBuild,
  DOC_PAGES,
  htmlFiles,
  installBuildWindow,
  page,
  plain,
  publishedSlugs,
  read,
  withSiteCopy,
} from './build.test-support';

installBuildWindow();

/** An element's text with whitespace collapsed and curly quotes made straight, as Markdown writes them. */
const textOf = (element: Element | null) => plain(element?.textContent ?? '');

/** Markdown inline text as a reader sees it: link text without targets, code and emphasis marks dropped. */
const inlineText = (markdown: string) =>
  plain(markdown.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, ''));

/** The lines of `markdown` outside fenced code blocks. */
function outsideFences(markdown: string): string[] {
  let fence: string | undefined;
  return markdown.split('\n').filter((line) => {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence !== undefined) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = undefined;
      return false;
    }
    if (marker) fence = marker;
    return !marker;
  });
}

/**
 * What a Markdown export says, in the terms its HTML page can be checked against:
 * the title and description lines, the first prose paragraph and the h2s, plus any
 * MDX left unrendered (an import or a component line outside code).
 */
function exportShape(markdown: string) {
  const [title = '', , description = '', , ...body] = markdown.split('\n');
  const prose = outsideFences(body.join('\n'));
  const blocks = prose
    .join('\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim());
  const paragraph = blocks.find(
    (block) => block !== '' && !/^(?:#|\||[-*] |\d+\. |>|<)/.test(block),
  );
  return {
    title,
    description,
    firstParagraph: inlineText(paragraph ?? ''),
    h2s: prose.filter((line) => line.startsWith('## ')).map((line) => inlineText(line.slice(3))),
    componentOrImportLines: prose.filter((line) => /^import\s|^\s*<[A-Z]/.test(line)),
  };
}

describe('docs from the repository', () => {
  it('publishes local-mode.md and agents.md, and no contributor doc', () => {
    const docs = htmlFiles('dist').filter(
      (file) => file.startsWith('docs/') && file !== 'docs/index.html',
    );
    expect(docs).toEqual([...DOC_PAGES].sort());
    const everywhere = [
      read('dist', 'sitemap-0.xml'),
      read('dist', 'llms.txt'),
      read('dist', 'llms-full.txt'),
    ].join('\n');
    for (const contributor of ['architecture', 'testing', 'mcp-architecture', 'authoring']) {
      expect(everywhere, contributor).not.toMatch(new RegExp(`/docs/[a-z-]+/${contributor}[/.]`));
    }
    // Each Pagefind fragment is one indexed page: gzip, then a "pagefind_dcd" tag and JSON.
    const indexed = readdirSync('dist/pagefind/fragment')
      .map((file) => gunzipSync(readFileSync(join('dist/pagefind/fragment', file))).toString())
      .map((fragment) => JSON.parse(fragment.slice('pagefind_dcd'.length)).url as string)
      .sort();
    expect(indexed).toEqual(
      [
        ...DOC_PAGES.map((file) => `/${file.replace(/index\.html$/, '')}`),
        ...publishedSlugs().map((slug) => `/blog/${slug}/`),
      ].sort(),
    );
  });

  it('rewrites a link to a published doc to its page, and others to the file on GitHub', () => {
    const agents = page('dist', 'docs/agents/connect-an-agent/index.html');
    const hrefs = [...agents.querySelectorAll('article .docs-prose a[href]')].map((a) =>
      a.getAttribute('href'),
    );
    expect(hrefs).toContain('/docs/local-mode/overview/');
    expect(hrefs).toContain(
      'https://github.com/steamfield/openstudio/blob/main/docs/mcp-architecture.md',
    );
    expect(hrefs).toContain(
      'https://github.com/steamfield/openstudio/blob/main/apps/api/docs/mcp.md',
    );
    expect(hrefs.filter((href) => href?.endsWith('.md') && !href.startsWith('https://'))).toEqual(
      [],
    );
  });

  it('serves every docs page as Markdown that says what its HTML page says, and lists each in llms.txt', () => {
    const llms = read('dist', 'llms.txt');
    const shapes = DOC_PAGES.map((file) => {
      const markdown = `${file.replace(/\/index\.html$/, '')}.md`;
      expect(llms, markdown).toContain(absolute(`/${markdown}`));
      return [markdown, exportShape(read('dist', markdown))];
    });
    expect(shapes).toEqual(
      DOC_PAGES.map((file) => {
        const html = page('dist', file);
        return [
          `${file.replace(/\/index\.html$/, '')}.md`,
          {
            title: `# ${textOf(html.querySelector('h1'))}`,
            description: `> ${textOf(html.querySelector('article header p'))}`,
            firstParagraph: textOf(html.querySelector('article .docs-prose > p')),
            h2s: [...html.querySelectorAll('article .docs-prose h2')].map(textOf),
            componentOrImportLines: [],
          },
        ];
      }),
    );
  });

  it('writes only absolute link targets in the Markdown exports', () => {
    const exports = [
      'llms-full.txt',
      ...readdirSync('dist/docs', { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.md'))
        .map((file) => `docs/${file}`),
    ];
    expect(exports.length).toBe(DOC_PAGES.length + 1);
    const relative = exports.flatMap((file) =>
      // Fenced code is left as written by the export, so a `](` inside a schema isn't a link.
      [
        ...read('dist', file)
          .replace(/^```[^\n]*\n[\s\S]*?^```$/gm, '')
          .matchAll(/\]\(<?([^)\s>]+)|^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?$/gm),
      ]
        .map((match) => match[1] ?? match[2] ?? '')
        .filter((target) => !/^[a-z][a-z0-9+.-]*:/i.test(target))
        .map((target) => `${file}: ${target}`),
    );
    expect(relative).toEqual([]);
  });

  it("nests the current page's headings under its link in the sidebar, and has no right rail", () => {
    const agents = page('dist', 'docs/agents/connect-an-agent/index.html');
    const nav = agents.querySelector('nav[aria-label="Docs"]');
    const current = nav?.querySelector('a[aria-current="page"]');
    expect(current?.getAttribute('href')).toBe('/docs/agents/connect-an-agent/');
    const outline = [...(current?.parentElement?.querySelectorAll('[data-toc] a') ?? [])].map((a) =>
      a.textContent?.trim(),
    );
    const headings = [
      ...agents.querySelectorAll('article .docs-prose h2, article .docs-prose h3'),
    ].map((h) => h.textContent?.trim());
    expect(headings.length).toBeGreaterThan(1);
    expect(outline.slice(0, headings.length)).toEqual(headings);
    expect(nav?.querySelectorAll('[data-toc]')).toHaveLength(1);
    expect(agents.querySelector('nav[aria-label="On this page"]')).toBeNull();
  });
});

describe('docs layout', () => {
  it('opens the docs home on the first walkthrough, then the three areas in order', () => {
    const home = page('dist', 'docs/index.html');
    const headings = [...home.querySelectorAll('main h2')];
    expect(headings.map((h2) => [h2.id, h2.textContent?.trim()])).toEqual([
      ['area-use', 'Use OpenStudio'],
      ['area-run', 'Run OpenStudio'],
      ['area-reference', 'Reference'],
    ]);
    expect(
      [...home.querySelectorAll('nav[aria-label="Documentation areas"] a')].map((a) =>
        a.getAttribute('href'),
      ),
    ).toEqual(['#area-use', '#area-run', '#area-reference']);
    const featured = home.querySelector('#area-use')?.closest('section')?.querySelector('h3 a');
    expect(featured?.getAttribute('href')).toBe(DOCS_HOME);
    expect(home.querySelector('main a.btn-primary')?.getAttribute('href')).toBe(DOCS_HOME);
    expect(home.querySelectorAll('main .btn-primary')).toHaveLength(1);
  });

  it('links every docs page from the docs home', () => {
    const home = page('dist', 'docs/index.html');
    const linked = new Set(
      [...home.querySelectorAll('main a[href]')].map((a) => a.getAttribute('href')),
    );
    const docs = htmlFiles('dist').filter(
      (file) =>
        file.startsWith('docs/') && file.endsWith('/index.html') && file !== 'docs/index.html',
    );
    const missing = docs
      .map((file) => `/${file.replace(/index\.html$/, '')}`)
      .filter((href) => !linked.has(href));
    expect(docs).toHaveLength(DOC_PAGES.length);
    expect(missing).toEqual([]);
  });

  it('keeps the docs home, with its inline chart stills, under 500 KB', () => {
    expect(statSync(join('dist', 'docs/index.html')).size).toBeLessThan(500 * 1024);
  });

  it('lists only sections that have pages in the sidebar and the area switcher', () => {
    const doc = page('dist', 'docs/get-started/what-openstudio-is/index.html');
    const sections = [...doc.querySelectorAll('nav[aria-label="Docs"] > div > p')].map((p) =>
      p.textContent?.trim(),
    );
    expect(sections).toEqual([
      'Get started',
      'Add your data',
      'Make the chart',
      'Style',
      'Share',
      'The assistant',
    ]);
    const switcher = [...doc.querySelectorAll('nav[aria-label="Docs areas"] a')].map((a) =>
      a.textContent?.trim(),
    );
    expect(switcher).toEqual(['Use OpenStudio', 'Run OpenStudio', 'Reference']);
  });

  // That the frontmatter date wins over the commit date is pinned in src/lib/last-updated.test.ts.
  it('shows "Last updated" from the frontmatter date, under the article and outside the search index', () => {
    const doc = page('dist', 'docs/get-started/what-openstudio-is/index.html');
    const line = doc.querySelector('article [data-last-updated]');
    expect(line?.textContent?.trim()).toBe('Last updated 2026-12-06');
    expect(line?.hasAttribute('data-pagefind-ignore')).toBe(true);
  });

  it('shows the last commit date for a page with no frontmatter date, and leaves the line out of a shallow clone', () => {
    const source = 'src/content/docs/chart-types/list.mdx';
    const shallow = spawnSync('git', ['rev-parse', '--is-shallow-repository'], {
      encoding: 'utf8',
    });
    const committed = spawnSync('git', ['log', '-1', '--format=%cs', '--', source], {
      encoding: 'utf8',
    });
    const expected = shallow.stdout.trim() === 'true' ? undefined : committed.stdout.trim();
    const line = page('dist', 'docs/chart-types/list/index.html').querySelector(
      'article [data-last-updated]',
    );
    expect(line?.textContent?.trim()).toBe(expected ? `Last updated ${expected}` : undefined);
  });
});

describe('adding a docs page', () => {
  it('fails the build naming the file when its section is not in docsAreas', () => {
    withSiteCopy((root) => {
      writeFileSync(
        join(root, 'src/content/docs/get-started/probe-page.mdx'),
        '---\ntitle: Probe page\ndescription: A page in a section that does not exist.\nsection: comparison\n---\n\nProbe body.\n',
      );
      const built = astroBuild(root, join(root, 'dist'), {
        OPENSTUDIO_REPO_ROOT: resolve('../..'),
      });
      const output = `${built.stdout}\n${built.stderr}`;
      expect(built.status, output).not.toBe(0);
      expect(output).toContain(
        'src/content/docs/get-started/probe-page.mdx has section "comparison". Use one of: get-started,',
      );
    });
  });
});
