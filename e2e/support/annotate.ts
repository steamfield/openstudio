import { expect, type Locator, type Page } from '@playwright/test';
import { inspector } from './sheet';
import { goToTab, openSection } from './steps';

/** The Annotate tab's annotation list. */

/** The list items of the "Annotations" section, one per annotation. */
export function annotations(page: Page): Locator {
  return inspector(page)
    .getByRole('list', { name: 'Annotations', exact: true })
    .getByRole('listitem');
}

/** Presses "Remove annotation <index>" (1-based) and waits for the list to shrink. */
export async function removeAnnotation(page: Page, index: number): Promise<void> {
  await goToTab(page, 'Annotate');
  await openSection(inspector(page), 'Annotations');
  const before = await annotations(page).count();
  await inspector(page)
    .getByRole('button', { name: `Remove annotation ${index}`, exact: true })
    .click();
  await expect(annotations(page)).toHaveCount(before - 1);
}
