import { expect, type Locator, type Page } from '@playwright/test';
import { downloadOf, textOf } from './fixtures';

/**
 * The top bar's document menu: rename, project download, the JSON dialog,
 * import, and the recovery-draft actions. Specs reach these only through here.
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
export function documentMenuTrigger(page: Page): Locator {
  return page.getByRole('banner').getByRole('button', { name: /, document menu$/ });
}

/** Opens the document menu unless it is open, and returns its panel. */
export async function openDocumentMenu(page: Page): Promise<Locator> {
  const menu = documentMenu(page);
  if (!(await menu.isVisible())) await documentMenuTrigger(page).click();
  await expect(menu).toBeVisible();
  return menu;
}

/** The document menu's "Name" field. */
export function documentNameField(menu: Locator): Locator {
  return menu.getByRole('textbox', { name: 'Name', exact: true });
}

/**
 * Presses the pointer on the document menu's trigger while the menu is open,
 * which closes it. The open popover is modal, so the page under it takes no
 * pointer events and a locator click on the trigger would wait forever.
 */
export async function pressDocumentMenuTrigger(page: Page): Promise<void> {
  const bounds = await documentMenuTrigger(page).boundingBox();
  if (!bounds) throw new Error('The document menu trigger is not on screen.');
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
}

/**
 * Opens the document menu, fills "Name" with `name`, and presses the menu's
 * trigger, which closes the menu and commits the name. Specs assert the
 * resulting title themselves.
 */
export async function renameDocument(page: Page, name: string): Promise<void> {
  const menu = await openDocumentMenu(page);
  await documentNameField(menu).fill(name);
  await pressDocumentMenuTrigger(page);
  await expect(menu).toBeHidden();
}

/** Presses the document menu's "Download project" and returns the parsed project file. */
export async function downloadProject(page: Page): Promise<Record<string, any>> {
  const download = await downloadOf(page, () => pressMenuButton(page, 'Download project'));
  return JSON.parse(await textOf(download));
}

/** Presses the document menu's "View JSON" and returns dialog "Portable JSON document". */
export async function openJsonDocument(page: Page): Promise<Locator> {
  await pressMenuButton(page, 'View JSON');
  const dialog = page.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

/**
 * Opens the JSON dialog, replaces "JSON spec" with `json` when given, presses
 * "Apply document" and waits for the dialog to close.
 */
export async function applyJsonDocument(page: Page, json?: string): Promise<void> {
  const dialog = await openJsonDocument(page);
  if (json !== undefined)
    await dialog.getByRole('textbox', { name: 'JSON spec', exact: true }).fill(json);
  await dialog.getByRole('button', { name: 'Apply document', exact: true }).click();
  await expect(dialog).toBeHidden();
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

/** Presses the document menu's "Import project" and returns dialog "Start with your data". */
export async function openImportFromMenu(page: Page): Promise<Locator> {
  await pressMenuButton(page, 'Import project');
  const dialog = page.getByRole('dialog', { name: 'Start with your data', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}
