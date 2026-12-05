/**
 * Broken recipe steps, the phase 4 gate check (it needs 4/b's stack runner, 4/c's recipe list and
 * `recipe.removeStep`, and 4/d's replace path): a replace that drops a column only a step reads
 * keeps the chart's last good rows and marks the step, a reload keeps both, and remapping or
 * removing the step prepares the chart again.
 */

import { importDelimited } from '@openstudio/core/document';
import { tableProject } from '@openstudio/core/new-chart';
import { prepareProject, type StudioProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { after, brokenFilterChart, counter } from '@openstudio/core/test/fixtures/broken-recipe';
import { expect, test } from 'vitest';
import { downloadProject, goToStep, importData } from '../../test/data-step';
import { editCell } from '../../test/grid';
import { notification, recipeStep, removeStep, stackColumns } from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';

const companies = {
  id: 'companies',
  owner: 'data',
  kind: 'stack',
  columns: ['Apple', 'Microsoft', 'Alphabet'],
  key: 'company',
  value: 'revenue',
} satisfies RecipeStep;
const STACK_LABEL = 'Stacked 3 columns into company / revenue';

/** A pasted wide table, stacked into company and revenue, drawn as Lines of revenue by company. */
function stackedLines(): StudioProject {
  const wide = 'year,Apple,Microsoft,Alphabet\n2019,260,126,162\n2020,274,143,183';
  const stacked = prepareProject(tableProject(importDelimited(wide, counter())), [companies]);
  const assignment = { labels: ['year'], values: ['revenue'], groupBy: ['company'] };
  return after(stacked, 'chartType.choose', { type: 'line', assignment });
}

/** `[year, company, revenue]` for each prepared row, in order. */
function series(project: StudioProject): unknown[][] {
  return project.spec.data.map(({ year, company, revenue }) => [year, company, revenue]);
}

test('a replace that drops a stacked column keeps the last good rows until the step is remapped', async () => {
  const studio = await renderStudio({ hash: '#/data', project: stackedLines() });
  const before = await downloadProject(studio);

  await importData(studio, 'year,Microsoft,Alphabet\n2021,168,257', {});
  await expect
    .element(
      notification(studio).getByText(
        'The new data has no Apple column. 1 recipe step is broken: remap or remove it.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(recipeStep(studio, STACK_LABEL))
    .toMatchTextContent('Broken: Apple is missing');
  const replaced = await downloadProject(studio);
  expect(replaced.spec.data).toEqual(before.spec.data);
  // The recipe's row count follows the rows the chart keeps, not the recipe run on the new data.
  await expect
    .element(
      studio.getByText(`1 source rows, ${before.spec.data.length} prepared rows`, { exact: true }),
    )
    .toBeVisible();
  expect(replaced.source.map(({ _rowId: _id, ...row }: Record<string, unknown>) => row)).toEqual([
    { year: '2021', Microsoft: 168, Alphabet: 257 },
  ]);

  await stackColumns(studio, ['Microsoft', 'Alphabet'], 'company', 'revenue');
  const remapped = recipeStep(studio, 'Stacked 2 columns into company / revenue');
  await expect.element(remapped).toBeVisible();
  await expect.element(remapped).not.toMatchTextContent('Broken');
  expect(series(await downloadProject(studio))).toEqual([
    ['2021', 'Microsoft', 168],
    ['2021', 'Alphabet', 257],
  ]);
});

test('a replace whose headers all match replays the recipe with no broken step', async () => {
  const studio = await renderStudio({ hash: '#/data', project: stackedLines() });
  await importData(studio, 'year,Apple,Microsoft,Alphabet\n2021,365,168,257', {});
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Replace data');
  const step = recipeStep(studio, STACK_LABEL);
  await expect.element(step).toBeVisible();
  await expect.element(step).not.toMatchTextContent('Broken');
  expect(series(await downloadProject(studio))).toEqual([
    ['2021', 'Apple', 365],
    ['2021', 'Microsoft', 168],
    ['2021', 'Alphabet', 257],
  ]);
});

const FILTER_LABEL = 'Filtered: Region = West';

test('a chart saved with a broken step reopens with its last good rows, and a cell edit leaves them', async () => {
  const project = brokenFilterChart();
  // The source no longer has Region, so the kept rows leave it out.
  const kept = project.spec.data.map(({ Region: _gone, ...row }: Record<string, unknown>) => row);
  const studio = await renderStudio({ hash: '#/', project });
  const link = studio.getByRole('link', { name: 'Western sales', exact: true });
  await expect.element(link).toBeVisible();
  await expect
    .element(studio.getByText("This chart's file is damaged and cannot be opened here."))
    .not.toBeInTheDocument();
  await link.click();
  await goToStep(studio, 'Data');
  await expect
    .element(recipeStep(studio, FILTER_LABEL))
    .toMatchTextContent('Broken: Region is missing');
  expect((await downloadProject(studio)).spec.data).toEqual(kept);

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await editCell(studio, 'value', 1, '9');
  await expect.element(undo).toHaveAccessibleDescription('Edit value, row 1');
  const edited = await downloadProject(studio);
  expect(edited.source.map(({ year, value }: Record<string, unknown>) => [year, value])).toEqual([
    ['2024', 9],
    ['2025', 8],
    ['2026', 9],
  ]);
  expect(edited.spec.data).toEqual(kept);

  await removeStep(studio, FILTER_LABEL);
  await expect.element(undo).toHaveAccessibleDescription(`Remove the step “${FILTER_LABEL}”`);
  const prepared = await downloadProject(studio);
  expect(
    prepared.spec.data.map(({ year, value }: Record<string, unknown>) => [year, value]),
  ).toEqual([
    ['2024', 9],
    ['2025', 8],
    ['2026', 9],
  ]);
});

test('replacing data that drops a derive input keeps the last good rows', async () => {
  const base = tableProject(importDelimited('year,Apple,Cost\n2019,10,4\n2020,20,6', counter()));
  const step: RecipeStep = {
    id: 'derive',
    owner: 'data',
    kind: 'derive',
    transform: { calculate: { op: '+', field: 'Apple', field2: 'Cost' }, as: 'Margin' },
  };
  const project = after(prepareProject(base, [step]), 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['year'], values: ['Cost'] },
  });
  const studio = await renderStudio({ hash: '#/data', project });
  const before = await downloadProject(studio);
  await importData(studio, 'year,Cost\n2021,8', {});
  await expect
    .element(
      notification(studio).getByText(
        'The new data has no Apple column. 1 recipe step is broken: remap or remove it.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(recipeStep(studio, 'Derived: Margin = Apple + Cost'))
    .toMatchTextContent('Broken: Apple is missing');
  expect((await downloadProject(studio)).spec.data).toEqual(
    before.spec.data.map(({ Apple: _missing, ...row }: Record<string, unknown>) => row),
  );
});

test('a saved derive step lists multiple taken output names', async () => {
  const base = tableProject(importDelimited('value\n2', counter()));
  const step: RecipeStep = {
    id: 'derive',
    owner: 'data',
    kind: 'derive',
    transform: {
      window: [
        { op: 'sum', field: 'value', as: 'Margin' },
        { op: 'mean', field: 'value', as: 'Cost' },
      ],
      sort: [],
    },
  };
  const prepared = prepareProject(base, [step]);
  const withColumns = after(
    after(prepared, 'data.addColumn', { name: 'Margin' }),
    'data.addColumn',
    { name: 'Cost' },
  );
  const project = after(withColumns, 'document.rename', { title: 'Taken outputs' });
  // Add column has no name input in the Data step; reopen the saved result from the library.
  const studio = await renderStudio({ hash: '#/', project });
  await studio.getByRole('link', { name: 'Taken outputs', exact: true }).click();
  await goToStep(studio, 'Data');
  await expect
    .element(recipeStep(studio, 'Derived: running sum of value; running mean of value'))
    .toMatchTextContent('Broken: Margin and Cost are now source columns');
  await expect.element(studio.getByRole('button', { name: 'Apply preparation' })).toBeEnabled();
});

test('a taken derive output remains marked when replacement also drops an input', async () => {
  const base = tableProject(importDelimited('year,Apple,Cost\n2019,10,4\n2020,20,6', counter()));
  const step: RecipeStep = {
    id: 'derive',
    owner: 'data',
    kind: 'derive',
    transform: { calculate: { op: '+', field: 'Apple', field2: 'Cost' }, as: 'Margin' },
  };
  const line = after(prepareProject(base, [step]), 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['year'], values: ['Cost'] },
  });
  const project = after(after(line, 'data.addColumn', { name: 'Margin' }), 'document.rename', {
    title: 'Taken margin',
  });
  // The Data step cannot name an added column; reopen the saved operation result.
  const studio = await renderStudio({ hash: '#/', project });
  await studio.getByRole('link', { name: 'Taken margin', exact: true }).click();
  await goToStep(studio, 'Data');
  const item = recipeStep(studio, 'Derived: Margin = Apple + Cost');
  await expect.element(item).toMatchTextContent('Broken: Margin is now a source column');
  await importData(studio, 'year,Cost,Margin\n2021,8,12', {});
  await expect
    .element(item)
    .toMatchTextContent('Broken: Apple is missing; Margin is now a source column');
});
