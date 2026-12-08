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

/**
 * The blank room between what `figure` draws and its caption, in px: the caption's top less the lowest
 * drawing, text or control inside the figure. Empty boxes are left out, so a stage holding room for a
 * taller view shows up here.
 */
function blankAboveCaption(figure: Locator): Promise<number> {
  return figure.evaluate((element) => {
    const caption = element.querySelector('figcaption');
    if (!caption) throw new Error('The figure has no caption.');
    let lowest = 0;
    for (const node of element.querySelectorAll('svg, input, button, *:not(:has(*))')) {
      if (caption.contains(node) || (node.closest('svg') !== null && node.tagName !== 'svg'))
        continue;
      const painted =
        node.tagName === 'svg' || node.matches('input, button') || node.textContent?.trim();
      const box = node.getBoundingClientRect();
      if (painted && box.height > 0 && node.checkVisibility())
        lowest = Math.max(lowest, box.bottom);
    }
    return Math.round(caption.getBoundingClientRect().top - lowest);
  });
}

/** The caption's own top margin plus the table's bottom padding: the most blank room a figure may show. */
const MOST_BLANK_PX = 40;

/** How far a build-time height may differ from the live drawing's (see the hydration case). */
const BUILD_MEASURE_ERROR_PX = 20;

test('the width figure settles within the build-time measure on hydration', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const release = await openWithScriptsHeld(page, '/blog/embed-responsive-chart-on-your-site/');
  const figure = figureCaptioned(page, embedFigures.reflow.caption);
  await figure.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const watch = await watchHeight(figure);
  release();
  await expect(figure.getByRole('radiogroup', { name: 'Preview width' })).toBeVisible();
  await expect(figure.getByText(/, \d+ px wide$/)).toBeVisible();
  // The reserve is the resting frame's height measured at build time, where text is estimated
  // without the page's fonts: 591 px against the 574 px Chromium draws at Tablet. Within that
  // error the page settles; a stage that collapsed or held the tallest frame would move far more.
  expect((await watch.stop()).spread).toBeLessThanOrEqual(BUILD_MEASURE_ERROR_PX);
});

test('the width figure leaves no blank room under any frame width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blog/embed-responsive-chart-on-your-site/');
  const figure = figureCaptioned(page, embedFigures.reflow.caption);
  await figure.scrollIntoViewIfNeeded();
  const widths = figure.getByRole('radiogroup', { name: 'Preview width' });
  for (const label of ['Phone', 'Tablet', 'Desktop']) {
    await widths.getByText(label, { exact: true }).click();
    await expect(figure.getByText(new RegExp(`^${label}, \\d+ px wide$`))).toBeVisible();
    await expect.poll(() => blankAboveCaption(figure)).toBeLessThanOrEqual(MOST_BLANK_PX);
  }
});

test('the table toggle leaves no blank room under any view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blog/tables-with-sparklines-and-heatmaps/');
  const { groupLabel, views, caption } = tableFigures.tableViews;
  const figure = figureCaptioned(page, caption);
  await figure.scrollIntoViewIfNeeded();
  const group = figure.getByRole('radiogroup', { name: groupLabel });
  for (const { label } of [...views].reverse()) {
    await group.getByText(label, { exact: true }).click();
    await expect(group.getByRole('radio', { name: label })).toBeChecked();
    await expect(figure.getByRole('grid')).toBeVisible();
    await expect.poll(() => blankAboveCaption(figure)).toBeLessThanOrEqual(MOST_BLANK_PX);
  }
});

test('the table toggle sits on the reading column', async ({ page }) => {
  await page.goto('/blog/tables-with-sparklines-and-heatmaps/');
  const figure = figureCaptioned(page, tableFigures.tableViews.caption);
  const paragraph = page.getByText('A table beats a chart when there are many rows');
  const [figureBox, paragraphBox] = [await figure.boundingBox(), await paragraph.boundingBox()];
  expect({ x: figureBox?.x, width: figureBox?.width }).toEqual({
    x: paragraphBox?.x,
    width: paragraphBox?.width,
  });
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
