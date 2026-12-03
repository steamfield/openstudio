// @vitest-environment node
/** Repo Markdown rendered through the real processor with the repo plugins. */
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSatteriMarkdownProcessor, satteriHeadingIdsPlugin } from '@astrojs/markdown-satteri';
import { describe, expect, it } from 'vitest';
import { dropTitle, repoLinks } from './repo-markdown';

const pages = new Map([['local-mode.md', 'local-mode/local-mode']]);
const repoDoc = pathToFileURL(resolve('../../docs/agents.md'));
const referenceDoc = pathToFileURL(resolve('../../docs/reference/chart-types.md'));
const siteDoc = pathToFileURL(join(process.cwd(), 'src/content/docs/get-started/notes.md'));

/** The published pages with two files a folder down. */
const splitPages = new Map([
  ['agents.md', 'agents/working-with-agents'],
  ['local-mode.md', 'local-mode/local-mode'],
  ['reference/chart-types.md', 'chart-types/overview'],
  ['reference/operations.md', 'operations/overview'],
]);

const GITHUB = 'https://github.com/steamfield/openstudio/blob/main';

async function render(
  markdown: string,
  fileURL: URL | undefined,
  pageMap: () => ReadonlyMap<string, string> = () => pages,
) {
  const processor = await createSatteriMarkdownProcessor({
    hastPlugins: [satteriHeadingIdsPlugin(), dropTitle(), repoLinks(pageMap)],
  });
  return (await processor.render(markdown, fileURL ? { fileURL } : {})).code;
}

describe('repo Markdown', () => {
  it('drops the h1 and keeps the other headings', async () => {
    const html = await render('# Working with an agent\n\n## Connect\n', repoDoc);
    expect(html).not.toContain('<h1');
    expect(html).toContain('<h2 id="connect">Connect</h2>');
  });

  it('rewrites a relative link to a published page to its site URL, keeping the anchor', async () => {
    const html = await render('[Local mode](./local-mode.md#anchor)\n', repoDoc);
    expect(html).toContain('href="/docs/local-mode/local-mode/#anchor"');
  });

  it('points a link to a file that is not a page, inside or outside docs/, at GitHub', async () => {
    const html = await render(
      '[Internals](mcp-architecture.md) and [Dev loop](../apps/api/docs/mcp.md#dev-loop)\n',
      repoDoc,
    );
    expect(html).toContain(`href="${GITHUB}/docs/mcp-architecture.md"`);
    expect(html).toContain(`href="${GITHUB}/apps/api/docs/mcp.md#dev-loop"`);
  });

  it('leaves absolute, external and same-page links alone', async () => {
    const html = await render('[a](/docs/x/) [b](https://example.com/y.md) [c](#top)\n', repoDoc);
    expect(html).toContain('href="/docs/x/"');
    expect(html).toContain('href="https://example.com/y.md"');
    expect(html).toContain('href="#top"');
  });

  it("turns a link to this site's absolute URL into a root-relative one", async () => {
    const html = await render(
      '[Themes](https://studio.steamfield.io/docs/editor/themes/#presets)\n',
      repoDoc,
    );
    expect(html).toContain('href="/docs/editor/themes/#presets"');
  });

  it("leaves Markdown outside the repository's docs folder untouched", async () => {
    const html = await render('# Notes\n\n[Local mode](./local-mode.md)\n', siteDoc);
    expect(html).toContain('<h1');
    expect(html).toContain('href="./local-mode.md"');
  });

  it('leaves Markdown rendered without a file URL untouched', async () => {
    const html = await render('# Notes\n\n[Local mode](./local-mode.md)\n', undefined);
    expect(html).toContain('<h1');
    expect(html).toContain('href="./local-mode.md"');
  });

  it('asks for the page map only when a repo doc has a relative link to rewrite', async () => {
    let reads = 0;
    const counted = () => {
      reads += 1;
      return pages;
    };
    await render('# Notes\n\n[Local mode](./local-mode.md)\n', siteDoc, counted);
    await render('# Notes\n\n[Top](#top) [Out](https://example.com)\n', repoDoc, counted);
    expect(reads).toBe(0);
    const html = await render('[Local mode](./local-mode.md)\n', repoDoc, counted);
    expect(html).toContain('href="/docs/local-mode/local-mode/"');
    expect(reads).toBe(1);
  });
});

describe('links from a file one folder down', () => {
  const fromReference = (markdown: string) => render(markdown, referenceDoc, () => splitPages);

  it("resolves a sibling link against the file's own folder", async () => {
    const html = await fromReference('[Highlight](./operations.md#highlight)\n');
    expect(html).toContain('href="/docs/operations/overview/#highlight"');
  });

  it('resolves a link that climbs to docs/ to the page there, keeping the anchor', async () => {
    const html = await fromReference('[MCP](../agents.md#mcp)\n');
    expect(html).toContain('href="/docs/agents/working-with-agents/#mcp"');
  });

  it('points a link to an unpublished docs file at GitHub', async () => {
    const html = await fromReference('[Architecture](../architecture.md)\n');
    expect(html).toContain(`href="${GITHUB}/docs/architecture.md"`);
  });
});
