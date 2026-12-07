/** D6's dialog checkpoints are reached through the editor's real controls. */
import { expect, type Page } from '@playwright/test';
import type { DemoChapter } from '../../apps/site/src/demo/authoring';
import { SHAPE_ID, SHAPE_SCRIPT } from '../../apps/site/src/docs-demos/add-data/shape-your-data/shape-your-data';
import { seedChapter } from './docs-demos';

export async function seedShapeChapter(page: Page, chapter: DemoChapter): Promise<void> {
  // Use the shared default for the project and route, then open the transient dialog.
  await seedChapter(page, { id: SHAPE_ID, script: SHAPE_SCRIPT, pasted: {}, startModule: 'docs-demos/add-data/shape-your-data/shape-your-data-project' }, chapter);
  const ui = chapter.checkpoint.ui ?? {};
  if (ui.dialog !== 'open') return;
  await page.getByRole('button', { name: 'Filter rows', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Filter rows', exact: true });
  await expect(dialog).toBeVisible();
  for (const [name, value] of [['Column', ui.column], ['Comparison', ui.op === 'gte' ? 'is at least' : undefined]]) {
    if (!value) continue;
    await dialog.getByRole('button', { name: new RegExp(` ${name}$`) }).click();
    await page.getByRole('option', { name: value, exact: true }).click();
  }
  if (ui.value) await dialog.getByRole('textbox', { name: 'Value', exact: true }).fill(ui.value);
}
