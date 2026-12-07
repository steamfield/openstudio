// @vitest-environment node
/**
 * The walkthrough fixture's chapter stills as the build writes them: one SVG
 * per chapter at each still width, under _astro/walkthrough/<demo>/, each
 * showing that chapter's result, the last one exactly the end state's render.
 */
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
  stillAlt,
  stillsSourceFor,
  UnknownWalkthroughError,
  walkthroughStills,
  writeStillFiles,
} from './walkthrough-stills';

const FOLDER = `_astro/walkthrough/${WALKTHROUGH_ID}`;

describe('walkthroughStills', () => {
  it('writes chapters × 2 SVG files, each the chapter result, the last equal to the end state', async () => {
    const stills = await walkthroughStills(WALKTHROUGH_STILLS_SOURCE);
    const out = await mkdtemp(path.join(tmpdir(), 'walkthrough-stills-'));
    onTestFinished(() => rm(out, { recursive: true, force: true }));
    await writeStillFiles(stills.files, out);

    expect((await readdir(path.join(out, FOLDER))).sort()).toEqual([
      '0-335.svg',
      '0-880.svg',
      '1-335.svg',
      '1-880.svg',
      '2-335.svg',
      '2-880.svg',
    ]);
    expect(stills.chapters).toEqual(
      [0, 1, 2].map((chapter) => ({
        chapter,
        alt: stillAlt(chapterEnd(chapter)),
        narrow: `/${FOLDER}/${chapter}-335.svg`,
        wide: `/${FOLDER}/${chapter}-880.svg`,
      })),
    );
    const written = (file: string) => readFile(path.join(out, FOLDER, file), 'utf8');
    for (const chapter of [0, 1, 2])
      expect(await written(`${chapter}-880.svg`)).toBe(
        await measuredSvg(chapterEnd(chapter), { width: 880, idPrefix: `still-${chapter}-wide` }),
      );
    expect(await written('1-335.svg')).not.toBe(await written('2-335.svg'));
    expect(stills.tallest.wide).toBe(
      Math.max(
        ...stills.files.filter(({ file }) => file.endsWith('880.svg')).map(({ height }) => height),
      ),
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
