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

test('shell: the editor page never scrolls vertically; the panes scroll instead', async ({
  page,
}) => {
  await openEditor(page);
  const pageScroll = () =>
    page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect
    .poll(() => inspector.evaluate((aside) => aside.scrollHeight > aside.clientHeight))
    .toBe(true);
  for (const tab of ['Refine', 'Annotate', 'Layout'] as const) {
    await goToTab(page, tab);
    await expect.poll(pageScroll).toBe(0);
  }
  for (const step of ['Publish', 'Data'] as const) {
    await goToStep(page, step);
    await expect.poll(pageScroll).toBe(0);
  }
});
