/** The built landing page keeps each section's server height through hydration and playback. */
import { writeFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import { LANDING_SECTION_IDS, landingCopy } from '../src/landing/copy';
import { test } from './test';

const SECTION_IDS = ['top', ...LANDING_SECTION_IDS] as const;
const NAMES = [landingCopy.headline, ...LANDING_SECTION_IDS.map((id) => landingCopy.headings[id])];

/** Holds bundled scripts until the server layout and scroll destinations have been recorded. */
async function serverLayout(page: Page) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_astro/*.js', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  const sections = NAMES.map((name) => page.getByRole('region', { name, exact: true }));
  for (const section of sections) await expect(section).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  const destinations = await Promise.all(
    sections.map(async (section, index) => {
      const image =
        SECTION_IDS[index] === 'agents'
          ? section
              .getByRole('figure', { name: 'Chart the assistant is changing' })
              .getByRole('img')
          : section.getByRole('img').first();
      const target = (await image.count()) ? image : section;
      return target.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return window.scrollY + box.y + box.height / 2 - window.innerHeight / 2;
      });
    }),
  );
  return { sections, destinations, release };
}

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

/** Waits for the island's visible live result while the height sampler keeps running. */
async function finishSection(page: Page, section: Locator, id: string, reduced: boolean) {
  if (id === 'run' || id === 'start') return;
  if (id === 'themes') {
    const names = ['Broadsheet', 'Quarterly', 'Loud'];
    if (reduced) {
      const loud = section.getByRole('button', { name: 'Loud', exact: true });
      await loud.evaluate((button) => {
        if (button instanceof HTMLElement) button.focus({ preventScroll: true });
      });
      await page.keyboard.press('Enter');
      await expect(loud).toHaveAttribute('aria-pressed', 'true');
    } else {
      await expect(section.getByRole('button', { name: 'Pause the themes' })).toBeVisible();
      for (const name of names.slice(1).concat(names.slice(0, 1))) {
        await expect(section.getByRole('button', { name, exact: true })).toHaveAttribute(
          'aria-pressed',
          'true',
          { timeout: 15_000 },
        );
      }
    }
    return;
  }
  if (!reduced) {
    const name = id === 'agents' ? 'Replay' : 'Replay demo';
    await expect
      .poll(
        async () => {
          await page.clock.runFor(500);
          return section.getByRole('button', { name, exact: true }).isVisible();
        },
        { timeout: 120_000, intervals: [0] },
      )
      .toBe(true);
    return;
  }
  switch (id) {
    case 'top':
      await expect(section.getByRole('textbox', { name: 'Title', exact: true })).toBeEnabled();
      break;
    case 'data':
      await expect(
        section.getByRole('textbox', { name: 'Paste a table', exact: true }),
      ).toBeEditable();
      break;
    case 'refine':
      await expect(
        section.getByRole('textbox', { name: 'Y axis title', exact: true }),
      ).toBeEnabled();
      break;
    case 'annotate':
      await expect(section.getByRole('textbox', { name: 'Text', exact: true })).toBeEnabled();
      break;
    case 'tables':
      await expect(section.getByRole('searchbox', { name: 'Search table' })).toBeVisible();
      break;
    case 'agents':
      await expect
        .poll(() =>
          section
            .getByRole('figure', { name: 'Chart the assistant is changing' })
            .getByRole('img')
            .evaluate((image) => {
              const svg = image.closest('svg');
              return (
                svg !== null &&
                Math.abs(svg.viewBox.baseVal.width - svg.getBoundingClientRect().width) < 1
              );
            }),
        )
        .toBe(true);
      break;
    case 'publish':
      await expect(section.getByRole('radio', { name: 'Phone', exact: true })).toBeAttached();
      break;
  }
}

/**
 * Checks every phone section's frame samples against the server list after each single scroll.
 * Desktop checks the resting sections whose server and live heights already agree.
 */
async function expectStablePage(page: Page, reduced: boolean, desktop = false) {
  const restingIds = [
    'top',
    ...(page.viewportSize()?.width === 1280 ? ['data'] : []),
    'refine',
    'annotate',
    'run',
    'start',
  ];
  await page.clock.install();
  const { sections, destinations, release } = await serverLayout(page);
  const sampler = await sampleHeights(page);
  const load = await sampler.evaluate((sample) => sample.read());
  expect(load.map(({ id }) => id)).toEqual(SECTION_IDS);
  const timeline = [{ after: 'server', heights: load }];
  release();
  await page.waitForLoadState('domcontentloaded');
  for (const [index, section] of sections.entries()) {
    const id = SECTION_IDS[index];
    await page.evaluate(
      (top) => window.scrollTo({ top, behavior: 'instant' }),
      destinations[index],
    );
    await finishSection(page, section, id ?? '', reduced);
    timeline.push({ after: id ?? '', heights: await sampler.evaluate((sample) => sample.read()) });
    await expect
      .poll(
        async () => {
          const heights = await sampler.evaluate((sample) => sample.read());
          const checked = desktop ? heights.filter(({ id }) => restingIds.includes(id)) : heights;
          return checked.map(({ id, load, min, max, rest }) => {
            const shrink = desktop ? rest - load : min - load;
            const grow = desktop ? rest - load : max - load;
            return {
              section: id,
              shrink: shrink < -1 ? Math.round(shrink * 100) / 100 : 0,
              grow: grow > 1 ? Math.round(grow * 100) / 100 : 0,
            };
          });
        },
        { message: `Section height changes after ${id}` },
      )
      .toEqual(
        (desktop ? restingIds : SECTION_IDS).map((section) => ({ section, shrink: 0, grow: 0 })),
      );
  }
  await sampler.evaluate((sample) => sample.stop());
  const path = test.info().outputPath('section-heights.json');
  await writeFile(path, JSON.stringify(timeline, null, 2));
  await test.info().attach('section-heights', { path, contentType: 'application/json' });
}

for (const viewport of [
  { width: 412, height: 839 },
  { width: 375, height: 812 },
  { width: 360, height: 640 },
]) {
  for (const reduced of [false, true]) {
    test(`S${reduced ? 2 : 1}: ${viewport.width}px sections keep their server heights${reduced ? ' with reduced motion' : ' through each run'}`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'mobile', 'phone layout and coarse pointer');
      test.setTimeout(300_000);
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await expectStablePage(page, reduced);
    });
  }
}

for (const width of [1280, 1024]) {
  test(`S3: ${width}px unchanged resting sections retain their server heights`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'fine pointer layout');
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expectStablePage(page, false, true);
  });
}
