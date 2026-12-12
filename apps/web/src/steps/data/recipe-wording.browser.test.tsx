/**
 * What the Data step says about recipe steps: a filter that keeps no rows, the same words for a
 * filter's undo label and its recipe list item, the broken mark for several columns, and a sort
 * added once a summary exists.
 */

import { prepareProject, type StudioProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { after } from '@openstudio/core/test/fixtures/broken-recipe';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { csvParse } from 'd3-dsv';
import { expect, test } from 'vitest';
import {
  choose,
  downloadProject,
  filterRows,
  goToStep,
  importData,
  importTable,
  summarize,
} from '../../test/data-step';
import { notification, recipeStep, sortBy } from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';

const RATES = 'Region;Rate\nNorth;1.234,5\nSouth;\nWest;2.000';

function undoButton(studio: Awaited<ReturnType<typeof renderStudio>>) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

test('a filter that keeps no rows says so on the dialog and changes nothing', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, RATES);
  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'Filter rows', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Filter rows' });
  const condition = dialog.getByRole('group', { name: 'Condition 1', exact: true });
  await choose(studio, 'Column', 'Rate', condition);
  await choose(studio, 'Comparison', 'is at least', condition);
  await condition.getByRole('textbox', { name: 'Value', exact: true }).fill('9.999.999');
  await dialog.getByRole('button', { name: 'Apply filter', exact: true }).click();

  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('No rows match this filter. Change a condition or match any condition.', {
      normalizeWhitespace: true,
    });
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect((await downloadProject(studio)).recipe).toEqual([]);
});

test('a decimal-comma value reads the same in the undo label and the recipe list', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, RATES);
  await filterRows(studio, [{ column: 'Rate', op: 'gte', value: '1.234,5' }]);

  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Filter rows: Rate ≥ 1.234,5');
  await expect.element(recipeStep(studio, 'Filtered: Rate ≥ 1.234,5')).toBeVisible();
});

test('a filter on empty values reads "is not empty" in the undo label and the recipe list', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, RATES);
  await filterRows(studio, [{ column: 'Rate', op: 'notEquals', value: '' }]);

  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Filter rows: Rate is not empty');
  await expect.element(recipeStep(studio, 'Filtered: Rate is not empty')).toBeVisible();
});

/** A wide table stacked into company and revenue, as an author's stack step leaves it. */
function stackedCompanies(): StudioProject {
  const wide = 'year,Apple,Microsoft,Alphabet\n2019,260,126,162\n2020,274,143,183';
  const stack: RecipeStep = {
    id: 'companies',
    owner: 'data',
    kind: 'stack',
    columns: ['Apple', 'Microsoft', 'Alphabet'],
    key: 'company',
    value: 'revenue',
  };
  return after(
    prepareProject(pastedProject(dataTable(csvParse(wide))), [stack]),
    'chartType.choose',
    { type: 'line', assignment: { labels: ['year'], values: ['revenue'], groupBy: ['company'] } },
  );
}

test('a broken mark names several missing columns in one list with a plural verb', async () => {
  const studio = await renderStudio({ hash: '#/data', project: stackedCompanies() });
  await importData(studio, 'year,Other\n2021,1', {});
  await expect.element(notification(studio).getByText(/recipe step is broken/)).toBeVisible();

  await expect
    .element(recipeStep(studio, 'Stacked 3 columns into company / revenue'))
    .toMatchTextContent('Broken: Apple, Microsoft and Alphabet are missing');
});

test('sorting from the column menu after a summary adds the sort before the summary', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, 'region,year,value\nNorth,2025,10\nSouth,2024,5\nNorth,2024,7');
  await summarize(studio, 'Sum', 'region', 'value');
  await expect.element(recipeStep(studio, 'Summarized: sum of value by region')).toBeVisible();

  await sortBy(studio, 'year', 'Smallest first');
  expect((await downloadProject(studio)).recipe.map((step: RecipeStep) => step.kind)).toEqual([
    'sort',
    'summarize',
  ]);
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Sort by year, smallest first');
});
