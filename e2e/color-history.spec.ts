import { expect, type Page, test } from '@playwright/test';
import { throttle } from './support/fixtures';
import { closeColorPicker, openSeriesColorPicker, seriesColor } from './support/refine';
import { inspector } from './support/sheet';
import { openEditor } from './support/shell';
import { goToTab, openSection } from './support/steps';

async function openSeriesControls(page: Page) {
  await goToTab(page, 'Refine');
  await openSection(inspector(page), 'Colors');
  return seriesColor(page, 'Amazon');
}

test('a color-picker interaction creates one undoable edit', async ({ page }, info) => {
  await throttle(page, info);
  await openEditor(page);
  const undo = page.getByRole('button', { name: 'Undo', exact: true, includeHidden: true });
  const redo = page.getByRole('button', { name: 'Redo', exact: true, includeHidden: true });
  await expect(undo).toBeDisabled();
  let hex = await openSeriesControls(page);
  const original = await hex.inputValue();

  // Dragging in the picker previews colors without committing any of them.
  const picker = await openSeriesColorPicker(page, 'Amazon');
  const area = picker.getByRole('slider', { name: 'Saturation and brightness' }).first();
  await area.focus();
  for (let step = 0; step < 3; step++) {
    await page.keyboard.press('ArrowRight');
    await expect(undo).toBeDisabled();
  }
  await closeColorPicker(page);
  await expect(undo).toBeEnabled();
  const changed = await hex.inputValue();
  expect(changed).not.toBe(original);

  // Reopening and closing the picker without a change adds no history entry.
  await openSeriesColorPicker(page, 'Amazon');
  await closeColorPicker(page);
  await undo.click();
  await expect(undo).toBeDisabled();
  await expect(redo).toBeEnabled();
  hex = await openSeriesControls(page);
  await expect(hex).toHaveValue(original);

  await redo.click();
  await expect(redo).toBeDisabled();
  hex = await openSeriesControls(page);
  await expect(hex).toHaveValue(changed);
});
