/**
 * The "Filter rows" control through the real app: values typed in a column's format, filters on
 * hidden columns, editing one step, opening a saved single-equality filter, the Data step's own
 * view of filters it does not manage, a format change after a filter, and the phone layout.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { newProject, prepareProject, serializeProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable, tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import {
  choose,
  columnButton,
  downloadProject,
  filterRows,
  goToStep,
  importData,
  importTable,
  recipe,
  type Studio,
  select,
  summarize,
} from '../../test/data-step';
import { renderStudio } from '../../test/studio';

const REGIONS = 'region,year,value\nNorth,2024,10\nNorth,2025,30\nSouth,2024,20';

type Row = Record<string, unknown>;

/** The recipe in the downloaded project. */
async function savedRecipe(studio: Studio): Promise<RecipeStep[]> {
  return (await downloadProject(studio)).recipe;
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

/** Opens the table bar's "Filter rows" dialog without changing it. */
async function openFilterDialog(studio: Studio) {
  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'Filter rows', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Filter rows' });
  await expect
    .element(dialog.getByRole('group', { name: 'Condition 1', exact: true }))
    .toBeVisible();
  return dialog;
}

/** Chooses `item` in the named group of `column`'s menu and waits for the menu to close. */
async function chooseInMenu(studio: Studio, column: string, group: string, item: string) {
  await columnButton(studio.getByRole('region', { name: 'Data editor' }), column).click();
  const menu = studio.getByRole('menu');
  await menu
    .getByRole('group', { name: group, exact: true })
    .getByRole('menuitem', { name: item, exact: true })
    .click();
  await expect.element(menu).not.toBeInTheDocument();
}

/** Hides `column` from its menu and waits for the menu to close. */
async function hideColumn(studio: Studio, column: string) {
  await columnButton(studio.getByRole('region', { name: 'Data editor' }), column).click();
  const menu = studio.getByRole('menu');
  await menu.getByRole('menuitem', { name: /^Hide/ }).click();
  await expect.element(menu).not.toBeInTheDocument();
}

test('a value typed in the column’s format compares as the number it reads as', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Region;Rate\nNorth;1.234,5\nSouth;999,5\nWest;2.000');
  await filterRows(studio, [{ column: 'Rate', op: 'gte', value: '1.234,5' }]);

  const saved = await downloadProject(studio);
  const [north, , west] = saved.source;
  expect(saved.spec.data).toEqual([north, west]);
  expect(saved.spec.data.map((row: Row) => row.Rate)).toEqual([1234.5, 2000]);
  expect(saved.recipe).toEqual([
    expect.objectContaining({
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'Rate', op: 'gte', value: '1234.5' }],
    }),
  ]);
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Filter rows: Rate ≥ 1.234,5');
});

test('a filter on a hidden column still works and the column still does not ship', async () => {
  // A column the table shows cannot be hidden, so the table leaves Note out, as it would first.
  const imported = pastedProject(
    dataTable([
      { Region: 'North', Rate: '1', Note: 'a' },
      { Region: 'South', Rate: '2', Note: 'b' },
      { Region: 'West', Rate: '3', Note: 'a' },
    ]),
  );
  const spec = imported.spec as TableSpec;
  const project = {
    ...imported,
    spec: { ...spec, columns: spec.columns.filter(({ key }) => key !== 'Note') },
  };
  const studio = await renderStudio({ hash: '#/data', project });
  await hideColumn(studio, 'Note');
  await filterRows(studio, [{ column: 'Note', op: 'equals', value: 'a' }]);

  const saved = await downloadProject(studio);
  expect(saved.columns.Note.hidden).toBe(true);
  expect(saved.source.map((row: Row) => row.Note)).toEqual(['a', 'b', 'a']);
  expect(saved.spec.data).toEqual(
    [saved.source[0], saved.source[2]].map(({ Note: _note, ...row }: Row) => row),
  );
});

test('editing a condition updates the same step in one undo step', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, REGIONS);
  await filterRows(studio, [{ column: 'region', op: 'equals', value: 'North' }]);
  const [first] = await savedRecipe(studio);

  await filterRows(studio, [
    { column: 'region', op: 'equals', value: 'South' },
    { column: 'value', op: 'gte', value: '20' },
  ]);
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Filter rows: 2 conditions');
  const edited = await savedRecipe(studio);
  expect(edited).toEqual([
    {
      id: first.id,
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [
        { column: 'region', op: 'equals', value: 'South' },
        { column: 'value', op: 'gte', value: '20' },
      ],
    },
  ]);

  await undoButton(studio).click();
  expect(await savedRecipe(studio)).toEqual([first]);
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Filter rows: region = North');
});

test('a saved file with today’s single equality filter opens showing one condition', async () => {
  const start = newProject(
    tableSpec([
      { region: 'North', value: 10 },
      { region: 'South', value: 20 },
    ]),
  );
  const north = {
    id: 'v1-filter',
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [{ column: 'region', op: 'equals', value: 'North' }],
  } satisfies RecipeStep;
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, serializeProject(prepareProject(start, [north])));

  const dialog = await openFilterDialog(studio);
  const condition = dialog.getByRole('group', { name: 'Condition 1', exact: true });
  await expect.element(select(condition, 'Column')).toHaveTextContent('region');
  await expect.element(select(condition, 'Comparison')).toHaveTextContent('is');
  await expect
    .element(condition.getByRole('textbox', { name: 'Value', exact: true }))
    .toHaveValue('North');
  await expect
    .element(dialog.getByRole('group', { name: 'Condition 2', exact: true }))
    .not.toBeInTheDocument();
});

test('a greater-than filter is not the Data step’s filter, and a summary goes after it', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, REGIONS);
  const recipeSection = (meta: string) =>
    studio.getByRole('button', { name: `Recipe ${meta}`, exact: true });
  await expect.element(recipeSection('No steps')).toBeVisible();

  await filterRows(studio, [{ column: 'value', op: 'gt', value: '15' }]);
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Filter rows: value > 15');
  await expect.element(recipeSection('Filter')).toBeVisible();
  await expect.element(select(recipe(studio), 'Filter field')).toHaveTextContent('All rows');

  await summarize(studio, 'Sum', 'region', 'value');
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Summarize: sum of value by region');
  await expect.element(recipeSection('Filter, summary')).toBeVisible();
  const saved = await downloadProject(studio);
  expect(saved.recipe.map((step: RecipeStep) => [step.kind, step.owner])).toEqual([
    ['filter', 'data'],
    ['summarize', 'data'],
  ]);
  expect(saved.recipe[0].conditions).toEqual([{ column: 'value', op: 'gt', value: '15' }]);
  expect(saved.spec.data.map(({ region, value }: Row) => [region, value])).toEqual([
    ['North', 30],
    ['South', 20],
  ]);
});

test('changing the column’s format after a filter keeps the same rows and shows the value in the new format', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Region,Rate\nNorth,100\nSouth,600\nWest,900\nEast,400');
  await chooseInMenu(studio, 'Rate', 'Format', '1.234,5');
  await filterRows(studio, [{ column: 'Rate', op: 'gte', value: '500,5' }]);

  const before = await downloadProject(studio);
  expect(before.recipe[0].conditions).toEqual([{ column: 'Rate', op: 'gte', value: '500.5' }]);
  expect(before.spec.data.map((row: Row) => row.Region)).toEqual(['South', 'West']);
  const dialog = await openFilterDialog(studio);
  const value = dialog
    .getByRole('group', { name: 'Condition 1', exact: true })
    .getByRole('textbox', { name: 'Value', exact: true });
  await expect.element(value).toHaveValue('500,5');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();

  await chooseInMenu(studio, 'Rate', 'Format', '1,234.5');
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Read Rate as number, as 1,234.5');
  const after = await downloadProject(studio);
  expect(after.spec.data).toEqual(before.spec.data);
  expect(after.recipe).toEqual(before.recipe);
  const reopened = await openFilterDialog(studio);
  await expect
    .element(
      reopened
        .getByRole('group', { name: 'Condition 1', exact: true })
        .getByRole('textbox', { name: 'Value', exact: true }),
    )
    .toHaveValue('500.5');
});

test('typing a corrected filter value clears the refusal and Enter filters the rows', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, REGIONS);
  const dialog = await openFilterDialog(studio);
  await choose(studio, 'Column', 'value', dialog);
  const input = dialog.getByRole('textbox', { name: 'Value', exact: true });
  await input.fill('lots');
  await dialog.getByRole('button', { name: 'Apply filter' }).click();
  const error = dialog.getByRole('alert');
  await expect
    .element(error)
    .toHaveTextContent("“lots” isn't a number. value reads numbers like 1234.5.");
  await input.fill('20');
  await expect.element(error).not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Filter rows: value = 20');
  const saved = await downloadProject(studio);
  expect(saved.spec.data.map((row: Row) => [row.region, row.value])).toEqual([['South', 20]]);
});
