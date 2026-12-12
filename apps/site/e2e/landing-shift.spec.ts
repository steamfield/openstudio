/** The built landing page keeps each section's server height through hydration and playback, and a wide window keeps the
 * narrow hero's server shell hidden. Shared layout recorders are in support/landing-shift.ts. */

import { writeFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import {
  advanceFrames,
  finishSection,
  RUN_TIMEOUT,
  SECTION_IDS,
  serverLayout,
} from './support/landing-shift';
import { test } from './test';

/** Samples every section on every frame, including frames between Playwright's polling reads. */
async function sampleHeights(page: Page) {
  return page.getByRole('main').evaluateHandle((main) => {
    const entries = Array.from(main.querySelectorAll('section[aria-labelledby]')).map((element) => {
      const height = element.getBoundingClientRect().height;
      return { element, id: element.id, load: height, min: height, max: height };
    });
    let running = true;
    const sample = () => {
      for (const entry of entries) {
        const height = entry.element.getBoundingClientRect().height;
        entry.min = Math.min(entry.min, height);
        entry.max = Math.max(entry.max, height);
      }
      if (running) requestAnimationFrame(sample);
    };
    sample();
    return {
      read: () =>
        entries.map(({ id, load, min, max, element }) => ({
          id,
          load,
          min,
          max,
          rest: element.getBoundingClientRect().height,
        })),
      stop: () => {
        running = false;
        sample();
      },
    };
  });
}

/** One section's server height, frame extrema and current height. */
type SectionHeight = { id: string; load: number; min: number; max: number; rest: number };

/** Records the full timeline and preserves it when a per-section comparison fails. */
async function recordPage(
  page: Page,
  reduced: boolean,
  onSection?: (after: string, heights: SectionHeight[]) => void,
) {
  await page.clock.install();
  const { sections, destinations, release } = await serverLayout(page);
  const sampler = await sampleHeights(page);
  const timeline = [
    { after: 'server', heights: await sampler.evaluate((sample) => sample.read()) },
  ];
  try {
    release();
    await page.waitForLoadState('domcontentloaded');
    for (const [index, section] of sections.entries()) {
      const id = SECTION_IDS[index] ?? '';
      await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), destinations[index]);
      await finishSection(page, section, id, reduced);
      await advanceFrames(page);
      const heights = await sampler.evaluate((sample) => sample.read());
      timeline.push({ after: id, heights });
      onSection?.(id, heights);
    }
  } finally {
    await sampler.evaluate((sample) => sample.stop());
    const path = test.info().outputPath('section-heights.json');
    await writeFile(path, JSON.stringify(timeline, null, 2));
    await test.info().attach('section-heights', { path, contentType: 'application/json' });
  }
  return timeline;
}

/** Checks the whole phone list after each run before a shift can invalidate the next scroll. */
async function expectStablePage(page: Page, reduced: boolean) {
  const timeline = await recordPage(page, reduced, (after, heights) => {
    expect(
      heights.flatMap(({ id, load, min, max }) =>
        // The publish frame is as tall as the preset it shows zoomed out, so it may shrink, never grow.
        (id !== 'publish' && Math.abs(min - load) > 1) || Math.abs(max - load) > 1
          ? [{ section: id, shrink: min - load, grow: max - load }]
          : [],
      ),
      `Section height changes after ${after}`,
    ).toEqual([]);
  });
  expect(timeline[0]?.heights.map(({ id }) => id)).toEqual(SECTION_IDS);
}

const REDUCED_TIMEOUT = 15_000;

for (const viewport of [
  { width: 412, height: 839 },
  { width: 375, height: 667 },
  { width: 360, height: 640 },
]) {
  for (const reduced of [false, true]) {
    test(`S${reduced ? 2 : 1}: ${viewport.width}px sections keep their server heights${reduced ? ' with reduced motion' : ' through each run'}`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'mobile', 'phone layout and coarse pointer');
      test.setTimeout(reduced ? REDUCED_TIMEOUT : RUN_TIMEOUT);
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await expectStablePage(page, reduced);
    });
  }
}

test('S1: 900px fine-pointer stacked sections keep their server heights', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'fine pointer');
  test.setTimeout(RUN_TIMEOUT);
  await page.setViewportSize({ width: 900, height: 800 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expectStablePage(page, false);
});

for (const width of [1440, 1448]) {
  test(`S3: ${width}px desktop keeps the narrow hero's server shell hidden`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'wide window with a narrow hero container');
    test.setTimeout(REDUCED_TIMEOUT);
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const { sections, release } = await serverLayout(page);
    try {
      // Reserve a classic scrollbar's 15px without changing the window's media queries.
      await page.evaluate(() => {
        document.documentElement.style.width = 'calc(100% - 15px)';
      });
      const hero = sections[0];
      if (!hero) throw new Error('The server page has no hero section.');
      const shell = hero.getByRole('button', { name: 'Play', exact: true, includeHidden: true });
      await expect(shell).toBeAttached();
      await expect(shell).toBeHidden();
    } finally {
      release();
    }
  });
}
