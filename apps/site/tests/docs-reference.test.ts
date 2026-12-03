// Acceptance tests over dist/ for the Running OpenStudio and Reference pages written
// for the site: each page builds with its title, exports to Markdown, is searchable and
// links only to pages that exist, and the two lists generated from or checked against
// core (operations, chart types) match core exactly.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { CHART_TYPE_METADATA, GALLERY_GROUPS } from '@openstudio/core/chart-types/metadata';
import { operations } from '@openstudio/core/operations/registry';
import { Window } from 'happy-dom';
import { afterAll, describe, expect, it } from 'vitest';
import { site } from '../src/config';

const read = (path: string) => readFileSync(join('dist', path), 'utf8');
const window = new Window();
afterAll(() => window.happyDOM.close());

function page(path: string): Document {
  return new window.DOMParser().parseFromString(read(path), 'text/html') as unknown as Document;
}

/** The pages this lane owns, by page id, with the h1 each must carry. */
const PAGES = [
  { id: 'self-hosting/static-build', title: 'Hosting the static build' },
  { id: 'self-hosting/docker', title: 'Docker' },
  { id: 'chart-types/list', title: 'Chart types' },
  { id: 'operations/list', title: 'Operations' },
  { id: 'project-format/studio-json', title: 'Project format' },
];

const htmlOf = (id: string) => `docs/${id}/index.html`;
const text = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
const prose = (id: string) => page(htmlOf(id)).querySelector('article .docs-prose');

/** The URL of every page in the Pagefind index: each fragment is gzip, a "pagefind_dcd" tag, then JSON. */
function indexedUrls(): string[] {
  return readdirSync('dist/pagefind/fragment').map(
    (file) =>
      JSON.parse(
        gunzipSync(readFileSync(join('dist/pagefind/fragment', file)))
          .toString()
          .slice('pagefind_dcd'.length),
      ).url as string,
  );
}

describe('Running and Reference pages', () => {
  it('builds each page with its title as the h1', () => {
    expect(
      PAGES.map(
        ({ id }) =>
          existsSync(join('dist', htmlOf(id))) && text(page(htmlOf(id)).querySelector('h1')),
      ),
    ).toEqual(PAGES.map(({ title }) => title));
  });

  it('exports each page to Markdown, lists it in llms.txt and indexes it for search', () => {
    const llms = read('llms.txt');
    const indexed = indexedUrls();
    for (const { id, title } of PAGES) {
      expect(read(`docs/${id}.md`).startsWith(`# ${title}\n`), id).toBe(true);
      expect(llms, id).toContain(new URL(`/docs/${id}.md`, site.url).href);
      expect(indexed, id).toContain(`/docs/${id}/`);
    }
  });

  it('links only to pages and anchors that exist', () => {
    const broken = PAGES.flatMap(({ id }) =>
      [...(prose(id)?.querySelectorAll('a[href]') ?? [])].flatMap((link) => {
        const href = link.getAttribute('href') ?? '';
        if (!href.startsWith('/') && !href.startsWith('#')) return [];
        const [path = '', hash] = (href.startsWith('#') ? `/docs/${id}/${href}` : href).split('#');
        const target = path.endsWith('/') ? `${path}index.html` : path;
        if (!existsSync(join('dist', target))) return [`${id}: ${href}`];
        if (
          hash &&
          target.endsWith('.html') &&
          !page(target).getElementById(decodeURIComponent(hash))
        )
          return [`${id}: ${href} (no #${hash})`];
        return [];
      }),
    );
    expect(broken).toEqual([]);
  });
});

describe('the operations page', () => {
  it('lists every registered operation in registry order, with what list_operations tells a model', () => {
    const tools = new Map(assistantTools().map((tool) => [tool.operation as string, tool]));
    const headings = [...(prose('operations/list')?.querySelectorAll('h3[id^="op-"]') ?? [])];
    const listed = headings.map((heading) => [text(heading), text(heading.nextElementSibling)]);
    expect(listed).toEqual(
      Object.keys(operations).map((name) => [
        name,
        tools.get(name)?.description ??
          "Not open to agents: list_operations doesn't list it, and change_chart refuses it.",
      ]),
    );
  });

  it('shows each agent operation its input schema exactly as list_operations sends it', () => {
    const schemas = [...(prose('operations/list')?.querySelectorAll('details pre') ?? [])].map(
      (pre) => JSON.parse(pre.textContent ?? ''),
    );
    expect(schemas).toEqual(assistantTools().map((tool) => tool.input));
  });

  it('exports the generated list to Markdown in place of the component, with every schema', () => {
    const markdown = read('docs/operations/list.md');
    expect(markdown).not.toContain('<OperationList');
    expect([...markdown.matchAll(/^### `([^`]+)`$/gm)].map((match) => match[1])).toEqual(
      Object.keys(operations),
    );
    const schemas = [...markdown.matchAll(/^Input schema:\n\n```json\n([\s\S]*?)\n```$/gm)].map(
      (match) => JSON.parse(match[1] ?? ''),
    );
    expect(schemas).toEqual(assistantTools().map((tool) => tool.input));
    expect(read('llms-full.txt')).not.toContain('<OperationList');
  });
});

describe('the chart types page', () => {
  it("lists core's gallery types in gallery order, by name and id", () => {
    const rows = [...(prose('chart-types/list')?.querySelectorAll('tbody tr') ?? [])].map((row) =>
      [...row.querySelectorAll('td')].slice(0, 2).map(text),
    );
    expect(rows).toEqual(
      GALLERY_GROUPS.flatMap(({ types }) => types).map((id) => [
        CHART_TYPE_METADATA.find((meta) => meta.id === id)?.name,
        id,
      ]),
    );
  });

  // The page's Markdown links can't read config.ts, so this pins them to site.openchartUrl.
  it("links out only to the engine's site at the configured address", () => {
    const external = [...(prose('chart-types/list')?.querySelectorAll('a[href]') ?? [])]
      .map((link) => link.getAttribute('href') ?? '')
      .filter((href) => !href.startsWith('/') && !href.startsWith('#'));
    expect(external).toEqual([site.openchartUrl, `${site.openchartUrl}/docs/`]);
  });
});
