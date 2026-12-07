// Acceptance tests over the built docs pages that carry a walkthrough: every page whose
// MDX names `<Walkthrough demo="...">`. Each walkthrough sits outside the docs prose
// styles and the search index, its captions stay indexed, its still files exist, and
// a page carries at most three.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { type ChapterStill, STILLS_ATTRIBUTE } from '../src/demo/react/WalkthroughIsland';
import { demoEntry } from '../src/demo/registry';

const CONTENT = 'src/content/docs';
let window = new Window();
afterEach(async () => {
  await window.happyDOM.close();
  window = new Window();
});

/** The demo ids each docs page's MDX names, by page id (`<section>/<slug>`). */
function walkthroughPages(): [string, string[]][] {
  return readdirSync(CONTENT, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.mdx'))
    .sort()
    .map((file): [string, string[]] => [
      file.replace(/\.mdx$/, ''),
      [
        ...readFileSync(join(CONTENT, file), 'utf8').matchAll(
          /<Walkthrough\b[^>]*?\bdemo=(?:"([^"]+)"|'([^']+)')/g,
        ),
      ].map((match) => match[1] ?? match[2] ?? ''),
    ])
    .filter(([, demos]) => demos.length > 0);
}

function built(id: string): Document {
  return new window.DOMParser().parseFromString(
    readFileSync(join('dist/docs', id, 'index.html'), 'utf8'),
    'text/html',
  ) as unknown as Document;
}

describe('docs walkthroughs', () => {
  const pages = walkthroughPages();

  it('exist on at least one page, and on none more than three times', () => {
    expect(pages.map(([id]) => id)).toContain('get-started/make-your-first-chart');
    expect(pages.filter(([, demos]) => demos.length > 3)).toEqual([]);
  });

  for (const [id, demos] of pages)
    it(`${id} keeps each walkthrough out of the prose and the index, with its captions and stills`, async () => {
      const doc = built(id);
      const wrappers = [...doc.querySelectorAll('[data-walkthrough]')];
      expect(wrappers.map((wrapper) => wrapper.getAttribute('data-walkthrough'))).toEqual(demos);
      for (const [index, wrapper] of wrappers.entries()) {
        const demo = demos[index] ?? '';
        const meta = await demoEntry(demo).meta();
        const ignored = [...wrapper.querySelectorAll('[data-pagefind-ignore]')];
        const captions = wrapper.querySelector(`ol[aria-label="Steps: ${meta.title}"]`);
        const stills = JSON.parse(wrapper.getAttribute(STILLS_ATTRIBUTE) ?? '[]') as ChapterStill[];
        const files = stills.flatMap(({ narrow, wide }) => [narrow, wide]);
        expect({
          notProse: wrapper.classList.contains('not-prose'),
          islandIgnored: ignored.some((region) => region.querySelector('astro-island') !== null),
          captions: [...(captions?.querySelectorAll('li') ?? [])].map((item) => item.textContent),
          captionsIndexed: captions?.closest('[data-pagefind-ignore]') === null,
          copyInline: wrapper.querySelectorAll('[data-copy-inline]').length,
          stills: stills.map(({ chapter }) => chapter),
          distinctFiles: new Set(files).size,
          missingFiles: files.filter((file) => !existsSync(join('dist', file))),
        }).toEqual({
          notProse: true,
          islandIgnored: true,
          captions: meta.chapters.map(({ caption }) => caption),
          captionsIndexed: true,
          copyInline: 0,
          stills: meta.chapters.map((_, chapter) => chapter),
          distinctFiles: meta.chapters.length * 2,
          missingFiles: [],
        });
      }
    });
});
