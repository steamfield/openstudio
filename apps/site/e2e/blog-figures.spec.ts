/**
 * Blog figures in the built site at 1280 px. Playwright, because each case needs the
 * built page across a boundary Vitest can't give: the build-time drawings and reserved
 * room measured through hydration (scripts held until the server layout is recorded),
 * and the page's own theme choosing between a still's two drawings.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { figures as embedFigures } from '../src/blog-demos/embed-responsive-chart-on-your-site/figures';
import { figures as annotateFigures } from '../src/blog-demos/how-to-annotate-a-chart/figures';
import { figures as tableFigures } from '../src/blog-demos/tables-with-sparklines-and-heatmaps/figures';
import { test } from './test';

test.beforeEach(({ page: _page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the 1280px layout');
});

/** The figure whose caption is `caption`. */
function figureCaptioned(page: Page, caption: string): Locator {
  return page.getByRole('figure').filter({ hasText: caption });
}

/** Opens `path` with bundled scripts held, so the server's layout can be read before any island runs. */
async function openWithScriptsHeld(page: Page, path: string): Promise<() => void> {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_astro/*.js', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(path, { waitUntil: 'commit' });
  return release;
}

/** Records the lowest and highest height `figure` has on any frame until `stop` is called. */
async function watchHeight(figure: Locator) {
  const handle = await figure.evaluateHandle((element) => {
    let running = true;
    const first = element.getBoundingClientRect().height;
    const seen = { min: first, max: first };
    const sample = () => {
      const height = element.getBoundingClientRect().height;
      seen.min = Math.min(seen.min, height);
      seen.max = Math.max(seen.max, height);
      if (running) requestAnimationFrame(sample);
    };
    sample();
    return {
      read: () => ({ ...seen }),
      stop: () => {
        running = false;
      },
    };
  });
  return {
    async stop() {
      const seen = await handle.evaluate((watch) => {
        watch.stop();
        return watch.read();
      });
      return { ...seen, spread: seen.max - seen.min };
    },
  };
}

test('the width figure keeps its height through hydration and every frame width', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const release = await openWithScriptsHeld(page, '/blog/embed-responsive-chart-on-your-site/');
  const figure = figureCaptioned(page, embedFigures.reflow.caption);
  await figure.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const watch = await watchHeight(figure);
  release();
  const widths = figure.getByRole('radiogroup', { name: 'Preview width' });
  await expect(widths).toBeVisible();
  for (const label of ['Phone', 'Tablet', 'Desktop', 'Phone']) {
    await widths.getByText(label, { exact: true }).click();
    await expect(figure.getByText(new RegExp(`^${label}, \\d+ px wide$`))).toBeVisible();
    await page.waitForTimeout(600);
  }
  expect((await watch.stop()).spread).toBe(0);
});

test('the width figure keeps its height while it plays', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const release = await openWithScriptsHeld(page, '/blog/embed-responsive-chart-on-your-site/');
  const figure = figureCaptioned(page, embedFigures.reflow.caption);
  await figure.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const watch = await watchHeight(figure);
  release();
  await expect(figure.getByRole('button', { name: 'Replay' })).toBeVisible({ timeout: 60_000 });
  expect((await watch.stop()).spread).toBe(0);
});

test('the table toggle keeps its height through every view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const release = await openWithScriptsHeld(page, '/blog/tables-with-sparklines-and-heatmaps/');
  const { groupLabel, views, caption } = tableFigures.tableViews;
  const figure = figureCaptioned(page, caption);
  await figure.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const watch = await watchHeight(figure);
  release();
  const group = figure.getByRole('radiogroup', { name: groupLabel });
  await expect(group).toBeVisible();
  for (const { label } of [...views, views[0]]) {
    await group.getByText(label, { exact: true }).click();
    await expect(group.getByRole('radio', { name: label })).toBeChecked();
    await page.waitForTimeout(600);
  }
  expect((await watch.stop()).spread).toBe(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`a still follows the page's ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/blog/how-to-annotate-a-chart/');
    const figure = figureCaptioned(page, annotateFigures.annotated.caption);
    await expect(figure.getByRole('img', { name: annotateFigures.annotated.alt })).toBeVisible();
    // The background rectangle of each drawing the reader can see.
    const backgrounds = await figure.evaluate((element) =>
      Array.from(element.querySelectorAll('svg'))
        .filter((svg) => svg.getClientRects().length > 0)
        .map((svg) => svg.querySelector(':scope > rect')?.getAttribute('fill')),
    );
    expect(backgrounds).toEqual([scheme === 'dark' ? '#09090b' : '#ffffff']);
  });
}
