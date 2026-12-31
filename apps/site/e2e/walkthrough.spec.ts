/** Built-page hydration, stable layout and the no-JavaScript step list (D7). */
import { expect, type Page } from '@playwright/test';
import { FIRST_CHART_SCRIPT, FIRST_CHART_TITLE } from '../src/docs-demos/get-started/first-chart';
import { test } from './test';

const PATH = '/docs/get-started/make-your-first-chart/';
const GROUP = `Walkthrough: ${FIRST_CHART_TITLE}`;
const BELOW = 'What happens when you paste';
/** Holds the bundled scripts, so the page shows only its server render until `release`. */
async function holdScripts(page: Page) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_astro/*.js', async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

/** Records the lowest and highest page offset of the heading below the walkthrough, every frame. */
async function watchBelow(page: Page) {
  return page.getByRole('heading', { name: BELOW }).evaluateHandle((heading) => {
    const top = () => Math.round(heading.getBoundingClientRect().top + window.scrollY);
    const seen = { load: top(), min: top(), max: top() };
    let running = true;
    const sample = () => {
      seen.min = Math.min(seen.min, top());
      seen.max = Math.max(seen.max, top());
      if (running) requestAnimationFrame(sample);
    };
    sample();
    return {
      stop: () => {
        running = false;
        sample();
        return seen;
      },
    };
  });
}

test('the walkthrough hydrates when scrolled to, plays, and moves nothing below it', async ({
  page,
}) => {
  const release = await holdScripts(page);
  await page.goto(PATH, { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { name: BELOW })).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  // Before hydration the invisible chart region reserves its live height beside the plain steps.
  const reserved = page
    .getByRole('group', { name: GROUP, includeHidden: true })
    .getByRole('region', { name: 'Chart', exact: true, includeHidden: true });
  const before = await reserved.evaluate((element) => element.getBoundingClientRect().height);
  expect(before).toBeGreaterThan(0);
  await expect(page.getByRole('list', { name: `Steps: ${FIRST_CHART_TITLE}` })).toBeVisible();
  await expect(page.getByRole('group', { name: GROUP })).toBeHidden();
  const below = await watchBelow(page);
  release();
  const walkthrough = page.getByRole('group', { name: GROUP });
  // During a smooth scroll Playwright can realign Play at the top, leaving too little of the stage in view to run.
  await walkthrough.evaluate((element) =>
    element.scrollIntoView({ block: 'center', behavior: 'instant' }),
  );
  const play = walkthrough.getByRole('button', { name: 'Play demo', exact: true });
  await expect(play).toBeVisible();
  await expect(
    walkthrough
      .getByRole('region', { name: 'Chart', exact: true })
      .getByText(/Student rides\s*follow\s*the\s*semester/),
  ).toBeVisible();
  await expect(page.getByRole('list', { name: `Steps: ${FIRST_CHART_TITLE}` })).toBeHidden();
  const seen = await below.evaluate((watch) => watch.stop());
  expect({ min: seen.min, max: seen.max }).toEqual({ min: seen.load, max: seen.load });

  await play.click();
  const steps = walkthrough.getByRole('list', { name: 'Steps' }).getByRole('button');
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step');
  await expect(steps.nth(1)).toHaveText(FIRST_CHART_SCRIPT[1]?.caption ?? '');
  await expect(walkthrough.getByText('2 of 7', { exact: true })).toBeVisible();
});

for (const width of [1280, 800]) {
  test(`at ${width}px, Next through every chapter and Back to step 1 move nothing below the walkthrough`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'set widths on a fine pointer');
    await page.setViewportSize({ width, height: 900 });
    await page.goto(PATH);
    const walkthrough = page.getByRole('group', { name: GROUP });
    await walkthrough.evaluate((element) => element.scrollIntoView({ block: 'start' }));
    await expect(walkthrough.getByRole('button', { name: 'Play demo', exact: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const below = await watchBelow(page);
    const steps = walkthrough.getByRole('list', { name: 'Steps' }).getByRole('button');
    const next = walkthrough.getByRole('button', { name: 'Next', exact: true });
    for (let chapter = 1; chapter < FIRST_CHART_SCRIPT.length; chapter++) {
      await next.click();
      await expect(steps.nth(chapter)).toHaveAttribute('aria-current', 'step');
      await expect(
        walkthrough.getByText(`${chapter + 1} of ${FIRST_CHART_SCRIPT.length}`, { exact: true }),
      ).toBeVisible();
    }
    // Back shows each chapter's result, including the first one.
    const back = walkthrough.getByRole('button', { name: 'Back', exact: true });
    for (let chapter = FIRST_CHART_SCRIPT.length - 2; chapter >= 0; chapter--) {
      await back.click();
      await expect(steps.nth(chapter)).toHaveAttribute('aria-current', 'step');
      await expect(
        walkthrough.getByText(`${chapter + 1} of ${FIRST_CHART_SCRIPT.length}`, { exact: true }),
      ).toBeVisible();
    }
    // Two frames, so a layout change from the last seek is sampled before the watch stops.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    const seen = await below.evaluate((watch) => watch.stop());
    expect({ min: seen.min, max: seen.max }).toEqual({ min: seen.load, max: seen.load });
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the plain steps are the whole walkthrough, with no blank frame', async ({ page }) => {
    await page.goto(PATH);
    const steps = page.getByRole('list', { name: `Steps: ${FIRST_CHART_TITLE}` });
    await expect(steps.getByRole('listitem')).toHaveText(
      FIRST_CHART_SCRIPT.map(({ caption }) => caption),
    );
    expect(
      await page
        .getByRole('group', { name: GROUP, includeHidden: true })
        .evaluate((element) => element.getBoundingClientRect().height),
    ).toBe(0);
    await expect(page.getByRole('group', { name: GROUP })).toBeHidden();
    // The hidden island reserves no room: the next heading follows the steps.
    const gap = await page.evaluate(
      ([list, heading]) => {
        const steps = document.querySelector(`ol[aria-label="${list}"]`);
        const next = [...document.querySelectorAll('h2')].find((h) => h.textContent === heading);
        if (!steps || !next) throw new Error('The page lost its steps or the heading below them.');
        return next.getBoundingClientRect().top - steps.getBoundingClientRect().bottom;
      },
      [`Steps: ${FIRST_CHART_TITLE}`, BELOW],
    );
    expect(gap).toBeLessThan(120);
  });
});
