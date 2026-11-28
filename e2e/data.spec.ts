import { expect, type Page, test } from '@playwright/test';
import {
  cell,
  chooseSample,
  downloadCsv,
  editCell,
  gridRange,
  importData,
  nextRows,
  preparedRows,
  previousRows,
  recipe,
  showPreparedData,
  showSourceData,
} from './support/data';
import { choose, chosen } from './support/fixtures';
import { downloadProject } from './support/documentMenu';
import { goToStep, openEditor, paper } from './support/shell';

const REGIONS = 'region,year,value\nNorth,2024,10\nNorth,2025,30\nSouth,2024,20';

function groupBy(page: Page, field: string) {
  return recipe(page)
    .getByRole('group', { name: 'Group by', exact: true })
    .getByText(field, { exact: true });
}

function applyButton(page: Page) {
  return recipe(page).getByRole('button', { name: 'Apply preparation', exact: true });
}

test.beforeEach(async ({ page }) => {
  await openEditor(page);
});

test('data: a cell edit and a field type change update the chart, and an invalid value is announced', async ({
  page,
}) => {
  await importData(page, 'country,value,code\nJapan,84.7,001\nBrazil,75.8,002', { mode: 'new' });
  await editCell(page, 'value', 1, '90.5');
  await expect(paper(page)).toContainText('90.5');
  await choose(page, 'Type of code', 'Number');
  await expect(cell(page, 'code', 1)).toHaveValue('1');
  await editCell(page, 'value', 2, 'not a number');
  await expect(page.getByRole('region', { name: 'Data editor' }).getByRole('alert')).toBeVisible();
  const project = await downloadProject(page);
  expect(project.source.map((row: { value: number }) => row.value)).toEqual([90.5, 75.8]);
});

test('data: the grid pages through rows with Previous and Next', async ({ page }) => {
  await goToStep(page, 'Data');
  await expect(gridRange(page)).toHaveText('1–20 of 30');
  await nextRows(page);
  await expect(gridRange(page)).toHaveText('21–30 of 30');
  await previousRows(page);
  await expect(gridRange(page)).toHaveText('1–20 of 30');
});

test('data: the recipe filters and summarizes, and Restore brings back every source row', async ({
  page,
}) => {
  await importData(page, REGIONS, { mode: 'new' });
  await choose(recipe(page), 'Filter field', 'region');
  await choose(recipe(page), 'Keep value', 'North');
  await applyButton(page).click();
  await showPreparedData(page);
  await expect(preparedRows(page)).toHaveCount(2);
  await choose(recipe(page), 'Summary', 'Sum');
  await choose(recipe(page), 'Summarize field', 'value');
  await groupBy(page, 'region').click();
  await applyButton(page).click();
  await expect(preparedRows(page)).toHaveText(['North40']);
  await recipe(page).getByRole('button', { name: 'Restore all source rows', exact: true }).click();
  await expect(preparedRows(page)).toHaveCount(3);
  expect((await downloadProject(page)).recipe).toEqual([]);
});

test('data: Apply preparation waits for a grouping field', async ({ page }) => {
  await importData(page, REGIONS, { mode: 'new' });
  await choose(recipe(page), 'Summary', 'Mean');
  await expect(applyButton(page)).toBeDisabled();
  await expect(recipe(page)).toContainText('Choose at least one grouping field.');
  await groupBy(page, 'region').click();
  await expect(applyButton(page)).toBeEnabled();
});

test('data: samples are tiles and the current one is pressed', async ({ page }) => {
  await goToStep(page, 'Data');
  const first = page.getByRole('button', { name: 'Change over time', exact: true });
  const second = page.getByRole('button', { name: 'A clear comparison', exact: true });
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(second).toHaveAttribute('aria-pressed', 'false');
  await chooseSample(page, 'A clear comparison');
  // Choosing a sample moves on to Visualize, so come back to read the tiles.
  await goToStep(page, 'Data');
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(first).toHaveAttribute('aria-pressed', 'false');
});

test('data: source and plotted CSV downloads hold their rows', async ({ page }) => {
  await importData(page, REGIONS, { mode: 'new' });
  await choose(recipe(page), 'Filter field', 'region');
  await choose(recipe(page), 'Keep value', 'South');
  await applyButton(page).click();
  await showSourceData(page);
  const source = (await downloadCsv(page, 'source')).trim().split('\n');
  expect(source).toHaveLength(4);
  const plotted = (await downloadCsv(page, 'plotted')).trim().split('\n');
  expect(plotted).toHaveLength(2);
  expect(plotted[1]).toContain('South');
});

test('data: a filter can show a Columns summary value and restore keeps the managed summary', async ({
  page,
}) => {
  await importData(page, REGIONS, { mode: 'new' });
  await choose(recipe(page), 'Summary', 'Count of rows');
  await groupBy(page, 'region').click();
  await applyButton(page).click();
  const project = await downloadProject(page);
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
  await importData(page, JSON.stringify(project), { mode: 'new' });
  await showPreparedData(page);
  await expect(preparedRows(page)).toHaveText(['North2']);
  expect(await chosen(recipe(page), 'Filter field')).toBe('Row count');
  expect(await chosen(recipe(page), 'Keep value')).toBe('2');
  await recipe(page).getByRole('button', { name: 'Clear Data preparation', exact: true }).click();
  await expect(preparedRows(page)).toHaveText(['North2', 'South1']);
  await expect(page.getByRole('button', { name: 'Recipe Managed in Columns' })).toBeVisible();
});
