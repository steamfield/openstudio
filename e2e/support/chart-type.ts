import type { Page } from '@playwright/test';
import { choose } from './fixtures';
import { inspector } from './sheet';
import { goToTab } from './steps';

/**
 * The Chart type tab's suggestions. The helper goes to Visualize, Chart type
 * first.
 */

const SUGGESTIONS = 'Suggested for your data';

/** Presses the suggestion titled `title`, or the first suggestion when omitted. */
export async function pickSuggestion(page: Page, title?: string): Promise<void> {
  await goToTab(page, 'Chart type');
  const tiles = inspector(page)
    .getByRole('grid', { name: SUGGESTIONS, exact: true })
    .getByRole('row', title === undefined ? {} : { name: title, exact: true });
  await tiles.first().click();
}

/**
 * Chooses a named gallery tile, outside the suggestion row.
 * @throws When the gallery tile is missing or cannot be chosen.
 */
export async function chooseChartType(page: Page, name: string): Promise<void> {
  await goToTab(page, 'Chart type');
  await inspector(page)
    .getByRole('grid', { name: /^(?!Suggested for your data$).+/ })
    .getByRole('row', { name, exact: true }).click();
}

/**
 * Assigns a column through the current type's labelled Columns picker.
 * @throws When the role or column is missing or the picker does not close.
 */
export async function setColumn(page: Page, role: string, column: string): Promise<void> {
  await goToTab(page, 'Chart type');
  await choose(inspector(page), role, column);
}
