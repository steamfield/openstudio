import { expect, type Locator, type Page } from '@playwright/test';
import { inspector } from './shell';
import { goToTab } from './steps';

/**
 * Lane b. The Chart type tab: the gallery's groups and tiles, and the
 * suggestions above them. The async helpers go to Visualize, Chart type first;
 * {@link chartTypeTile} returns a locator and expects the tab to be open.
 */

const SUGGESTIONS = 'Suggested for your data';

/** Every gallery group: the tab's `role="group"`s other than the suggestions row. */
function galleryGroupLocator(page: Page): Locator {
  return inspector(page)
    .getByRole('group')
    .and(page.locator(`:not([aria-label="${SUGGESTIONS}"])`));
}

/** The gallery's group names, in order: each `role="group"`'s name. */
export async function galleryGroups(page: Page): Promise<string[]> {
  await goToTab(page, 'Chart type');
  const groups = galleryGroupLocator(page);
  await expect(groups.first()).toBeVisible();
  return groups.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute('aria-label') ?? ''),
  );
}

/** The gallery tile named `name`, such as "Bars" or "Scatter": a toggle button. */
export function chartTypeTile(page: Page, name: string): Locator {
  return galleryGroupLocator(page).getByRole('button', { name, exact: true });
}

/** Presses the tile named `name` and waits for it to be pressed. */
export async function pickChartType(page: Page, name: string): Promise<void> {
  await goToTab(page, 'Chart type');
  const tile = chartTypeTile(page, name);
  await tile.click();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
}

/** Presses the suggestion titled `title`, or the first suggestion when omitted. */
export async function pickSuggestion(page: Page, title?: string): Promise<void> {
  await goToTab(page, 'Chart type');
  const tiles = inspector(page)
    .getByRole('group', { name: SUGGESTIONS, exact: true })
    .getByRole('button', title === undefined ? {} : { name: title, exact: true });
  await tiles.first().click();
}
