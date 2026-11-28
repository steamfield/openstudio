import { expect, type Locator, type Page, test } from '@playwright/test';
import { checks } from './support/publish';
import {
  goToStep,
  inspector,
  openEditor,
  paper,
  setSheet,
  sheetHandle,
} from './support/shell';
import { currentTab, goToTab, openSection } from './support/steps';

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

test.beforeEach(async ({ page }) => {
  test.skip(page.viewportSize()!.width >= LG, 'The bottom sheet exists only below lg');
  await openEditor(page, '', { sheet: 'collapsed' });
});

async function box(locator: Locator) {
  const bounds = await locator.boundingBox();
  expect(bounds).not.toBeNull();
  return bounds!;
}

function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test('phone: the sheet is collapsed on load and the chart is visible above it', async ({
  page,
}) => {
  await expect(sheetHandle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(sheetHandle(page)).toBeInViewport();
  await expect(paper(page)).toBeVisible();
  await expect(page.getByRole('tablist', { name: 'Visualize', exact: true })).toBeHidden();
});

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

test('phone: the handle expands and collapses the sheet and reports aria-expanded', async ({
  page,
}) => {
  const handle = sheetHandle(page);
  const tabs = page.getByRole('tablist', { name: 'Visualize', exact: true });
  await handle.click();
  await expect(handle).toHaveAttribute('aria-expanded', 'true');
  await expect(tabs).toBeVisible();
  await expect(paper(page)).toBeVisible();
  await handle.click();
  await expect(handle).toHaveAttribute('aria-expanded', 'false');
  await expect(tabs).toBeHidden();
  await expect(paper(page)).toBeVisible();
});

test('phone: Escape inside the sheet collapses it and returns focus to the handle', async ({
  page,
}) => {
  await setSheet(page, true);
  await inspector(page).getByRole('tab', { selected: true }).focus();
  await page.keyboard.press('Escape');
  await expect(sheetHandle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(sheetHandle(page)).toBeFocused();
});

test('phone: the tab and an unfinished annotation survive collapse and expand', async ({
  page,
}) => {
  await goToTab(page, 'Annotate');
  const panel = inspector(page);
  await openSection(panel, 'Annotations');
  await panel.getByLabel('Annotation text').fill('Unfinished annotation');
  const textHead = panel.getByRole('button', { name: 'Text', exact: true });
  await textHead.click();
  await expect(textHead).toHaveAttribute('aria-expanded', 'false');
  await setSheet(page, false);
  await expect(panel.getByLabel('Annotation text')).toBeHidden();
  await setSheet(page, true);
  expect(await currentTab(page)).toBe('Annotate');
  await expect(panel.getByLabel('Annotation text')).toHaveValue('Unfinished annotation');
  // The closed section stays closed: the tab's components kept their own state, not only the draft.
  await expect(textHead).toHaveAttribute('aria-expanded', 'false');
});

test('phone: no horizontal overflow at the narrowest width with the sheet expanded', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: page.viewportSize()!.height });
  await setSheet(page, true);
  await expect(inspector(page).getByRole('tablist')).toBeVisible();
  await expect.poll(() => horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await goToStep(page, 'Publish');
  await expect.poll(() => horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test('phone: Publish shows its Checks and Export in the sheet', async ({ page }) => {
  await goToStep(page, 'Publish');
  const sheet = page.getByRole('complementary', { name: 'Publish', exact: true });
  await expect(sheetHandle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(sheet.getByRole('region', { name: 'Checks', exact: true })).toBeVisible();
  await expect(checks(page)).toBeVisible();
  await expect(sheet.getByRole('radiogroup', { name: 'Export format', exact: true })).toBeVisible();
  await setSheet(page, false);
  await expect(checks(page)).toBeHidden();
});

test('phone: Data is a page without a sheet', async ({ page }) => {
  await goToStep(page, 'Data');
  await expect(sheetHandle(page)).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('region', { name: 'Data', exact: true })).toBeVisible();
});
