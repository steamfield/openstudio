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
  preview,
  recipe,
  type Studio,
  SUMMARY_ROWS,
  select,
  showData,
  summarize,
} from '../../test/data-step';
import { renderStudio } from '../../test/studio';

const REGIONS = 'region,year,value\nNorth,2024,10\nNorth,2025,30\nSouth,2024,20';
const SPARSE_TABLE = JSON.stringify({
  type: 'table',
  data: [
    { name: 'A', value: 0.2 },
    { value: 0.3, name: 'A', note: 'estimate' },
    { name: 'B', note: 'missing' },
  ],
  fields: { value: { type: 'number', unit: '%', representation: 'proportion' } },
  columns: [{ key: 'name' }, { key: 'value', format: '.1%' }],
  pagination: true,
});

function preparedTable(studio: Studio) {
  return studio.getByRole('region', { name: 'Data', exact: true }).getByRole('table');
}

async function expectPrepared(studio: Studio, ...rows: string[]) {
  const renderedRows = preparedTable(studio).getByRole('row');
  await expect
    .element(studio.getByText(`${rows.length} prepared rows. Edit Source data to change values.`))
    .toBeVisible();
  await expect.poll(() => renderedRows.elements().length).toBe(rows.length + 1);
  for (const [index, text] of rows.entries()) {
    await expect.element(renderedRows.nth(index + 1)).toHaveAccessibleName(text);
  }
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

test('the CSV buttons download all source rows and only the plotted rows, respectively', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, REGIONS);
  await filterTo(studio, 'South');
  await showData(studio, 'Source data');
  const [north2024, north2025, south2024] = (await downloadProject(studio)).source;

  const source = await downloadText(
    () => studio.getByRole('button', { name: 'Download source CSV' }).click(),
    'source.csv',
  );
  const plotted = await downloadText(
    () => studio.getByRole('button', { name: 'Download plotted CSV' }).click(),
    'plotted.csv',
  );
  expect(source).toBe(
    [
      '_rowId,region,year,value',
      `${north2024._rowId},North,2024,10`,
      `${north2025._rowId},North,2025,30`,
      `${south2024._rowId},South,2024,20`,
    ].join('\n'),
  );
  expect(plotted).toBe(`_rowId,region,year,value\n${south2024._rowId},South,2024,20`);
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
  await studio.getByRole('button', { name: 'A clear comparison', exact: true }).click();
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
  await expect
    .element(preparedTable(studio).getByRole('row').first())
    .toHaveAccessibleName('name value note');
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
