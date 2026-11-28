import { expect, type Page, test } from '@playwright/test';
import { throttle } from './support/fixtures';
import { inspector, openEditor } from './support/shell';
import { goToTab, openSection } from './support/steps';

async function openSeriesControls(page: Page) {
  await goToTab(page, 'Refine');
  const panel = inspector(page);
  await openSection(panel, 'Series, labels & small multiples');
  return panel.getByLabel('Color for Amazon', { exact: true });
}

test('a native color-picker interaction creates one undoable edit', async ({ page }, info) => {
  await throttle(page, info);
  await openEditor(page);
  const undo = page.getByRole('button', { name: 'Undo', exact: true, includeHidden: true });
  const redo = page.getByRole('button', { name: 'Redo', exact: true, includeHidden: true });
  await expect(undo).toBeDisabled();
  let swatch = await openSeriesControls(page);
  const original = await swatch.inputValue();
  const finalColor = '#882244';
  await swatch.focus();
  for (const color of ['#1254a8', '#8452a1', finalColor]) {
    // Native pickers emit input repeatedly while dragging. Use the native
    // setter so React sees the same events instead of bypassing its value tracker.
    await swatch.evaluate((element, value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }, color);
    await expect(swatch).toHaveValue(color);
    await expect(undo).toBeDisabled();
  }
  await swatch.dispatchEvent('change');
  await expect(undo).toBeDisabled();
  await swatch.press('Tab');
  await expect(undo).toBeEnabled();
  await expect(swatch).toHaveValue(finalColor);
  // Reopening and leaving the same swatch must not add another history entry.
  await swatch.focus();
  await swatch.press('Tab');

  await undo.click();
  await expect(undo).toBeDisabled();
  await expect(redo).toBeEnabled();
  swatch = await openSeriesControls(page);
  await expect(swatch).toHaveValue(original);

  await redo.click();
  await expect(redo).toBeDisabled();
  swatch = await openSeriesControls(page);
  await expect(swatch).toHaveValue(finalColor);
});
