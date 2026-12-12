// Records, for each built docs page with an island, how many islands it hydrates and how many bytes of
// JavaScript they load, in test-results/docs-island-record.json for review. Bundle size is not a gate:
// nothing here asserts a byte budget. The cap of three walkthroughs per page is in walkthrough-build.test.ts.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';

const DOCS = 'dist/docs';
const RECORD = 'test-results/docs-island-record.json';

/** One docs page's islands and the JavaScript they load. */
type PageRecord = { islands: number; walkthroughs: number; jsBytes: number };

/** Every built docs page, as `<section>/<slug>/index.html` paths under dist/docs. */
function docsPages(): string[] {
  return readdirSync(DOCS, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('index.html'))
    .sort();
}

/**
 * The files a module loads at start: itself and everything it reaches through static `from "./x.js"`
 * and `import "./x.js"` (not `import(...)`), as dist-relative paths.
 */
function staticGraph(entry: string): Set<string> {
  const reached = new Set<string>();
  const pending = [entry];
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    if (reached.has(file)) continue;
    reached.add(file);
    const source = readFileSync(join('dist', file), 'utf8');
    for (const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*)["'](\.[^"']+\.js)["']/g))
      pending.push(new URL(match[1] ?? '', `https://dist.invalid/${file}`).pathname.slice(1));
  }
  return reached;
}

/** Reads a built page's islands, counting each distinct JS file once however many islands load it. */
function recordPage(file: string): PageRecord {
  const window = new Window();
  try {
    const doc = new window.DOMParser().parseFromString(
      readFileSync(join(DOCS, file), 'utf8'),
      'text/html',
    ) as unknown as Document;
    const islands = [...doc.querySelectorAll('astro-island')];
    const loaded = new Set<string>();
    for (const island of islands)
      for (const attribute of ['component-url', 'renderer-url'])
        for (const loadedFile of staticGraph((island.getAttribute(attribute) ?? '').slice(1)))
          loaded.add(loadedFile);
    return {
      islands: islands.length,
      walkthroughs: doc.querySelectorAll('[data-walkthrough]').length,
      jsBytes: [...loaded].reduce(
        (sum, loadedFile) => sum + readFileSync(join('dist', loadedFile)).length,
        0,
      ),
    };
  } finally {
    void window.happyDOM.close();
  }
}

describe('docs page islands', () => {
  it('records each docs page with an island, and each walkthrough page has an island per walkthrough', () => {
    const record: Record<string, PageRecord> = {};
    for (const file of docsPages()) {
      const entry = recordPage(file);
      if (entry.islands > 0) record[file.replace(/\/index\.html$/, '')] = entry;
    }
    mkdirSync('test-results', { recursive: true });
    writeFileSync(RECORD, `${JSON.stringify(record, null, 2)}\n`);

    const pages = Object.entries(record);
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.filter(([, page]) => page.walkthroughs > page.islands).map(([id]) => id)).toEqual(
      [],
    );
    expect(pages.filter(([, page]) => page.jsBytes === 0).map(([id]) => id)).toEqual([]);
    expect(record['get-started/make-your-first-chart']?.walkthroughs).toBe(1);
  });
});
