import { expect, type Page, test } from '@playwright/test';
import { type StepName, type TabName, throttle } from './support/fixtures';
import { currentStep, goToStep, openEditor } from './support/shell';
import { currentTab, goToTab } from './support/steps';

async function expectPlace(page: Page, step: StepName, tab?: TabName) {
  await expect.poll(() => currentStep(page)).toBe(step);
  if (tab) await expect.poll(() => currentTab(page)).toBe(tab);
}

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
});

test('shell: reload keeps the step and tab', async ({ page }) => {
  await openEditor(page);
  await goToTab(page, 'Annotate');
  await page.reload();
  await expectPlace(page, 'Visualize', 'Annotate');
  await goToStep(page, 'Publish');
  await page.reload();
  await expectPlace(page, 'Publish');
});

test('shell: back and forward walk steps and tabs', async ({ page }) => {
  await openEditor(page);
  await expectPlace(page, 'Visualize', 'Refine');
  await goToTab(page, 'Annotate');
  await goToStep(page, 'Data');
  await goToStep(page, 'Publish');
  await page.goBack();
  await expectPlace(page, 'Data');
  await page.goBack();
  await expectPlace(page, 'Visualize', 'Annotate');
  await page.goBack();
  await expectPlace(page, 'Visualize', 'Refine');
  await page.goForward();
  await expectPlace(page, 'Visualize', 'Annotate');
});

test('shell: scrolling the settings keeps the page, tabs and footer in place', async ({
  page,
}) => {
  await openEditor(page);
  const pageScroll = () =>
    page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const panel = inspector.getByRole('tabpanel', { name: 'Refine', exact: true });
  const tabs = inspector.getByRole('tablist', { name: 'Visualize' });
  const proceed = inspector.getByRole('button', { name: 'Proceed', exact: true });
  await expect(tabs).toBeInViewport({ ratio: 1 });
  await expect(proceed).toBeInViewport({ ratio: 1 });
  const positions = () => Promise.all([tabs.boundingBox(), proceed.boundingBox()]);
  const before = await positions();
  await panel.hover();
  await page.mouse.wheel(0, 600);
  await expect.poll(() => panel.evaluate((body) => body.scrollTop)).toBeGreaterThan(0);
  expect(await positions()).toEqual(before);
  expect(await pageScroll()).toBe(0);
  for (const tab of ['Refine', 'Annotate', 'Layout'] as const) {
    await goToTab(page, tab);
    await expect.poll(pageScroll).toBe(0);
  }
  for (const step of ['Publish', 'Data'] as const) {
    await goToStep(page, step);
    await expect.poll(pageScroll).toBe(0);
  }
});
