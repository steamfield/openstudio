/**
 * Browser helpers for the phase 4 recipe controls: the recipe list (4/c), stacking (4/b), sorting
 * from the column menu (4/c), and the header-row and swap controls (4/d). Each drives the control
 * the way an author does and waits for its dialog or menu to close. The filter control's helper,
 * `filterRows`, is in `data-step.ts`.
 */

import { expect } from 'vitest';
import type { Locator } from 'vitest/browser';
import { columnButton, goToStep, recipe, type Studio } from './data-step';

/** The region the editor shows its one notice in. */
export function notification(studio: Studio): Locator {
  return studio.getByRole('region', { name: 'Notification', exact: true });
}

/**
 * The recipe list, a `list` named "Recipe steps" in the Recipe section, with one `listitem` per
 * step in recipe order. Each item shows the step's label (`stepLabel`), "Managed in Columns" for a
 * step owned by Columns, "Broken: Apple and Meta are missing" for a broken step, and the buttons
 * "Move up", "Move down" and "Remove" (none of them for a Columns step), each named with the
 * step's label: `Remove “Filtered: year ≥ 2019”`, `Move “Filtered: year ≥ 2019” up`.
 */
export function recipeSteps(studio: Studio): Locator {
  return recipe(studio).getByRole('list', { name: 'Recipe steps', exact: true });
}

/** The recipe list's item for the step labelled `label`. */
export function recipeStep(studio: Studio, label: string): Locator {
  return recipeSteps(studio).getByRole('listitem').filter({ hasText: label });
}

/**
 * Removes the step labelled `label` with its `Remove “<label>”` button and waits for it to leave the list.
 * @throws When the step or its button is not there.
 */
export async function removeStep(studio: Studio, label: string): Promise<void> {
  const step = recipeStep(studio, label);
  await step.getByRole('button', { name: `Remove “${label}”`, exact: true }).click();
  await expect.element(step).not.toBeInTheDocument();
}

/**
 * Moves the step labelled `label` one place with its `Move “<label>” up` or `down` button.
 * @throws When the step or its button is not there.
 */
export async function moveStep(studio: Studio, label: string, way: 'up' | 'down'): Promise<void> {
  const name = `Move “${label}” ${way}`;
  await recipeStep(studio, label).getByRole('button', { name, exact: true }).click();
}

/**
 * Stacks `columns` into `key` and `value` through the table bar's "Stack columns into series"
 * dialog: ticks each column in the group "Columns to stack" (unticking any other that is
 * ticked, since the dialog opens prefilled when it edits the Data step's stack), fills "Name
 * column" and "Value column", and presses "Stack columns".
 * @throws When the dialog does not close, as after a refusal it shows on its error line.
 */
export async function stackColumns(
  studio: Studio,
  columns: readonly string[],
  key: string,
  value: string,
): Promise<void> {
  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'Stack columns into series', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Stack columns into series' });
  const group = dialog.getByRole('group', { name: 'Columns to stack', exact: true });
  await expect.element(group).toBeVisible();
  // The ui Checkbox is a label around a hidden input, so the label's text is the column name.
  for (const box of group.getByRole('checkbox').elements()) {
    const name = box.closest('label')?.textContent ?? '';
    const ticked = (box as HTMLInputElement).checked;
    if (ticked !== columns.includes(name)) await group.getByText(name, { exact: true }).click();
  }
  await dialog.getByRole('textbox', { name: 'Name column', exact: true }).fill(key);
  await dialog.getByRole('textbox', { name: 'Value column', exact: true }).fill(value);
  await dialog.getByRole('button', { name: 'Stack columns', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
}

/**
 * Sorts by `column` from its column menu: the header button, then "Smallest first" or "Largest
 * first" in the menu's "Sort" group. Waits for the menu to close.
 */
export async function sortBy(
  studio: Studio,
  column: string,
  order: 'Smallest first' | 'Largest first',
): Promise<void> {
  await columnButton(studio.getByRole('region', { name: 'Data editor' }), column).click();
  const menu = studio.getByRole('menu');
  await menu
    .getByRole('group', { name: 'Sort', exact: true })
    .getByRole('menuitem', { name: order, exact: true })
    .click();
  await expect.element(menu).not.toBeInTheDocument();
}

/** The table bar's "First row is header" switch. */
export function headerRowSwitch(studio: Studio): Locator {
  return studio.getByRole('switch', { name: 'First row is header', exact: true });
}

/**
 * Turns "First row is header" `on` or off and waits for the switch to show it; a refusal leaves
 * the switch as it was and fails the wait.
 */
export async function setHeaderRow(studio: Studio, on: boolean): Promise<void> {
  await goToStep(studio, 'Data');
  const toggle = headerRowSwitch(studio);
  const checked = (toggle.element() as HTMLInputElement).checked;
  if (checked !== on) await studio.getByText('First row is header', { exact: true }).click();
  if (on) await expect.element(toggle).toBeChecked();
  else await expect.element(toggle).not.toBeChecked();
}

/** Presses the table bar's "Swap rows and columns" button. */
export async function swapRowsAndColumns(studio: Studio): Promise<void> {
  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'Swap rows and columns', exact: true }).click();
}
