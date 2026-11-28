import type { Page } from '@playwright/test';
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
    .getByRole('group', { name: SUGGESTIONS, exact: true })
    .getByRole('button', title === undefined ? {} : { name: title, exact: true });
  await tiles.first().click();
}
