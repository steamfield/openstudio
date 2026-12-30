import { newProject, prepareProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import {
  applyButton,
  choose,
  documentAction,
  downloadProject,
  downloadText,
  filterRows,
  goToTab,
  groupBy,
  importData,
  importTable,
  preparedColumns,
  preparedRows,
  preview,
  recipe,
  type Studio,
  SUMMARY_ROWS,
  select,
  showData,
  summarize,
} from '../../test/data-step';
import { recipeSteps } from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';
import { pressSample } from '../../test/visualize-step';

const REGIONS = 'region,year,value\nNorth,2024,10\nNorth,2025,30\nSouth,2024,20';
const SPARSE_TABLE = JSON.stringify(
  tableSpec(
    [
      { name: 'A', value: 0.2 },
      { value: 0.3, name: 'A', note: 'estimate' },
      { name: 'B', note: 'missing' },
    ],
    {
      fields: { value: { type: 'number', unit: '%', representation: 'proportion' } },
      columns: [{ key: 'name' }, { key: 'value', format: '.1%' }],
      pagination: true,
    },
  ),
);

async function expectPrepared(studio: Studio, ...rows: string[]) {
  const count = rows.length === 1 ? '1 prepared row' : `${rows.length} prepared rows`;
  await expect
    .element(studio.getByText(`${count}. Edit Source data to change values.`))
    .toBeVisible();
  await expect.poll(() => preparedRows(studio)).toEqual(rows);
}

async function filterTo(studio: Studio, value: string) {
  await filterRows(studio, [{ column: 'region', op: 'equals', value }]);
}

test('preparation applies the filter before the summary', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, `${REGIONS}\nNorth,2024,5`);
  await filterTo(studio, 'North');
  await showData(studio, 'Prepared data');
  await expectPrepared(studio, 'North 2024 10', 'North 2025 30', 'North 2024 5');
  await summarize(studio, 'Sum', 'year', 'value');
  await expectPrepared(studio, '2024 15', '2025 30');
});

test('Restore all source rows clears the applied filter and summary', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, REGIONS);
  await filterTo(studio, 'North');
  await summarize(studio, 'Sum', 'region', 'value');
  await showData(studio, 'Prepared data');
  await recipe(studio).getByRole('button', { name: 'Restore all source rows' }).click();
  await expectPrepared(studio, 'North 2024 10', 'North 2025 30', 'South 2024 20');
  expect((await downloadProject(studio)).recipe).toEqual([]);
});

test('Apply preparation waits for a grouping field', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, REGIONS);
  await choose(studio, 'Summary', 'Mean', recipe(studio));
  await expect.element(applyButton(studio)).toBeDisabled();
  await expect
    .element(recipe(studio).getByText('Choose at least one grouping field.'))
    .toBeVisible();
  await groupBy(studio, 'region');
  await expect.element(applyButton(studio)).toBeEnabled();
});

test('Download saves all source rows and only the plotted rows, as CSV or JSON', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, REGIONS);
  await filterTo(studio, 'South');
  await showData(studio, 'Source data');
  const [north2024, north2025, south2024] = (await downloadProject(studio)).source;
  const download = (item: string, file: string) =>
    downloadText(async () => {
      await studio.getByRole('button', { name: 'Download', exact: true }).click();
      await studio.getByRole('menuitem', { name: item }).click();
    }, file);

  expect(await download('Source data as CSV', 'source.csv')).toBe(
    [
      '_rowId,region,year,value',
      `${north2024._rowId},North,2024,10`,
      `${north2025._rowId},North,2025,30`,
      `${south2024._rowId},South,2024,20`,
    ].join('\n'),
  );
  expect(await download('Prepared data as CSV', 'prepared.csv')).toBe(
    `_rowId,region,year,value\n${south2024._rowId},South,2024,20`,
  );
  expect(JSON.parse(await download('Source data as JSON', 'source.json'))).toEqual([
    north2024,
    north2025,
    south2024,
  ]);
  expect(JSON.parse(await download('Prepared data as JSON', 'prepared.json'))).toEqual([south2024]);
});

async function openColumnsSummary(studio: Studio) {
  await importTable(studio, REGIONS);
  await summarize(studio, 'Count of rows', 'region');
  const project = await downloadProject(studio);
  project.recipe = [
    { ...project.recipe[0], owner: 'columns' },
    {
      id: 'count-filter',
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'Row count', op: 'equals', value: '2' }],
    },
  ];
  await importData(studio, JSON.stringify(project));
  await showData(studio, 'Prepared data');
}

test('an imported filter can show a Columns summary value', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openColumnsSummary(studio);
  await expectPrepared(studio, 'North 2');
  await expect.element(select(recipe(studio), 'Filter field')).toHaveTextContent('Row count');
  await expect.element(select(recipe(studio), 'Keep value')).toHaveTextContent('2');
});

test('clearing Data preparation preserves the summary managed in Columns', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openColumnsSummary(studio);
  await recipe(studio).getByRole('button', { name: 'Clear Data preparation' }).click();
  await expectPrepared(studio, 'North 2', 'South 1');
  await expect
    .element(studio.getByRole('button', { name: 'Recipe Managed in Columns', exact: true }))
    .toBeVisible();
});

test('a mean excludes missing measurements', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, SUMMARY_ROWS);
  await summarize(studio, 'Mean', 'region', 'value');
  await showData(studio, 'Prepared data');
  await expectPrepared(studio, 'North 10', 'South 30');
});

test('JSON apply and project reopen preserve the recipe and source rows', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, SUMMARY_ROWS);
  await summarize(studio, 'Mean', 'region', 'value');
  await showData(studio, 'Prepared data');

  await documentAction(studio, 'View JSON');
  const json = studio.getByRole('dialog', { name: 'Portable JSON document' });
  const editor = json.getByRole('textbox', { name: 'JSON spec' });
  const spec = JSON.parse(((await editor.findElement()) as HTMLTextAreaElement).value);
  const title = 'Regional mean';
  const renamed = studio.getByRole('button', { name: `${title}, document menu`, exact: true });
  await editor.fill(JSON.stringify({ ...spec, chrome: { ...spec.chrome, title } }));
  await json.getByRole('button', { name: 'Apply document' }).click();
  await expect.element(json).not.toBeInTheDocument();
  await expect.element(renamed).toBeVisible();

  const backup = await downloadProject(studio);
  expect(backup.source).toHaveLength(4);
  expect(backup.recipe).toEqual([expect.objectContaining({ kind: 'summarize', op: 'mean' })]);
  await pressSample(studio, 'A clear comparison');
  await expect
    .element(studio.getByRole('button', { name: /^Two countries,.* document menu$/ }))
    .toBeVisible();
  await importData(studio, JSON.stringify(backup));
  await expect.element(renamed).toBeVisible();
  await showData(studio, 'Prepared data');
  await expectPrepared(studio, 'North 10', 'South 30');
});

test('the prepared table aligns sparse rows under the matching columns', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, SPARSE_TABLE);
  await showData(studio, 'Prepared data');
  await expect.poll(() => preparedColumns(studio)).toEqual(['name', 'value', 'note']);
  await expectPrepared(studio, 'A 0.2 —', 'A 0.3 estimate', 'B — missing');
});

test('counts discard percentage formatting and keep the table reading settings', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, SPARSE_TABLE);
  await summarize(studio, 'Count of rows', 'name');
  await goToTab(studio, 'Refine');
  await expect.element(select(studio, 'Rows per page')).toHaveTextContent('25');
  await expect.element(select(studio, 'Phone layout')).toHaveTextContent('Cards');
  await expect
    .element(preview(studio).getByText('Row count', { exact: true }).first())
    .toBeVisible();
  await expect.element(preview(studio)).not.toMatchTextContent('%');
});

test('restoring after a count recovers the original columns and percentage format', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, SPARSE_TABLE);
  await summarize(studio, 'Count of rows', 'name');
  await recipe(studio).getByRole('button', { name: 'Restore all source rows' }).click();
  const backup = await downloadProject(studio);
  expect(backup.spec.columns).toHaveLength(2);
  expect(backup.spec.columns[1].format).toBe('.1%');
});

test('starting a new document clears its unfinished recipe choices', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await choose(studio, 'Filter field', 'company', recipe(studio));
  await importData(studio, 'region,value\nNew,10');
  await expect.element(select(recipe(studio), 'Filter field')).toHaveTextContent('All rows');
  await expect.element(select(recipe(studio), 'Keep value')).not.toBeInTheDocument();
});

test('a draft summary that drops a derive input blocks apply', async () => {
  const base = newProject(
    tableSpec([
      { region: 'North', value: 2 },
      { region: 'North', value: 3 },
    ]),
  );
  const project = prepareProject(base, [
    {
      id: 'derive',
      owner: 'data',
      kind: 'derive',
      transform: { calculate: { op: '+', field: 'value', value: 1 }, as: 'adjusted' },
    },
  ]);
  const studio = await renderStudio({ hash: '#/data', project });
  await choose(studio, 'Summary', 'Count of rows', recipe(studio));
  await groupBy(studio, 'region');
  await expect.element(applyButton(studio)).toBeDisabled();
  await expect
    .element(
      recipe(studio).getByText(
        'value is missing. Derived steps read only columns that exist at their place in the recipe.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(
    recipeSteps(studio)
      .getByRole('listitem')
      .elements()
      .map((item) => (item.textContent ?? '').replace('Move upMove downRemove', '')),
  ).toEqual(['Derived: adjusted = value + 1']);
});
