/**
 * Broken recipe steps, the phase 4 gate check (it needs 4/b's stack runner, 4/c's recipe list and
 * `recipe.removeStep`, and 4/d's replace path): a replace that drops a column only a step reads
 * keeps the chart's last good rows and marks the step, a reload keeps both, and remapping or
 * removing the step prepares the chart again.
 */

import { prepareProject, type StudioProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { after, brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { csvParse } from 'd3-dsv';
import { expect, test } from 'vitest';
import {
  choose,
  downloadProject,
  goToStep,
  importData,
  openImport,
  select,
} from '../../test/data-step';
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
  const stacked = prepareProject(pastedProject(dataTable(csvParse(wide))), [companies]);
  const assignment = { labels: ['year'], values: ['revenue'], groupBy: ['company'] };
  return after(stacked, 'chartType.choose', { type: 'line', assignment });
}

/** `[year, company, revenue]` for each prepared row, in order. */
function series(project: StudioProject): unknown[][] {
  return project.spec.data.map(({ year, company, revenue }) => [year, company, revenue]);
}

test('a replace that drops a stacked column keeps the last good rows until the step is remapped', async () => {
  const studio = await renderStudio({ hash: '#/data', project: stackedLines() });
  const figure = studio.getByRole('figure', { name: 'Current chart' });
  await expect.element(figure).toBeVisible();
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
  await expect.element(figure).not.toBeInTheDocument();
  const consequence = notification(studio).getByText(
    'The new data has no Apple column. 1 recipe step is broken: remap or remove it.',
    { exact: true },
  );
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(consequence).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.element(consequence).toBeVisible();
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
  await expect.element(figure).toBeVisible();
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
  const base = pastedProject(
    dataTable([
      { year: '2019', Apple: '10', Cost: '4' },
      { year: '2020', Apple: '20', Cost: '6' },
    ]),
  );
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
    .element(
      recipeStep(studio, 'Derived: Margin = Apple + Cost').getByText('Broken: Apple is missing', {
        exact: true,
      }),
    )
    .toBeVisible();
  expect((await downloadProject(studio)).spec.data).toEqual(
    before.spec.data.map(({ Apple: _missing, ...row }: Record<string, unknown>) => row),
  );
});

test('a saved derive step lists multiple taken output names', async () => {
  const base = pastedProject(dataTable([{ value: '2' }]));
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
  const project = after(
    {
      ...prepared,
      source: prepared.source.map((row) => ({ ...row, Margin: null, Cost: null })),
      sourceFields: { ...prepared.sourceFields, Margin: { type: 'text' }, Cost: { type: 'text' } },
    },
    'document.rename',
    { title: 'Taken outputs' },
  );
  // Reopen a saved file whose source now collides with derive outputs.
  const studio = await renderStudio({ hash: '#/', project });
  await studio.getByRole('link', { name: 'Taken outputs', exact: true }).click();
  await goToStep(studio, 'Data');
  await expect
    .element(recipeStep(studio, 'Derived: running sum of value; running mean of value'))
    .toMatchTextContent('Broken: Margin and Cost are now source columns');
  await expect.element(studio.getByRole('button', { name: 'Apply preparation' })).toBeEnabled();
});

test('a taken derive output remains marked when replacement also drops an input', async () => {
  const base = pastedProject(
    dataTable([
      { year: '2019', Apple: '10', Cost: '4' },
      { year: '2020', Apple: '20', Cost: '6' },
    ]),
  );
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
  const project = after(
    {
      ...line,
      source: line.source.map((row) => ({ ...row, Margin: null })),
      sourceFields: { ...line.sourceFields, Margin: { type: 'text' } },
    },
    'document.rename',
    { title: 'Taken margin' },
  );
  // Reopen a saved file whose source now collides with a derive output.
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

test('a Data draft applies beside a held broken derive and its reader', async () => {
  const base = pastedProject(
    dataTable([
      { Region: 'West', Rate: '10', Cost: '2' },
      { Region: 'East', Rate: '20', Cost: '4' },
    ]),
  );
  const steps: RecipeStep[] = [
    {
      id: 'margin',
      owner: 'data',
      kind: 'derive',
      transform: { calculate: { op: '-', field: 'Rate', field2: 'Cost' }, as: 'Margin' },
    },
    {
      id: 'running',
      owner: 'data',
      kind: 'derive',
      transform: { window: [{ op: 'cumsum', field: 'Margin', as: 'Run' }], sort: [] },
    },
  ];
  const prepared = prepareProject(base, steps);
  const project = after(prepared, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Region'], values: ['Rate'] },
  });
  const studio = await renderStudio({ hash: '#/data', project });
  await importData(studio, 'Region,Rate\nWest,10\nEast,20', {});
  await choose(studio, 'Filter field', 'Region');
  await choose(studio, 'Keep value', 'West');
  const apply = studio.getByRole('button', { name: 'Apply preparation', exact: true });
  await expect.element(apply).toBeEnabled();
  await apply.click();
  await expect.element(recipeStep(studio, 'Filtered: Region = West')).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Filter to Region West');
  const saved = await downloadProject(studio);
  expect(saved.recipe).toEqual([
    {
      id: expect.any(String),
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'Region', op: 'equals', value: 'West' }],
    },
    ...steps,
  ]);
  expect(saved.spec.data).toEqual(project.spec.data.map(({ Cost: _missing, ...row }) => row));
});

test('a reopened filter accepts a replacement column that restores its missing input', async () => {
  const studio = await renderStudio({ hash: '#/data', project: brokenFilterChart() });
  const dialog = await openImport(studio);
  await dialog
    .getByRole('textbox', { name: 'Or paste data' })
    .fill('year,Area,value\n2024,West,120\n2025,East,140\n2026,West,180');
  await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
  const review = dialog.getByRole('list', { name: 'Replacement preview' });
  await expect.element(review.getByText('Filter needs Region.', { exact: true })).toBeVisible();
  expect(
    review
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual([
    'Ignored incoming columns: Area.',
    'Filter needs Region.',
    'The chart will keep showing the previous data until you fix the recipe.',
  ]);
  await choose(
    studio,
    'Region',
    'Area',
    dialog.getByRole('group', { name: 'Match replacement columns' }),
  );
  await expect.element(dialog.getByText('Use Area for Region', { exact: true })).toBeVisible();
  await expect
    .element(review.getByText('Filter needs Region.', { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(review.getByText('The chart can show these rows.', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Replace data', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Replace data');
  const restored = await downloadProject(studio);
  expect(restored.sourceColumns?.map(({ key }: { key: string }) => key)).toEqual([
    'year',
    'value',
    'Region',
  ]);
  expect(
    restored.spec.data.map(({ year, Region, value }: Record<string, unknown>) => [
      year,
      Region,
      value,
    ]),
  ).toEqual([
    ['2024', 'West', 120],
    ['2026', 'West', 180],
  ]);
  await expect.element(recipeStep(studio, FILTER_LABEL)).not.toMatchTextContent('Broken');
});

test('a reopened filter stays broken when the replacement leaves its missing input unmatched', async () => {
  const project = brokenFilterChart();
  const studio = await renderStudio({ hash: '#/data', project });
  const dialog = await openImport(studio);
  await dialog
    .getByRole('textbox', { name: 'Or paste data' })
    .fill('year,Area,value\n2024,West,120\n2025,East,140\n2026,West,180');
  await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
  const columns = dialog.getByRole('group', { name: 'Match replacement columns' });
  await expect.element(select(columns, 'Region')).toHaveTextContent('Choose replacement column');
  await expect.element(columns.getByRole('listitem')).not.toBeInTheDocument();
  await dialog.getByRole('button', { name: 'Replace data', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(
      notification(studio).getByText(
        'The new data has no Region column. 1 recipe step is broken: remap or remove it.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(recipeStep(studio, FILTER_LABEL))
    .toMatchTextContent('Broken: Region is missing');
  const replaced = await downloadProject(studio);
  expect(replaced.source.map(({ _rowId: _id, ...row }: Record<string, unknown>) => row)).toEqual([
    { year: '2024', value: 120 },
    { year: '2025', value: 140 },
    { year: '2026', value: 180 },
  ]);
  expect(replaced.recipe).toEqual(project.recipe);
  expect(replaced.spec.data).toEqual(
    project.spec.data.map(({ Region: _gone, ...row }: Record<string, unknown>) => row),
  );
});

test('assigning the Region heading to value clears the suggested filter repair', async () => {
  const studio = await renderStudio({ hash: '#/data', project: brokenFilterChart() });
  const dialog = await openImport(studio);
  await dialog.getByRole('textbox', { name: 'Or paste data' }).fill('year,Region\n2024,7\n2025,8');
  await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
  const fields = dialog.getByRole('group', { name: 'Match replacement columns' });
  await expect
    .element(fields.getByRole('button', { name: 'Region Region', exact: true }))
    .toBeVisible();
  await choose(studio, 'value', 'Region', fields);
  await expect
    .element(fields.getByRole('button', { name: 'Choose replacement column Region', exact: true }))
    .toBeVisible();
  await expect.element(fields.getByText('Use Region for value', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Replace data', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(recipeStep(studio, FILTER_LABEL))
    .toMatchTextContent('Broken: Region is missing');
});

test('Review stack on Data focuses the problem and offers the stack editor beside it', async () => {
  const studio = await renderStudio({ hash: '#/data', project: stackedLines() });
  await importData(studio, 'year,Microsoft,Alphabet\n2021,168,257', {});
  await studio.getByRole('button', { name: 'Review stack', exact: true }).click();
  const step = recipeStep(studio, STACK_LABEL);
  await expect.element(step.getByText('Broken: Apple is missing')).toHaveFocus();
  expect(getComputedStyle(step.getByText('Broken: Apple is missing').element()).outlineStyle).toBe(
    'solid',
  );
  const edit = step.getByRole('button', { name: 'Edit stack', exact: true });
  await expect.element(edit).toBeVisible();
  await edit.click();
  const dialog = studio.getByRole('dialog', { name: 'Stack columns into series' });
  await dialog.getByRole('button', { name: 'Stack columns', exact: true }).click();
  await expect
    .element(recipeStep(studio, 'Stacked 2 columns into company / revenue'))
    .toBeVisible();
  await expect.element(studio.getByText('Showing previous data')).not.toBeInTheDocument();
});

test('a broken Columns stack links to its Values control and stays managed there', async () => {
  const wide = 'year,Apple,Microsoft,Alphabet\n2019,260,126,162\n2020,274,143,183';
  const table = pastedProject(dataTable(csvParse(wide)));
  const project = after(table, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['year'], values: companies.columns },
  });
  const studio = await renderStudio({ hash: '#/data', project });
  await importData(studio, 'year,Microsoft,Alphabet\n2021,168,257', {});
  await studio.getByRole('button', { name: 'Review stack', exact: true }).click();
  const step = recipeStep(studio, 'Stacked 3 columns into Series / Value');
  await expect.element(step.getByText('Broken: Apple is missing')).toHaveFocus();
  await expect.element(step.getByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
  const edit = step.getByRole('button', { name: 'Edit in Columns' });
  await expect.element(edit).toBeVisible();
  await edit.click();
  await studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /Values$/ })
    .click();
  await expect
    .element(
      studio.getByRole('listbox', { name: 'Values' }).getByRole('option', { name: 'Microsoft' }),
    )
    .toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  const banner = studio.getByRole('region', { name: 'Notification' });
  const repair = studio.getByRole('tabpanel').getByRole('button', {
    name: 'Use Microsoft and Alphabet without Apple',
    exact: true,
  });
  expect([banner.element().textContent, repair.query()?.textContent]).toEqual([
    'Showing previous dataStack needs Apple. Repair the recipe before using these rows.Review stack',
    'Use Microsoft and Alphabet without Apple',
  ]);
  await repair.click();
  await expect.element(banner).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Show Microsoft and Alphabet as values');
  const picture = studio.getByRole('region', { name: 'Chart preview' }).getByRole('img');
  await expect.element(picture.getByText('2021', { exact: true })).toBeVisible();
  await expect.element(picture.getByText('2019', { exact: true })).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(banner.getByText('Showing previous data', { exact: true })).toBeVisible();
});

test('a broken stack preview explains the missing column without a step ID', async () => {
  const studio = await renderStudio({ hash: '#/data', project: stackedLines() });
  const dialog = await openImport(studio);
  await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
  await dialog
    .getByRole('textbox', { name: 'Or paste data' })
    .fill('year,Microsoft,Alphabet\n2021,168,257');
  await expect.element(dialog.getByText('Replacement preview', { exact: true })).toBeVisible();
  expect(
    dialog
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual([
    'Removed columns: Apple.',
    'Stack needs Apple.',
    'The chart will keep showing the previous data until you fix the recipe.',
  ]);
});
