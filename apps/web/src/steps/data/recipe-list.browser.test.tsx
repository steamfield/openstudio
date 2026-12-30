/**
 * The recipe list and sorting from the column menu: steps listed in order with their labels,
 * removed and reordered with buttons that leave named undo steps, steps managed in Columns marked,
 * and "Summarize rows" still working under the list.
 */

import { newProject, prepareProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import {
  downloadProject,
  goToStep,
  importData,
  importTable,
  recipe,
  type Studio,
  summarize,
} from '../../test/data-step';
import { moveStep, recipeStep, recipeSteps, removeStep, sortBy } from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';

const REGIONS = 'region,year,value\nNorth,2024,10\nSouth,2024,5\nWest,2024,30\nNorth,2025,25';

const sales = newProject(
  tableSpec(
    [
      { id: 'a', region: 'North', year: 2024, value: 10 },
      { id: 'b', region: 'South', year: 2024, value: 20 },
      { id: 'c', region: 'North', year: 2025, value: 30 },
      { id: 'd', region: 'North', year: 2024, value: 40 },
    ],
    {
      rowKey: 'id',
      columns: [{ key: 'region' }, { key: 'year' }, { key: 'value' }],
      fields: { id: { type: 'text', role: 'identity' } },
    },
  ),
);

/** A Data filter on one column, whose label is "Filtered: <column> = <value>". */
function filterOn(id: string, column: string, value: string): RecipeStep {
  return {
    id,
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [{ column, op: 'equals', value }],
  };
}

const NORTH = 'Filtered: region = North';
const YEAR = 'Filtered: year = 2024';
const VALUE = 'Filtered: value = 40';
const threeFilters = prepareProject(sales, [
  filterOn('north', 'region', 'North'),
  filterOn('year', 'year', '2024'),
  filterOn('value', 'value', '40'),
]);

/** The visible text of each step in the recipe list, in order. */
function listedSteps(studio: Studio): string[] {
  return recipeSteps(studio)
    .getByRole('listitem')
    .elements()
    .map((item) => item.textContent ?? '');
}

/** Waits for the recipe list to show exactly `labels`, each at the start of its item, in order. */
async function expectListed(studio: Studio, labels: readonly string[]) {
  await expect
    .poll(() => listedSteps(studio).map((text) => labels.find((label) => text.startsWith(label))))
    .toEqual(labels);
}

/** The id of each prepared row, in plotted order. */
async function plottedIds(studio: Studio): Promise<unknown[]> {
  return (await downloadProject(studio)).spec.data.map((row: { id: unknown }) => row.id);
}

/** `[region, value]` of each prepared row of an imported table, in plotted order. */
async function plottedValues(studio: Studio): Promise<unknown[][]> {
  return (await downloadProject(studio)).spec.data.map(
    ({ region, value }: Record<string, unknown>) => [region, value],
  );
}

test('sorting smallest first from the column menu orders the rows and lists the step', async () => {
  const studio = await renderStudio();
  await importData(studio, REGIONS);
  await goToStep(studio, 'Data');
  await sortBy(studio, 'value', 'Smallest first');

  await expectListed(studio, ['Sorted: value, smallest first']);
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Sort by value, smallest first');
  expect(await plottedValues(studio)).toEqual([
    ['South', 5],
    ['North', 10],
    ['North', 25],
    ['West', 30],
  ]);
});

test('sorting largest first, then smallest first, leaves one sort step', async () => {
  const studio = await renderStudio();
  await importData(studio, REGIONS);
  await goToStep(studio, 'Data');
  await sortBy(studio, 'value', 'Largest first');
  await expectListed(studio, ['Sorted: value, largest first']);
  expect(await plottedValues(studio)).toEqual([
    ['West', 30],
    ['North', 25],
    ['North', 10],
    ['South', 5],
  ]);

  await sortBy(studio, 'region', 'Smallest first');
  await expectListed(studio, ['Sorted: region, smallest first']);
  expect((await downloadProject(studio)).recipe).toHaveLength(1);
});

test('with no steps the recipe says how steps are added, and a step replaces that help', async () => {
  const studio = await renderStudio({ hash: '#/data', project: sales });
  const help = recipe(studio).getByText(
    'Nothing has been changed. Stacking, filtering, sorting or deriving adds a step here that you can remove. The source rows are never changed.',
    { exact: true },
  );
  await expect.element(help).toBeVisible();

  await sortBy(studio, 'value', 'Largest first');
  await expectListed(studio, ['Sorted: value, largest first']);
  await expect.element(help).not.toBeInTheDocument();
});

test('the recipe lists each step in order with its label', async () => {
  const studio = await renderStudio({ hash: '#/data', project: threeFilters });
  await expectListed(studio, [NORTH, YEAR, VALUE]);
});

test('Remove drops the step, changes the rows and leaves a named undo step', async () => {
  const studio = await renderStudio({ hash: '#/data', project: threeFilters });
  await expectListed(studio, [NORTH, YEAR, VALUE]);
  expect(await plottedIds(studio)).toEqual(['d']);

  await removeStep(studio, VALUE);
  await expectListed(studio, [NORTH, YEAR]);
  expect(await plottedIds(studio)).toEqual(['a', 'd']);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription(`Remove the step “${VALUE}”`);

  await undo.click();
  await expectListed(studio, [NORTH, YEAR, VALUE]);
  expect(await plottedIds(studio)).toEqual(['d']);
});

test('Move up and Move down reorder the list and each leaves a named undo step', async () => {
  const studio = await renderStudio({ hash: '#/data', project: threeFilters });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expectListed(studio, [NORTH, YEAR, VALUE]);

  await moveStep(studio, VALUE, 'up');
  await expectListed(studio, [NORTH, VALUE, YEAR]);
  await expect.element(undo).toHaveAccessibleDescription(`Move “${VALUE}” up`);

  await moveStep(studio, NORTH, 'down');
  await expectListed(studio, [VALUE, NORTH, YEAR]);
  await expect.element(undo).toHaveAccessibleDescription(`Move “${NORTH}” down`);
  expect(await plottedIds(studio)).toEqual(['d']);

  await undo.click();
  await expectListed(studio, [NORTH, VALUE, YEAR]);
});

test('a step managed in Columns says so and has no Remove or Move buttons, unlike a Data step', async () => {
  const project = prepareProject(sales, [
    { ...filterOn('north', 'region', 'North'), owner: 'columns' },
    filterOn('year', 'year', '2024'),
  ]);
  const studio = await renderStudio({ hash: '#/data', project });
  await expectListed(studio, [NORTH, YEAR]);

  const managed = recipeStep(studio, NORTH);
  await expect.element(managed).toMatchTextContent('Managed in Columns');
  await expect.element(managed.getByRole('button')).not.toBeInTheDocument();

  const own = recipeStep(studio, YEAR);
  await expect.element(own).not.toMatchTextContent('Managed in Columns');
  await expect
    .element(own.getByRole('button', { name: `Remove “${YEAR}”`, exact: true }))
    .toBeVisible();
});

test('each step’s buttons are named with the step they act on', async () => {
  const studio = await renderStudio({ hash: '#/data', project: threeFilters });
  await expectListed(studio, [NORTH, YEAR, VALUE]);

  const names = recipeSteps(studio)
    .getByRole('button')
    .elements()
    .map((button) => button.getAttribute('aria-label'));
  expect(names).toEqual([
    `Move “${NORTH}” up`,
    `Move “${NORTH}” down`,
    `Remove “${NORTH}”`,
    `Move “${YEAR}” up`,
    `Move “${YEAR}” down`,
    `Remove “${YEAR}”`,
    `Move “${VALUE}” up`,
    `Move “${VALUE}” down`,
    `Remove “${VALUE}”`,
  ]);
});

test('Summarize rows still works under the list and its step is listed', async () => {
  const studio = await renderStudio();
  await importTable(studio, REGIONS);
  await goToStep(studio, 'Data');
  await summarize(studio, 'Sum', 'region', 'value');

  await expectListed(studio, ['Summarized: sum of value by region']);
  expect(await plottedValues(studio)).toEqual([
    ['North', 35],
    ['South', 5],
    ['West', 30],
  ]);
});

const thinning = 'Derived: thinned to 3 points';
const calculated = 'Derived: adjusted = value + 1';
/** Opens Data on five sales rows filtered to North, then thinned and given an adjusted column. */
async function thinnedNorthSales() {
  const thin: RecipeStep = {
    id: 'thin',
    owner: 'data',
    kind: 'derive',
    transform: { downsample: { x: 'year', y: 'value', points: 3 } },
  };
  const calculate: RecipeStep = {
    id: 'calculate',
    owner: 'data',
    kind: 'derive',
    transform: { calculate: { op: '+', field: 'value', value: 1 }, as: 'adjusted' },
  };
  const source = newProject({
    ...sales.spec,
    data: [...sales.source, { id: 'e', region: 'North', year: 2026, value: 50 }],
  });
  const project = prepareProject(source, [filterOn('north', 'region', 'North'), thin, calculate]);
  const studio = await renderStudio({ hash: '#/data', project });
  await expectListed(studio, [NORTH, thinning, calculated]);
  return studio;
}
const thinnedRows = [
  { id: 'a', region: 'North', year: 2024, value: 10, adjusted: 11 },
  { id: 'd', region: 'North', year: 2024, value: 40, adjusted: 41 },
  { id: 'e', region: 'North', year: 2026, value: 50, adjusted: 51 },
];
test('derive steps move only within the tail after the filter, keeping the prepared rows', async () => {
  const studio = await thinnedNorthSales();
  expect((await downloadProject(studio)).spec.data).toEqual(thinnedRows);
  await expect
    .element(recipeStep(studio, NORTH).getByRole('button', { name: `Move “${NORTH}” down` }))
    .toBeDisabled();
  await expect
    .element(recipeStep(studio, thinning).getByRole('button', { name: `Move “${thinning}” up` }))
    .toBeDisabled();
  await expect
    .element(recipeStep(studio, thinning).getByRole('button', { name: `Move “${thinning}” down` }))
    .toBeEnabled();
  await moveStep(studio, thinning, 'down');
  await expectListed(studio, [NORTH, calculated, thinning]);
  expect((await downloadProject(studio)).spec.data).toEqual(thinnedRows);
  await moveStep(studio, thinning, 'up');
  await expectListed(studio, [NORTH, thinning, calculated]);
  expect((await downloadProject(studio)).spec.data).toEqual(thinnedRows);
});
test('removing thinning and then the filter restores the source rows', async () => {
  const studio = await thinnedNorthSales();
  await expect
    .element(studio.getByText('5 source rows, 3 prepared rows', { exact: true }))
    .toBeVisible();
  await removeStep(studio, thinning);
  await expect
    .element(studio.getByText('5 source rows, 4 prepared rows', { exact: true }))
    .toBeVisible();
  await expectListed(studio, [NORTH, calculated]);
  expect((await downloadProject(studio)).spec.data).toEqual([
    { id: 'a', region: 'North', year: 2024, value: 10, adjusted: 11 },
    { id: 'c', region: 'North', year: 2025, value: 30, adjusted: 31 },
    { id: 'd', region: 'North', year: 2024, value: 40, adjusted: 41 },
    { id: 'e', region: 'North', year: 2026, value: 50, adjusted: 51 },
  ]);
  await removeStep(studio, NORTH);
  expect((await downloadProject(studio)).spec.data).toEqual([
    { id: 'a', region: 'North', year: 2024, value: 10, adjusted: 11 },
    { id: 'b', region: 'South', year: 2024, value: 20, adjusted: 21 },
    { id: 'c', region: 'North', year: 2025, value: 30, adjusted: 31 },
    { id: 'd', region: 'North', year: 2024, value: 40, adjusted: 41 },
    { id: 'e', region: 'North', year: 2026, value: 50, adjusted: 51 },
  ]);
  await expect
    .element(studio.getByText('5 source rows, 5 prepared rows', { exact: true }))
    .toBeVisible();
});

test('Data counts a single source and prepared row in both views', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'City,Trips\nLima,4');
  await expect.element(studio.getByText('1 row, 2 columns', { exact: true })).toBeVisible();
  await expect
    .element(studio.getByText('1 source row, 1 prepared row', { exact: true }))
    .toBeVisible();
  await studio
    .getByRole('radiogroup', { name: 'Data view' })
    .getByText('Prepared data', { exact: true })
    .click();
  await expect
    .element(
      studio.getByText('1 prepared row. Edit Source data to change values.', { exact: true }),
    )
    .toBeVisible();
});
