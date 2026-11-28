import { expect, type Locator, type Page, test } from '@playwright/test';
import type { TabName } from './support/fixtures';
import { checks } from './support/publish';
import { inspector, setSheet, sheetContent, sheetHandle } from './support/sheet';
import { goToStep, openEditor, paper } from './support/shell';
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

test('phone: the sheet is collapsed on load', async ({ page }) => {
  await expect(sheetHandle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(sheetHandle(page)).toBeInViewport();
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
  await handle.click();
  await expect(handle).toHaveAttribute('aria-expanded', 'false');
  await expect(tabs).toBeHidden();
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

test('phone: Escape in an open Select closes only its listbox', async ({ page }) => {
  await goToTab(page, 'Refine');
  const panel = inspector(page);
  await openSection(panel, 'Colors');
  const trigger = panel.getByRole('button', { name: /(^|\s)Color by$/ });
  await trigger.click();
  const listbox = page.getByRole('listbox');
  await expect(listbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(listbox).toBeHidden();
  await expect(sheetHandle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(trigger).toBeFocused();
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

test('phone: the last Annotate field scrolls into view when focused in the expanded sheet', async ({
  page,
}) => {
  await setSheet(page, true);
  await goToTab(page, 'Annotate');
  const lastField = inspector(page).getByRole('textbox').last();
  await lastField.focus();
  await expect(lastField).toBeFocused();
  await expect(lastField).toBeInViewport();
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

test('phone: the sheet keeps its state between Visualize and Publish and through history', async ({
  page,
}) => {
  const handle = sheetHandle(page);
  const formats = page.getByRole('radiogroup', { name: 'Export format', exact: true });
  await setSheet(page, true);
  await goToStep(page, 'Publish');
  await expect(handle).toHaveAttribute('aria-expanded', 'true');
  await expect(checks(page)).toBeVisible();
  await expect(formats).toBeVisible();
  await setSheet(page, false);
  await expect(checks(page)).toBeHidden();
  await goToStep(page, 'Visualize');
  await expect(handle).toHaveAttribute('aria-expanded', 'false');
  await page.goBack();
  await expect(handle).toHaveAccessibleName('Editor panel, Publish');
  await expect(handle).toHaveAttribute('aria-expanded', 'false');
  await setSheet(page, true);
  await page.goForward();
  await expect(handle).toHaveAccessibleName('Editor panel, Refine');
  await expect(handle).toHaveAttribute('aria-expanded', 'true');
});

test('phone: the sheet keeps its state through a trip to Data', async ({ page }) => {
  await setSheet(page, true);
  await goToStep(page, 'Data');
  await goToStep(page, 'Visualize');
  await expect(sheetHandle(page)).toHaveAttribute('aria-expanded', 'true');
  await setSheet(page, false);
  await goToStep(page, 'Data');
  await page.goBack();
  await expect(sheetHandle(page)).toHaveAttribute('aria-expanded', 'false');
});

test('phone: Data is a page without a sheet', async ({ page }) => {
  await goToStep(page, 'Data');
  await expect(sheetHandle(page)).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('region', { name: 'Data', exact: true })).toBeVisible();
});
