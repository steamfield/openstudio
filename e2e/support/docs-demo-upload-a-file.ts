/** D6's real workbook upload, including the lazy reader and the sheet-choice dialog. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page } from '@playwright/test';
import type { DemoChapter, DemoStep } from '../../apps/site/src/test/docs-demo-scripts';

const WORKBOOK_PATH = fileURLToPath(new URL('../../apps/site/src/docs-demos/add-data/upload-a-file/trips.xlsx', import.meta.url));

async function upload(page: Page) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a file', exact: true }).click();
  await (await chooser).setFiles(path.resolve(WORKBOOK_PATH));
  await expect(page.getByRole('dialog', { name: 'Which sheet?', exact: true })).toBeVisible();
}

export async function seedUploadFile(page: Page, chapter: DemoChapter) {
  await page.goto('./#/new');
  await expect(page.getByRole('group', { name: 'Paste a table or drop a file', exact: true })).toBeVisible();
  const ui = chapter.checkpoint.ui ?? {};
  if (ui.picker === 'open' || ui.step !== 'new') await upload(page);
  if (ui.step !== 'new') {
    await page.getByRole('radiogroup', { name: 'Sheet', exact: true }).getByText(ui.sheet ?? '2024', { exact: true }).click();
    await page.getByRole('button', { name: 'Import sheet', exact: true }).click();
    await expect(page.getByRole('grid', { name: 'Data editor', exact: true })).toBeVisible();
    if (ui.step === 'visualize') await page.getByRole('link', { name: 'Visualize', exact: true }).click();
  }
}

export async function performUploadFile(page: Page, step: DemoStep, _locator: Locator): Promise<boolean> {
  if (step.kind !== 'dropFile') return false;
  await upload(page);
  return true;
}
