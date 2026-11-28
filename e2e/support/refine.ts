import type { Locator, Page } from '@playwright/test';
import { escapeRegExp } from './fixtures';
import { inspector } from './sheet';
import { goToTab, openSection } from './steps';

/**
 * The series colors in chart Refine's "Colors" section. The async helpers go to
 * Visualize, Refine and open "Colors" first; `seriesColor` only locates.
 */

/** The hex textbox of `series`'s color field. */
export function seriesColor(page: Page, series: string): Locator {
  return inspector(page).getByRole('textbox', { name: `Color for ${series}`, exact: true });
}

/** Opens `series`'s color picker from its swatch and returns the picker's dialog. */
export async function openSeriesColorPicker(page: Page, series: string): Promise<Locator> {
  await goToTab(page, 'Refine');
  await openSection(inspector(page), 'Colors');
  await inspector(page)
    .getByRole('button', { name: new RegExp(`^Color for ${escapeRegExp(series)}, #`) })
    .click();
  const picker = page.getByRole('dialog', { name: `Color for ${series}`, exact: true });
  await picker.waitFor();
  return picker;
}

/** Closes the open color picker with Escape and waits for it to go, which commits its color. */
export async function closeColorPicker(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
}
