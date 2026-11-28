import { expect, test } from '@playwright/test';
import { openEditor } from './support/shell';
import { back, backButton, proceed, proceedButton } from './support/steps';

const ORDER = [
  '#/data',
  '#/visualize/chart-type',
  '#/visualize/refine',
  '#/visualize/annotate',
  '#/visualize/layout',
  '#/publish',
];

function hashIs(hash: string): RegExp {
  return new RegExp(`${hash.replace(/[/]/g, '\\/')}$`);
}

test('steps: Proceed walks Data, the four tabs and Publish in order', async ({ page }) => {
  await openEditor(page, ORDER[0]);
  await expect(backButton(page)).toHaveCount(0);
  for (const hash of ORDER.slice(1)) {
    await proceed(page);
    await expect(page).toHaveURL(hashIs(hash));
  }
  await expect(proceedButton(page)).toHaveCount(0);
  await expect(backButton(page)).toBeVisible();
});

test('steps: Back walks the order in reverse and browser back undoes a Proceed', async ({
  page,
}) => {
  await openEditor(page, ORDER[ORDER.length - 1]);
  for (const hash of ORDER.slice(0, -1).reverse()) {
    await back(page);
    await expect(page).toHaveURL(hashIs(hash));
  }
  await expect(backButton(page)).toHaveCount(0);
  await proceed(page);
  await expect(page).toHaveURL(hashIs(ORDER[1]));
  await page.goBack();
  await expect(page).toHaveURL(hashIs(ORDER[0]));
});
