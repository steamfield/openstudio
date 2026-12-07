/** W2's open import dialog is UI state, restored after the shared project seed. */
import type { Page } from '@playwright/test';
import { PASTE_TABLE_ID, PASTE_TABLE_SCRIPT, PASTE_TABLE_TSV } from '../../apps/site/src/docs-demos/add-data/paste-a-table/paste-a-table';
import type { DemoChapter } from '../../apps/site/src/test/docs-demo-scripts';
import { seedChapter } from './docs-demos';

export { PASTE_TABLE_ID, PASTE_TABLE_SCRIPT, PASTE_TABLE_TSV };
export const PASTE_TABLE_START_MODULE = 'docs-demos/add-data/paste-a-table/paste-a-table-project';
export async function seedPasteTable(page: Page, chapter: DemoChapter): Promise<void> {
  await seedChapter(page, { id: PASTE_TABLE_ID, script: PASTE_TABLE_SCRIPT, pasted: { sample: PASTE_TABLE_TSV }, startModule: PASTE_TABLE_START_MODULE }, chapter);
  const ui = chapter.checkpoint.ui ?? {};
  if (ui.dialog !== 'import') return;
  await page.getByRole('button', { name: 'Import data', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Start with your data', exact: true });
  if (ui.paste === 'sample') await dialog.getByRole('textbox', { name: 'Or paste data', exact: true }).fill(PASTE_TABLE_TSV);
  if (ui.mode === 'replace') {
    await dialog.getByRole('button', { name: 'Start a new chart Import action', exact: true }).click();
    await page.getByRole('option', { name: 'Replace data · keep this design', exact: true }).click();
  }
  if (ui.Trips === 'Rides') {
    await dialog.getByRole('button', { name: 'Choose replacement column Trips', exact: true }).click();
    await page.getByRole('option', { name: 'Rides', exact: true }).click();
  }
}
