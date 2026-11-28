import { expect, type Locator, type Page, test } from '@playwright/test';
import type { TabName } from './support/fixtures';
import { checks } from './support/publish';
import { sheetContent, sheetHandle } from './support/sheet';
import { goToStep, openEditor, paper } from './support/shell';
import { goToTab } from './support/steps';

/** The `lg` breakpoint: from here up the inspector docks beside the canvas and there is no sheet. */
const LG = 1024;
/**
 * At 320px the default sample, "Amazon pulls away from its peers", wraps its
 * title to two lines and lays out about 545px tall, while about 480px remain
 * between the canvas toolbar and the sheet: it cannot fit whole by its own
 * design, so there its top and a first screenful must show instead.
 */
const NARROWEST = 320;
/** The least share of the window the chart fills above the sheet when it is taller than that space. */
const FIRST_SCREENFUL = 0.6;
const TABS: readonly TabName[] = ['Chart type', 'Refine', 'Annotate', 'Layout'];

test.beforeEach(async ({ page }) => {
  test.skip(page.viewportSize()!.width >= LG, 'The bottom sheet exists only below lg');
  await openEditor(page);
});

async function box(locator: Locator) {
  const bounds = await locator.boundingBox();
  expect(bounds).not.toBeNull();
  return bounds!;
}

/** How far the sheet's content is wider than its box; it hides its x axis, so the page cannot show this. */
async function sheetOverflow(page: Page): Promise<number> {
  const content = await sheetContent(page);
  return content.evaluate((element) => element.scrollWidth - element.clientWidth);
}

test('phone: the chart fits inside the viewport above the collapsed sheet', async ({ page }) => {
  const viewport = page.viewportSize()!;
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const chart = await box(paper(page));
  const handle = await box(sheetHandle(page));
  expect(chart.x).toBeGreaterThanOrEqual(0);
  expect(chart.y).toBeGreaterThanOrEqual(0);
  expect(chart.x + chart.width).toBeLessThanOrEqual(viewport.width);
  if (viewport.width > NARROWEST) expect(chart.y + chart.height).toBeLessThanOrEqual(handle.y);
  else expect(handle.y - chart.y).toBeGreaterThanOrEqual(FIRST_SCREENFUL * viewport.height);
  expect(handle.y + handle.height).toBeLessThanOrEqual(viewport.height);
  expect(handle.height).toBeGreaterThanOrEqual(44);
});

test('phone: no tab and not Publish overflow the sheet sideways at the narrowest width', async ({
  page,
}) => {
  await page.setViewportSize({ width: NARROWEST, height: page.viewportSize()!.height });
  for (const tab of TABS) {
    await goToTab(page, tab);
    await expect.poll(() => sheetOverflow(page), { message: tab }).toBeLessThanOrEqual(0);
  }
  await goToStep(page, 'Publish');
  await expect(checks(page)).toBeVisible();
  await expect.poll(() => sheetOverflow(page), { message: 'Publish' }).toBeLessThanOrEqual(0);
});
