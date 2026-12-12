/** Opens the document menu to download the chart's project file. */

import { expect, type Locator, type Page } from '@playwright/test';
import { downloadOf, textOf } from './fixtures';

/** The document menu's open panel: the dialog that holds the "Name" field. */
export function documentMenu(page: Page): Locator {
  return page
    .getByRole('dialog')
    .filter({ has: page.getByRole('textbox', { name: 'Name', exact: true }) });
}

/** The document menu's trigger in the top bar, named "<title>, document menu". */
export function documentMenuTrigger(page: Page): Locator {
  return page.getByRole('banner').getByRole('button', { name: /, document menu$/ });
}

/** Opens the document menu unless it is open, and returns its panel. */
async function openDocumentMenu(page: Page): Promise<Locator> {
  const menu = documentMenu(page);
  if (!(await menu.isVisible())) await documentMenuTrigger(page).click();
  await expect(menu).toBeVisible();
  return menu;
}

/** Presses the document menu's "Download project" and returns the parsed project file. */
export async function downloadProject(page: Page): Promise<Record<string, any>> {
  const menu = await openDocumentMenu(page);
  const download = await downloadOf(page, () =>
    menu.getByRole('button', { name: 'Download project', exact: true }).click(),
  );
  return JSON.parse(await textOf(download));
}
