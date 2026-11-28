import { expect, type Locator, type Page } from '@playwright/test';
import { downloadOf, textOf } from './fixtures';

/**
 * The top bar's document menu: project download and the recovery-draft
 * actions. Specs reach these only through here.
 */

const RECOVERY_DOWNLOAD =
  /^Download (recovery draft|original draft \(unsaved recovery\)|recovered draft \d+)$/;

/** The document menu's open panel: the dialog that holds the "Name" field. */
function documentMenu(page: Page): Locator {
  return page
    .getByRole('dialog')
    .filter({ has: page.getByRole('textbox', { name: 'Name', exact: true }) });
}

/** Opens the document menu and presses its button named `name`. */
async function pressMenuButton(page: Page, name: string | RegExp): Promise<void> {
  const menu = await openDocumentMenu(page);
  await menu.getByRole('button', { name, exact: typeof name === 'string' }).last().click();
}

/** The document menu's trigger in the top bar, named "<title>, document menu". */
function documentMenuTrigger(page: Page): Locator {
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
  const download = await downloadOf(page, () => pressMenuButton(page, 'Download project'));
  return JSON.parse(await textOf(download));
}

/** Presses the document menu's (last) recovery-draft download and returns the file's text. */
export async function downloadRecoveryDraft(page: Page): Promise<string> {
  const download = await downloadOf(page, () => pressMenuButton(page, RECOVERY_DOWNLOAD));
  return textOf(download);
}

/** Presses the document menu's "Reopen draft". */
export async function reopenDraft(page: Page): Promise<void> {
  await pressMenuButton(page, 'Reopen draft');
}
