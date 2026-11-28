import { expect, type Page, test } from '@playwright/test';
import { type StepName, type TabName, throttle } from './support/fixtures';
import { currentStep, goToStep, openEditor } from './support/shell';
import { currentTab, goToTab } from './support/steps';

const TABS: [string, TabName][] = [
  ['chart-type', 'Chart type'],
  ['refine', 'Refine'],
  ['annotate', 'Annotate'],
  ['layout', 'Layout'],
];

/** Skips the test outside `projects`. */
function only(...projects: string[]) {
  test.skip(!projects.includes(test.info().project.name), `Runs on ${projects.join(', ')}`);
}

async function expectPlace(page: Page, step: StepName, tab?: TabName) {
  await expect.poll(() => currentStep(page)).toBe(step);
  if (tab) await expect.poll(() => currentTab(page)).toBe(tab);
}

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
});

test('shell: reload keeps the step and tab', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await goToTab(page, 'Annotate');
  await page.reload();
  await expectPlace(page, 'Visualize', 'Annotate');
  await goToStep(page, 'Publish');
  await page.reload();
  await expectPlace(page, 'Publish');
});

test('shell: back and forward walk steps and tabs', async ({ page }) => {
  only('studio-desktop', 'studio-webkit');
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

test('shell: every step fits without horizontal overflow', async ({ page }) => {
  only('studio-narrow', 'studio-phone');
  await openEditor(page);
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const steps = page.getByRole('navigation', { name: 'Steps' });
  const tabs = page.getByRole('tablist', { name: 'Visualize' });
  await goToStep(page, 'Data');
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  await expect(steps).toBeVisible();
  for (const [, tab] of TABS) {
    await goToTab(page, tab);
    await expect.poll(overflow).toBeLessThanOrEqual(1);
    await expect(steps).toBeVisible();
    await expect(tabs).toBeVisible();
  }
  await goToStep(page, 'Publish');
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  await expect(steps).toBeVisible();
});
