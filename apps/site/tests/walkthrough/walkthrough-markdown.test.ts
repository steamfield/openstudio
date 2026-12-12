// Acceptance tests over the Markdown exports in dist/ (each docs page's .md, llms.txt and
// llms-full.txt), the entry point for agents. `bun run build` runs them after `astro build`.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterAll, describe, expect, it } from 'vitest';
import { site } from '../../src/config';
import { demoEntry } from '../../src/demo/registry';
import { AREA_AUDIENCE } from '../../src/lib/docs';

const read = (path: string) => readFileSync(join('dist', path), 'utf8');

const window = new Window();
afterAll(() => window.happyDOM.close());

/** Every built docs page id ("<section>/<slug>"), from dist/docs/<id>/index.html. */
const pageIds = readdirSync('dist/docs', { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('/index.html'))
  .map((file) => file.slice(0, -'/index.html'.length))
  .sort();

/** Every Markdown export an agent can read: each page's .md, then the two llms files. */
const exportFiles = [...pageIds.map((id) => `docs/${id}.md`), 'llms.txt', 'llms-full.txt'];

/** The lines of `markdown` outside fenced code blocks, which the export keeps as written. */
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

/** The demo ids a docs page's MDX source names in `<Walkthrough demo="...">`, outside code. */
function walkthroughDemos(id: string): string[] {
  const mdx = join('src/content/docs', `${id}.mdx`);
  const source = statSync(mdx, { throwIfNoEntry: false }) ? readFileSync(mdx, 'utf8') : '';
  return [
    ...outsideFences(source)
      .join('\n')
      .matchAll(/<Walkthrough\b[^>]*?\bdemo=(?:"([^"]+)"|'([^']+)')/g),
  ].map((match) => match[1] ?? match[2] ?? '');
}

/** The "Last updated" line a built docs page shows, or undefined when it shows none. */
function htmlLastUpdated(id: string): string | undefined {
  const document = new window.DOMParser().parseFromString(
    read(`docs/${id}/index.html`),
    'text/html',
  );
  const text = document.querySelector('[data-last-updated]')?.textContent;
  return text === undefined ? undefined : text.replace(/\s+/g, ' ').trim();
}

describe('the Markdown exports', () => {
  it('list each walkthrough a page names as its title and numbered captions, in its .md and in llms-full.txt', async () => {
    const llmsFull = read('llms-full.txt');
    const pages = pageIds.flatMap((id) => walkthroughDemos(id).map((demo) => ({ id, demo })));
    expect(pages).toContainEqual({
      id: 'get-started/make-your-first-chart',
      demo: 'docs/get-started/make-your-first-chart',
    });
    expect(
      (await demoEntry('docs/get-started/make-your-first-chart').meta()).chapters,
    ).toHaveLength(7);
    for (const { id, demo } of pages) {
      const meta = await demoEntry(demo).meta();
      const steps = meta.chapters.map((chapter, index) => `${index + 1}. ${chapter.caption}`);
      const block = `**Walkthrough: ${meta.title}**\n\n${steps.join('\n')}\n`;
      expect(read(`docs/${id}.md`), `${id}.md, ${demo}`).toContain(block);
      expect(llmsFull, `llms-full.txt, ${id}, ${demo}`).toContain(block);
    }
  });

  it('end each .md with the "Last updated" line its HTML page shows, and only when it shows one', () => {
    const lastLine = (id: string) => {
      const line = read(`docs/${id}.md`).trimEnd().split('\n').at(-1) ?? '';
      return line.startsWith('Last updated') ? line : undefined;
    };
    expect(pageIds.map((id) => [id, lastLine(id)])).toEqual(
      pageIds.map((id) => [id, htmlLastUpdated(id)]),
    );
    expect(pageIds.filter((id) => htmlLastUpdated(id) !== undefined)).not.toEqual([]);
  });

  it("carry every page's whole .md, as served, inside llms-full.txt", () => {
    const llmsFull = read('llms-full.txt');
    // Each export sits whole between the next page's title and the end of the file.
    const whole = (markdown: string) =>
      llmsFull.includes(`${markdown}\n# `) || llmsFull.endsWith(markdown);
    expect(pageIds.filter((id) => !whole(read(`docs/${id}.md`)))).toEqual([]);
  });

  it('leave no JSX, MDX import or relative link outside fenced code in any export', () => {
    const leftovers = exportFiles.flatMap((file) => {
      const lines = outsideFences(read(file));
      const targets = [
        ...lines.join('\n').matchAll(/\]\(<?([^)\s>]+)|^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?$/gm),
      ].map((match) => match[1] ?? match[2] ?? '');
      return [
        ...lines.filter((line) => /<[A-Z]/.test(line)).map((line) => `${file}: JSX ${line}`),
        ...lines.filter((line) => /^\s*import\s/.test(line)).map((line) => `${file}: ${line}`),
        ...targets
          .filter((target) => !/^[a-z][a-z0-9+.-]*:/i.test(target))
          .map((target) => `${file}: relative link ${target}`),
      ];
    });
    expect(leftovers).toEqual([]);
  });
});

describe('llms.txt', () => {
  const llms = read('llms.txt');

  it('groups pages under Use, Run and Reference in that order, each opening with who it is for', () => {
    const areas = [...llms.matchAll(/^## (.+)\n\n(.+)\n/gm)].map(([, label, sentence]) => [
      label,
      sentence,
    ]);
    expect(areas).toEqual([
      ['Use OpenStudio', AREA_AUDIENCE.use],
      ['Run OpenStudio', AREA_AUDIENCE.run],
      ['Reference', AREA_AUDIENCE.reference],
    ]);
  });

  it('tells each area what to start with, by an explicit list', () => {
    const link = (title: string, id: string) =>
      `[${title}](${new URL(`/docs/${id}.md`, site.url).href})`;
    const startLines = [...llms.matchAll(/^Start with: .+$/gm)].map(([line]) => line);
    expect(startLines).toEqual([
      `Start with: ${link('Make your first chart', 'get-started/make-your-first-chart')}, ${link('Where your charts are saved', 'get-started/where-your-charts-are-saved')}.`,
      `Start with: ${link('Working with an agent', 'agents/connect-an-agent')}, ${link('Run it with Docker', 'self-hosting/docker')}, ${link('Local mode', 'local-mode/overview')}.`,
      `Start with: ${link('Chart types', 'chart-types/list')}, ${link('Operations', 'operations/list')}, ${link('Project format', 'project-format/studio-json')}.`,
    ]);
  });

  it('links only to Markdown exports on the site that exist in dist/', () => {
    const links = [...llms.matchAll(/\]\(([^)]+)\)/g)].map(([, href = '']) => href);
    expect(links.length).toBeGreaterThan(pageIds.length);
    const broken = links.filter((href) => {
      const url = new URL(href);
      const file = join('dist', decodeURIComponent(url.pathname));
      return (
        url.origin !== new URL(site.url).origin ||
        !url.pathname.endsWith('.md') ||
        !statSync(file, { throwIfNoEntry: false })?.isFile()
      );
    });
    expect(broken).toEqual([]);
  });
});
