// Acceptance tests over dist/ for the Guides pages written for the site
// (plans/deliver-landing-site.md, Docs table): each page builds with its title as
// its heading under its section, and is searchable under Guides. The Markdown
// exports and links of every docs page are checked in build.test.ts over DOC_PAGES.
// `bun run build` runs them after `astro build`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Window } from 'happy-dom';
import { afterAll, describe, expect, it } from 'vitest';
import { docsAreas } from '../src/config';

/** The Guides pages the site writes itself, by page id, with the title each must show. */
const GUIDE_PAGES: Record<string, string> = {
  'get-started/introduction': 'Introduction',
  'get-started/your-first-chart': 'Your first chart',
  'get-started/where-your-charts-are-saved': 'Where your charts are saved',
  'editor/data': 'Data',
  'editor/public-data': 'Public data',
  'editor/visualize': 'Visualize',
  'editor/annotate': 'Annotate',
  'editor/tables': 'Tables',
  'editor/publish-and-embed': 'Publish and embed',
  'editor/themes': 'Themes',
  'editor/assistant': 'The assistant',
};

const guides = docsAreas.find((area) => area.id === 'guides');
const window = new Window();
afterAll(() => window.happyDOM.close());

const read = (path: string) => readFileSync(join('dist', path), 'utf8');

function page(id: string): Document {
  return new window.DOMParser().parseFromString(
    read(`docs/${id}/index.html`),
    'text/html',
  ) as unknown as Document;
}

/** Every indexed page's URL with its area and title, from Pagefind's gzipped fragments. */
function searchIndex(): Map<string, { area: string[]; title: string }> {
  const dir = 'dist/pagefind/fragment';
  return new Map(
    readdirSync(dir).map((file) => {
      const fragment = gunzipSync(readFileSync(join(dir, file))).toString();
      const { url, meta, filters } = JSON.parse(fragment.slice('pagefind_dcd'.length));
      return [url as string, { area: filters.area as string[], title: meta.title as string }];
    }),
  );
}

describe('Guides pages', () => {
  const ids = Object.keys(GUIDE_PAGES);

  it.each(ids)('%s shows its title as the only h1, under its section', (id) => {
    const doc = page(id);
    const headings = [...doc.querySelectorAll('h1')].map((h1) => h1.textContent?.trim());
    expect(headings).toEqual([GUIDE_PAGES[id]]);
    const section = guides?.sections.find((candidate) => candidate.id === id.split('/')[0]);
    const crumbs = [...doc.querySelectorAll('nav[aria-label="Breadcrumb"] li')]
      .map((li) => li.textContent?.trim())
      .filter((text) => text && text !== '/');
    expect(crumbs).toEqual([guides?.label, section?.label]);
  });

  it('indexes every page for search under Guides, with its title', () => {
    const index = searchIndex();
    const indexed = ids.map((id) => [id, index.get(`/docs/${id}/`)]);
    expect(indexed).toEqual(
      ids.map((id) => [id, { area: [guides?.label], title: GUIDE_PAGES[id] }]),
    );
  });
});
