import type { FilterCondition, FilterOp } from '@openstudio/core/recipe/types';
import { expect, vi } from 'vitest';
import type { Locator } from 'vitest/browser';
import { page } from 'vitest/browser';
import { drag, fileTransfer } from './drag';
import { goToStep, type Studio } from './visualize-step';

export { goToStep, type Studio };

/** Finds a Select trigger, whose accessible name ends with its label. */
export function select(scope: Pick<Studio, 'getByRole'>, label: string) {
  return scope.getByRole('button', { name: new RegExp(`(^|\\s)${literal(label)}$`) });
}

/** Chooses an exact option from a labeled Select and waits for its listbox to close. */
export async function choose(
  studio: Studio,
  label: string,
  option: string,
  scope: Pick<Studio, 'getByRole'> = studio,
) {
  await select(scope, label).click();
  const listbox = studio.getByRole('listbox');
  await listbox.getByRole('option', { name: option, exact: true }).click();
  await expect.element(listbox).not.toBeInTheDocument();
}

/** `text` with every regular-expression metacharacter escaped, to match it literally. */
function literal(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The column's header button, "<column> column, <format label>. Open column menu". */
export function columnButton(scope: Pick<Studio, 'getByRole'>, column: string) {
  return scope.getByRole('button', {
    name: new RegExp(`^${literal(column)} column, .+\\. Open column menu$`),
  });
}

/**
 * Reads `column` as `type` from its column menu: the header button, then `type` in the menu's
 * "Read as" group. Waits for the menu to close.
 */
export async function readAs(studio: Studio, column: string, type: 'Text' | 'Number' | 'Date') {
  await columnButton(studio.getByRole('region', { name: 'Data editor' }), column).click();
  const menu = studio.getByRole('menu');
  await menu
    .getByRole('group', { name: 'Read as', exact: true })
    .getByRole('menuitem', { name: type, exact: true })
    .click();
  await expect.element(menu).not.toBeInTheDocument();
}

/** Open the chart's published CSV through the Download menu and wait for the focus handoff. */
export async function openPublishedData(studio: Studio) {
  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'Download', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Published data as CSV', exact: true }).click();
  await expect
    .element(studio.getByRole('group', { name: 'Published data', exact: true }))
    .toHaveFocus();
}

/** Opens the Data import dialog through its toolbar button. */
export async function openImport(studio: Studio) {
  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'Import data', exact: true }).click();
  return studio.getByRole('dialog', { name: 'Start with your data' });
}

/** Drop a CSV into the open import dialog. A file sets the full text in one change, avoiding
 * Chromium editing thousands of individual lines during a locator fill. */
export async function importCsvFile(
  dialog: Locator,
  csv: string,
  name: string,
  action: 'Replace data' | 'Create new chart' = 'Create new chart',
) {
  if (action === 'Create new chart') {
    await select(dialog, 'Import action').click();
    await page.getByRole('option', { name: 'Start a new chart', exact: true }).click();
  }
  await drag(
    dialog.getByRole('button', { name: 'Choose a local file', exact: true }),
    'drop',
    fileTransfer(new File([csv], name, { type: 'text/csv' })),
  );
  await expect
    .element(dialog.getByRole('textbox', { name: 'Or paste data', exact: true }))
    .toHaveValue(csv);
  const submit = dialog.getByRole('button', { name: action, exact: true });
  await expect.element(submit).toBeEnabled();
  await submit.click();
  await expect.element(dialog).not.toBeInTheDocument();
}

/** Pastes data and submits it, optionally mapping replacement columns. */
export async function importData(
  studio: Studio,
  contents: string,
  mapping?: Record<string, string>,
) {
  const dialog = await openImport(studio);
  if (!mapping) await choose(studio, 'Import action', 'Start a new chart', dialog);
  await dialog.getByRole('textbox', { name: 'Or paste data', exact: true }).fill(contents);
  if (mapping) {
    await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
    for (const [field, column] of Object.entries(mapping)) {
      await choose(
        studio,
        field,
        column,
        dialog.getByRole('group', { name: 'Match replacement columns' }),
      );
    }
  }
  await dialog
    .getByRole('button', { name: mapping ? 'Replace data' : 'Create new chart', exact: true })
    .click();
  await expect.element(dialog).not.toBeInTheDocument();
}

/**
 * Pastes delimited data as a new chart, then presses Undo on the first suggestion it opens on,
 * leaving the table, for tests about the Data step on a table.
 */
export async function importTable(studio: Studio, contents: string) {
  await importData(studio, contents);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription(/^Change chart type to /);
  await undo.click();
  await expect.element(undo).toBeDisabled();
}

/** Opens Source or Prepared data and waits for the selected radio. */
export async function showData(studio: Studio, name: 'Source data' | 'Prepared data') {
  await goToStep(studio, 'Data');
  const group = studio.getByRole('radiogroup', { name: 'Data view' });
  await group.getByText(name, { exact: true }).click();
  await expect.element(group.getByRole('radio', { name })).toBeChecked();
}

/** The Prepared data grid. */
export function preparedGrid(studio: Studio) {
  return studio.getByRole('grid', { name: 'Prepared data', exact: true });
}

/** The Prepared data grid's column headers, in order. */
export function preparedColumns(studio: Studio): string[] {
  return preparedGrid(studio)
    .getByRole('columnheader')
    .elements()
    .map((header) => header.textContent ?? '');
}

/** The Prepared data grid's rendered body rows, each as its cells' text joined by spaces. */
export function preparedRows(studio: Studio): string[] {
  return preparedGrid(studio)
    .getByRole('row')
    .elements()
    .slice(1)
    .map((row) =>
      Array.from(row.querySelectorAll('[role="rowheader"], [role="gridcell"]'), (cell) =>
        (cell.textContent ?? '').trim(),
      ).join(' '),
    );
}

/** Finds the chart surface when the preview is visible. */
export function preview(studio: Studio) {
  return studio.getByRole('region', { name: 'Chart preview' });
}

/** Opens a named Visualize tab in an already expanded inspector. */
export async function goToTab(
  studio: Studio,
  name: 'Chart type' | 'Refine' | 'Annotate' | 'Layout',
) {
  await goToStep(studio, 'Visualize');
  const tab = studio.getByRole('tab', { name, exact: true });
  if (tab.query()?.getAttribute('aria-selected') !== 'true') await tab.click();
  await expect.element(tab).toHaveAttribute('aria-selected', 'true');
}

/** Expands an inspector section when it is closed. */
export async function openSection(studio: Studio, name: RegExp) {
  const section = studio.getByRole('heading').getByRole('button', { name });
  if ((await section.findElement()).getAttribute('aria-expanded') === 'false')
    await section.click();
  await expect.element(section).toHaveAttribute('aria-expanded', 'true');
}

/**
 * Reads the file handed to the browser download link, without writing it to disk.
 *
 * @param name - The exact file name, or a pattern when the name follows the chart's title.
 */
export async function downloadText(action: () => Promise<void>, name: string | RegExp) {
  let file: Promise<string> | undefined;
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const matches = typeof name === 'string' ? this.download === name : name.test(this.download);
    if (matches) file = fetch(this.href).then((response) => response.text());
  });
  try {
    await action();
    await expect.poll(() => file, { message: `Expected a download named ${name}` }).toBeDefined();
    return (await file) ?? '';
  } finally {
    click.mockRestore();
  }
}

/** Opens a document menu action by its button name. */
export async function documentAction(
  studio: Studio,
  name: 'View JSON' | 'Download project' | 'Back to all charts',
) {
  await studio
    .getByRole('banner')
    .getByRole('button', { name: /, document menu$/ })
    .click();
  await studio.getByRole('dialog').getByRole('button', { name, exact: true }).click();
}

/** Downloads the current document from its menu and parses the file shown to the user. */
export async function downloadProject(studio: Studio) {
  return JSON.parse(
    await downloadText(() => documentAction(studio, 'Download project'), /\.studio\.json$/),
  );
}

/** Source observations for Mean preparation, including one missing value. */
export const SUMMARY_ROWS =
  'region,year,value\nNorth,2024,10\nNorth,2025,\nSouth,2024,20\nSouth,2025,40';

/** Finds the open Recipe panel. */
export function recipe(studio: Studio) {
  return studio
    .getByRole('complementary', { name: 'Recipe and samples' })
    .getByRole('group', { name: /^Recipe/ });
}

/** Finds the Recipe panel’s Apply preparation button. */
export function applyButton(studio: Studio) {
  return recipe(studio).getByRole('button', { name: 'Apply preparation', exact: true });
}

/** Checks the named grouping field in the Recipe panel. */
export async function groupBy(studio: Studio, field: string) {
  const group = recipe(studio).getByRole('group', { name: 'Group by' });
  await group.getByText(field, { exact: true }).click();
  await expect.element(group.getByRole('checkbox', { name: field, exact: true })).toBeChecked();
}

/** Selects a summary and applies it to the named grouping field. */
export async function summarize(studio: Studio, op: string, group: string, field?: string) {
  await choose(studio, 'Summary', op, recipe(studio));
  if (field) await choose(studio, 'Summarize field', field, recipe(studio));
  await groupBy(studio, group);
  await applyButton(studio).click();
}

/** Each comparison as the filter dialog's "Comparison" select names it. */
const COMPARISONS: Record<FilterOp, string> = {
  equals: 'is',
  notEquals: 'is not',
  gt: 'is greater than',
  gte: 'is at least',
  lt: 'is less than',
  lte: 'is at most',
  oneOf: 'is one of',
  isEmpty: 'is empty',
  isNotEmpty: 'is not empty',
};

/** The most conditions one filter holds, which bounds the clean-up of prefilled ones. */
const MAX_CONDITIONS = 10;

/** Fills the group "Condition N" of the filter dialog with `condition`, values as typed. */
async function fillCondition(studio: Studio, group: Locator, condition: FilterCondition) {
  await choose(studio, 'Column', condition.column, group);
  await choose(studio, 'Comparison', COMPARISONS[condition.op], group);
  if ('value' in condition)
    await group.getByRole('textbox', { name: 'Value', exact: true }).fill(condition.value);
  if (condition.op === 'oneOf')
    await group
      .getByRole('textbox', { name: 'Values', exact: true })
      .fill(condition.values.join('\n'));
}

/**
 * Filters the rows through the table bar's "Filter rows" dialog: fills "Condition 1" onward with
 * `conditions` (adding groups with "Add condition" and removing prefilled extras with "Remove
 * condition"), picks "All conditions" or "Any condition" when there are two or more, and presses
 * "Apply filter". Values are typed as given, so pass them in the column's format ("1.234,5").
 * @throws When the dialog does not close, as after a refusal it shows on its error line.
 */
export async function filterRows(
  studio: Studio,
  conditions: readonly FilterCondition[],
  match: 'all' | 'any' = 'all',
) {
  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'Filter rows', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Filter rows' });
  const condition = (n: number) =>
    dialog.getByRole('group', { name: `Condition ${n}`, exact: true });
  await expect.element(condition(1)).toBeVisible();
  for (const [index, wanted] of conditions.entries()) {
    if (!condition(index + 1).query())
      await dialog.getByRole('button', { name: 'Add condition', exact: true }).click();
    await fillCondition(studio, condition(index + 1), wanted);
  }
  const extra = condition(conditions.length + 1);
  for (let removed = 0; extra.query() && removed < MAX_CONDITIONS; removed++)
    await extra.getByRole('button', { name: 'Remove condition', exact: true }).click();
  await expect.element(extra).not.toBeInTheDocument();
  if (conditions.length > 1) {
    const option = match === 'all' ? 'All conditions' : 'Any condition';
    const group = dialog.getByRole('radiogroup', { name: 'Match' });
    await group.getByText(option, { exact: true }).click();
    await expect.element(group.getByRole('radio', { name: option })).toBeChecked();
  }
  await dialog.getByRole('button', { name: 'Apply filter', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
}
