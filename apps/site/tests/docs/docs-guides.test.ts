// Acceptance tests over dist/ for the docs pages written for the site, by area
// (plans/deliver-landing-site.md, Docs table): each page builds with its title as
// its heading under its area and section, and is searchable under its area. The Markdown
// exports and links of every docs page are checked in build.test-support.ts's DOC_PAGES (tests/build/).
// `bun run build` runs them after `astro build`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Window } from 'happy-dom';
import { afterAll, describe, expect, it } from 'vitest';
import { docsAreas } from '../../src/config';

/** The Use OpenStudio pages the site writes itself, by page id, with the title each must show. */
const USE_PAGES: Record<string, string> = {
  'get-started/what-openstudio-is': 'What OpenStudio is',
  'get-started/make-your-first-chart': 'Make your first chart',
  'get-started/where-your-charts-are-saved': 'Where your charts are saved',
  'add-data/paste-a-table': 'Paste a table',
  'add-data/upload-a-file': 'Upload a file',
  'add-data/find-public-data': 'Find public data',
  'add-data/check-columns': 'Check how columns were read',
  'add-data/fix-cells-and-columns': 'Fix cells and columns',
  'add-data/shape-your-data': 'Shape your data',
  'add-data/prepare-your-data': 'Prepare your data before importing',
  'make-the-chart/choose-a-chart-type': 'Choose a chart type',
  'make-the-chart/highlight-and-color': 'Highlight and color',
  'make-the-chart/axes-labels-sorting': 'Axes, labels and sorting',
  'make-the-chart/notes-and-text': 'Add notes and text',
  'make-the-chart/tables': 'Make a table',
  'make-the-chart/maps': 'Make a map',
  'style/use-a-theme': 'Use a theme',
  'style/make-your-house-theme': 'Make your house theme',
  'share/export-an-image': 'Export an image',
  'share/embed-on-your-site': 'Embed it on your site',
  'share/open-from-a-link': 'Open a chart from a link',
  'assistant/ask-the-assistant': 'Ask the assistant',
  'assistant/what-is-sent-where': 'What is sent where',
};

/** The Run OpenStudio pages, by page id, with the title each must show. */
const RUN_PAGES: Record<string, string> = {
  'choose-how-to-run/compare': 'Choose how to run it',
  'self-hosting/set-up-for-a-team': 'Set it up for a team',
  'self-hosting/docker': 'Run it with Docker',
  'self-hosting/organization-sign-in': 'Sign in with your organization',
  'self-hosting/publish-to-your-cdn': 'Publish to your own CDN',
  'self-hosting/kubernetes': 'Run it on Kubernetes',
  'self-hosting/aws': 'Run it on AWS',
  'self-hosting/static-build': 'Host the static build',
  'self-hosting/back-up-and-upgrade': 'Back up, move and upgrade',
  'local-mode/security-model': 'Security model',
  'configuration/reference': 'Configuration reference',
  'configuration/troubleshooting': 'Troubleshooting',
  'local-mode/overview': 'Local mode',
  'agents/connect-an-agent': 'Working with an agent',
};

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

describe.each([
  ['use', USE_PAGES],
  ['run', RUN_PAGES],
] as const)('%s area pages', (areaId, titles) => {
  const area = docsAreas.find((candidate) => candidate.id === areaId);
  const ids = Object.keys(titles);

  it.each(ids)('%s shows its title as the only h1, under its area and section', (id) => {
    const doc = page(id);
    const headings = [...doc.querySelectorAll('h1')].map((h1) => h1.textContent?.trim());
    expect(headings).toEqual([titles[id]]);
    const section = area?.sections.find((candidate) => candidate.id === id.split('/')[0]);
    const crumbs = [...doc.querySelectorAll('nav[aria-label="Breadcrumb"] li')]
      .map((li) => li.textContent?.trim())
      .filter((text) => text && text !== '/');
    expect(crumbs).toEqual([area?.label, section?.label]);
  });

  it('indexes every page for search under its area, with its title', () => {
    const index = searchIndex();
    const indexed = ids.map((id) => [id, index.get(`/docs/${id}/`)]);
    expect(indexed).toEqual(ids.map((id) => [id, { area: [area?.label], title: titles[id] }]));
  });
});
