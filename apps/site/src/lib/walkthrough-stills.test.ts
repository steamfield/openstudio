// @vitest-environment node
/**
 * The walkthrough fixture's chapter stills as the build writes them: one SVG
 * per chapter at each still width, under _astro/walkthrough/<demo>/ with a
 * hash of its content in the name, each showing that chapter's result, the
 * last one exactly the end state's render.
 */
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { DemoScriptError } from '../demo/state/demo-history';
import {
  chapterEnd,
  WALKTHROUGH_ID,
  WALKTHROUGH_STILLS_SOURCE,
} from '../demo/test/fixture/walkthrough-fixture';
import { measuredSvg } from './studio-export';
import {
  EmptyWalkthroughError,
  inlineStills,
  stillAlt,
  stillsSourceFor,
  UnknownWalkthroughError,
  walkthroughStills,
  writeStillFiles,
} from './walkthrough-stills';

const FOLDER = `_astro/walkthrough/${WALKTHROUGH_ID}`;
const hash = (svg: string) => createHash('sha256').update(svg).digest('hex').slice(0, 8);

/** Each SVG file's viewBox height, by file name. */
async function viewBoxHeights(folder: string): Promise<Record<string, number>> {
  const heights: Record<string, number> = {};
  for (const file of await readdir(folder)) {
    const svg = await readFile(path.join(folder, file), 'utf8');
    heights[file] = Number(/viewBox="[^"]* ([\d.]+)"/.exec(svg)?.[1]);
  }
  return heights;
}

describe('walkthroughStills', () => {
  it('writes chapters × 2 SVG files named by content, each the chapter result, the last equal to the end state', async () => {
    const stills = await walkthroughStills(WALKTHROUGH_STILLS_SOURCE);
    const out = await mkdtemp(path.join(tmpdir(), 'walkthrough-stills-'));
    onTestFinished(() => rm(out, { recursive: true, force: true }));
    await writeStillFiles(stills.files, out);
    const folder = path.join(out, FOLDER);
    const written = (await readdir(folder)).sort();
    const named = (chapter: number, width: number) => {
      const file = written.find((name) => name.startsWith(`${chapter}-${width}.`));
      if (!file) throw new Error(`No still for chapter ${chapter} at ${width}.`);
      return file;
    };

    expect(written.map((file) => file.replace(/\.[0-9a-f]{8}\.svg$/, ''))).toEqual([
      '0-335',
      '0-560',
      '1-335',
      '1-560',
      '2-335',
      '2-560',
    ]);
    for (const file of written) {
      const svg = await readFile(path.join(folder, file), 'utf8');
      expect(file).toBe(file.replace(/\.[0-9a-f]{8}\./, `.${hash(svg)}.`));
    }
    expect(stills.chapters).toEqual(
      [0, 1, 2].map((chapter) => ({
        chapter,
        alt: stillAlt(chapterEnd(chapter)),
        narrow: `/${FOLDER}/${named(chapter, 335)}`,
        wide: `/${FOLDER}/${named(chapter, 560)}`,
      })),
    );
    for (const chapter of [0, 1, 2])
      for (const [id, width] of [
        ['narrow', 335],
        ['wide', 560],
      ] as const)
        expect(await readFile(path.join(folder, named(chapter, width)), 'utf8')).toBe(
          await measuredSvg(chapterEnd(chapter), { width, idPrefix: `still-${chapter}-${id}` }),
        );
    const heights = await viewBoxHeights(folder);
    const tallest = (width: number) =>
      Math.max(...[0, 1, 2].map((chapter) => heights[named(chapter, width)] ?? 0));
    expect(stills.tallest).toEqual({ narrow: tallest(335), wide: tallest(560) });
  });

  it('draws an empty "No chart yet" still for a chapter that ends before the chart exists', async () => {
    const stills = await walkthroughStills({
      ...WALKTHROUGH_STILLS_SOURCE,
      drawsChart: (index) => index > 0,
    });
    expect(stills.chapters.map(({ alt }) => alt)).toEqual([
      'No chart yet',
      stillAlt(chapterEnd(1)),
      stillAlt(chapterEnd(2)),
    ]);
    expect(stills.files.slice(0, 2).map(({ svg }) => svg)).toEqual([
      '<svg xmlns="http://www.w3.org/2000/svg" width="335" height="1" viewBox="0 0 335 1"></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" width="560" height="1" viewBox="0 0 560 1"></svg>',
    ]);
    // The empty still is 1px tall; the room reserved is the drawn chapters' tallest viewBox.
    const viewBoxHeight = (svg: string) => Number(/viewBox="[^"]* ([\d.]+)"/.exec(svg)?.[1]);
    const drawn = stills.files.slice(2).map(({ svg }) => viewBoxHeight(svg));
    expect(stills.tallest).toEqual({
      narrow: Math.max(drawn[0] ?? 0, drawn[2] ?? 0),
      wide: Math.max(drawn[1] ?? 0, drawn[3] ?? 0),
    });
    expect(stills.tallest.wide).toBeGreaterThan(1);
  });

  it('gives astro dev the same stills inline, as data URLs of the drawn files', async () => {
    const stills = await walkthroughStills(WALKTHROUGH_STILLS_SOURCE);
    const svgOf = (url: string) => stills.files.find(({ file }) => `/${file}` === url)?.svg ?? '';
    expect(inlineStills(stills)).toEqual(
      stills.chapters.map((still) => ({
        ...still,
        narrow: `data:image/svg+xml,${encodeURIComponent(svgOf(still.narrow))}`,
        wide: `data:image/svg+xml,${encodeURIComponent(svgOf(still.wide))}`,
      })),
    );
  });

  it('gives the chart alt text OpenChart generates, which names what the chart shows', () => {
    expect(stillAlt(chapterEnd(2))).toMatch(/line chart/i);
  });

  it('refuses a walkthrough without chapters, naming it', async () => {
    await expect(walkthroughStills({ ...WALKTHROUGH_STILLS_SOURCE, chapters: [] })).rejects.toThrow(
      new EmptyWalkthroughError(`The walkthrough "${WALKTHROUGH_ID}" has no chapters to draw.`),
    );
  });

  it('refuses a demo with no stills source, naming the page and where to add it', async () => {
    await expect(stillsSourceFor('docs/missing', {}, '/docs/page/')).rejects.toThrow(
      new UnknownWalkthroughError(
        '/docs/page/ has <Walkthrough demo="docs/missing">, which has no stills source. Add it to STILLS_SOURCES in src/components/docs/Walkthrough.astro.',
      ),
    );
    await expect(
      stillsSourceFor(
        WALKTHROUGH_ID,
        { [WALKTHROUGH_ID]: async () => WALKTHROUGH_STILLS_SOURCE },
        '/p/',
      ),
    ).resolves.toBe(WALKTHROUGH_STILLS_SOURCE);
  });

  it('fails with the operation named when a checkpoint call is refused', async () => {
    await expect(
      walkthroughStills({
        ...WALKTHROUGH_STILLS_SOURCE,
        endCalls: [{ name: 'text.set', input: { key: 'nowhere', text: 'x' } }],
      }),
    ).rejects.toThrow(DemoScriptError);
  });
});
