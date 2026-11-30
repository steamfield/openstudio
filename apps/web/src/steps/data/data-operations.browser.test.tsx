/** Named undo and recipe ownership through the Data editor and its dialogs. */

import { newProject, prepareProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { expect, test } from 'vitest';
import {
  applyButton,
  choose,
  columnButton,
  documentAction,
  downloadProject,
  filterRows,
  goToStep,
  groupBy,
  importData,
  readAs,
  recipe,
  select,
  showData,
  summarize,
} from '../../test/data-step';
import { editCell, expectCell } from '../../test/grid';
import { renderStudio } from '../../test/studio';

const start = newProject({
  type: 'table',
  columns: [{ key: 'region' }, { key: 'value' }],
  data: [
    { region: 'North', value: 10 },
    { region: 'South', value: 20 },
  ],
});
const northFilter = {
  id: 'north',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'region', op: 'equals', value: 'North' }],
} satisfies RecipeStep;

test('applying a filter leaves a named undo step', async () => {
  const studio = await renderStudio({ hash: '#/data', project: start });
  await filterRows(studio, [{ column: 'region', op: 'equals', value: 'North' }]);

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Filter rows: region = North');
  await undo.click();
  await expect
    .element(studio.getByRole('button', { name: 'Redo', exact: true }))
    .toHaveAccessibleDescription('Filter rows: region = North');
});

test('a recipe managed entirely in Columns has no removal control in Data', async () => {
  const project = prepareProject(start, [{ ...northFilter, owner: 'columns' }]);
  const studio = await renderStudio({ hash: '#/data', project });
  const panel = recipe(studio);
  await expect
    .element(panel.getByText('Filter · Managed in Columns', { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: /remove|clear|restore/i }))
    .not.toBeInTheDocument();
});

test('grid edits and type corrections each leave a named undo step', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'region,Year,value\nNorth,2024-01-01,10\nSouth,unknown,20');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await editCell(studio, 'Year', 2, '2025-01-01');
  await expect.element(undo).toHaveAccessibleDescription('Edit Year, row 2');

  await readAs(studio, 'Year', 'Date');
  await expectCell(studio, 'Year', 2, '2025-01-01');
  await expect.element(undo).toHaveAccessibleDescription('Read Year as date');
  await undo.click();
  await expect.element(columnButton(studio, 'Year')).toHaveAccessibleName(/^Year column, Text\b/);
  await expectCell(studio, 'Year', 2, '2025-01-01');
  await undo.click();
  await expectCell(studio, 'Year', 2, 'unknown');
});

test('the grid refuses invalid interval bounds on a filtered-out source row', async () => {
  const source = newProject({
    ...start.spec,
    fields: { value: { type: 'number', interval: { lower: 'lower', upper: 'upper' } } },
    data: [
      { region: 'North', value: 10, lower: 9, upper: 11 },
      { region: 'South', value: 20, lower: 19, upper: 21 },
    ],
  });
  const project = prepareProject(source, [northFilter]);
  const studio = await renderStudio({ hash: '#/data', project });
  await editCell(studio, 'lower', 2, '22');
  const message =
    'Row 2 must supply finite interval bounds with lower <= upper, or missing values.';
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect.element(notice.getByText(message, { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await goToStep(studio, 'Visualize');
  await goToStep(studio, 'Data');
  await expectCell(studio, 'lower', 2, '19');
});

test('applying a filter and summary together can be undone in one step', async () => {
  const studio = await renderStudio({ hash: '#/data', project: start });
  const panel = recipe(studio);
  await choose(studio, 'Filter field', 'region', panel);
  await choose(studio, 'Keep value', 'North', panel);
  await choose(studio, 'Summary', 'Sum', panel);
  await groupBy(studio, 'region');
  await applyButton(studio).click();
  await showData(studio, 'Prepared data');
  const rows = studio.getByRole('table').getByRole('row');
  await expect.element(rows.last()).toHaveAccessibleName('North 10');
  await expect.poll(() => rows.elements().length).toBe(2);

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Apply preparation');
  await undo.click();
  await expect.element(select(panel, 'Filter field')).toHaveTextContent('All rows');
  await expect.element(select(panel, 'Summary')).toHaveTextContent('Keep individual observations');
  await expect.poll(() => rows.elements().length).toBe(3);
  await expect.element(rows.nth(1)).toHaveAccessibleName('North 10');
  await expect.element(rows.nth(2)).toHaveAccessibleName('South 20');
});

test('changing one preparation step names that step in Undo', async () => {
  const studio = await renderStudio({ hash: '#/data', project: start });
  const panel = recipe(studio);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await choose(studio, 'Filter field', 'region', panel);
  await choose(studio, 'Keep value', 'North', panel);
  await applyButton(studio).click();
  await summarize(studio, 'Sum', 'region', 'value');
  await expect.element(undo).toHaveAccessibleDescription('Summarize: sum of value by region');

  await choose(studio, 'Filter field', 'All rows', panel);
  await applyButton(studio).click();
  await expect.element(undo).toHaveAccessibleDescription('Remove the filter');
  await expect.element(select(panel, 'Summary')).toHaveTextContent('Sum');
  await choose(studio, 'Summary', 'Keep individual observations', panel);
  await applyButton(studio).click();
  await expect.element(undo).toHaveAccessibleDescription('Remove the summary');
});

test('a summary and then its downstream filter can change', async () => {
  const source = [
    { region: 'North', year: '2024', value: 10 },
    { region: 'North', year: '2025', value: 20 },
    { region: 'South', year: '2024', value: 30 },
    { region: 'South', year: '2025', value: 40 },
  ];
  // A table, since a bar of value by region refuses the in-between rows (two years per region)
  // that changing the summary before its filter now passes through.
  const chart = newProject({
    type: 'table',
    data: source,
    columns: [{ key: 'region' }, { key: 'year' }, { key: 'value' }],
  });
  const project = prepareProject(chart, [
    {
      id: 'total',
      owner: 'data',
      kind: 'summarize',
      op: 'sum',
      groupby: ['region'],
      field: 'value',
    },
    northFilter,
  ]);
  const studio = await renderStudio({ hash: '#/data', project });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await showData(studio, 'Prepared data');
  const rows = studio.getByRole('table').getByRole('row');
  await expect.element(rows.last()).toHaveAccessibleName('North 30');

  await groupBy(studio, 'year');
  await applyButton(studio).click();
  await expect.element(undo).toHaveAccessibleDescription('Summarize: sum of value by region, year');
  await expect.poll(() => rows.elements().length).toBe(3);
  await expect.element(rows.nth(1)).toHaveAccessibleName('North 2024 10');
  await expect.element(rows.nth(2)).toHaveAccessibleName('North 2025 20');

  await filterRows(studio, [{ column: 'year', op: 'equals', value: '2024' }]);
  await expect.element(undo).toHaveAccessibleDescription('Filter rows: year = 2024');
  await showData(studio, 'Prepared data');
  await expect.element(rows.nth(1)).toHaveAccessibleName('North 2024 10');
  await expect.element(rows.nth(2)).toHaveAccessibleName('South 2024 30');
  await expect.poll(() => rows.elements().length).toBe(3);
  const saved = await downloadProject(studio);
  expect(saved.recipe.map(({ id }: RecipeStep) => id)).toEqual(['total', 'north']);
});

test('replacing mapped data keeps the title and names the undo step', async () => {
  const title = 'Regional totals';
  const project = newProject({ ...start.spec, chrome: { title } });
  const studio = await renderStudio({ hash: '#/data', project });
  await importData(studio, 'area,amount\nWest,30\nEast,40', {
    region: 'area',
    value: 'amount',
  });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Replace data');
  await expect
    .element(studio.getByRole('button', { name: `${title}, document menu`, exact: true }))
    .toBeVisible();
  const cells = [
    ['region', 1],
    ['value', 1],
    ['region', 2],
    ['value', 2],
  ] as const;
  for (const [index, value] of ['West', '30', 'East', '40'].entries())
    await expectCell(studio, cells[index][0], cells[index][1], value);
  await undo.click();
  for (const [index, value] of ['North', '10', 'South', '20'].entries())
    await expectCell(studio, cells[index][0], cells[index][1], value);
});

test('JSON refuses changed prepared rows and lets an appearance edit be undone', async () => {
  const project = prepareProject(start, [northFilter]);
  const studio = await renderStudio({ hash: '#/data', project });
  await documentAction(studio, 'View JSON');
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document' });
  const editor = dialog.getByRole('textbox', { name: 'JSON spec' });
  const apply = dialog.getByRole('button', { name: 'Apply document' });
  const changedRows = JSON.stringify(start.spec);
  await editor.fill(changedRows);
  await apply.click();
  await expect.element(dialog.getByText(/^This JSON changes prepared rows\./)).toBeVisible();
  await expect.element(editor).toHaveValue(changedRows);

  await editor.fill(JSON.stringify({ ...project.spec, chrome: { title: 'North region' } }));
  await apply.click();
  await expect.element(dialog).not.toBeInTheDocument();
  const title = studio.getByRole('button', { name: 'North region, document menu', exact: true });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(title).toBeVisible();
  await expect.element(undo).toHaveAccessibleDescription('Edit the JSON');
  await undo.click();
  await expect.element(title).not.toBeInTheDocument();
});

test('JSON starts a new document on Data when the rows change without a recipe', async () => {
  const studio = await renderStudio({ project: start });
  await documentAction(studio, 'View JSON');
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document' });
  await dialog
    .getByRole('textbox', { name: 'JSON spec' })
    .fill(JSON.stringify({ ...start.spec, data: [{ region: 'East', value: 30 }] }));
  await dialog.getByRole('button', { name: 'Apply document' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('link', { name: 'Data', exact: true }))
    .toHaveAttribute('aria-current', 'step');
  await expectCell(studio, 'region', 1, 'East');
  await expectCell(studio, 'value', 1, '30');
});
