/** Source validation, recipe ownership and JSON edits through the rendered editor. */

import { newProject, prepareProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { expect, test } from 'vitest';
import {
  applyButton,
  choose,
  documentAction,
  downloadProject,
  goToStep,
  importData,
  importTable,
  preparedRows,
  recipe,
  type Studio,
  showData,
} from '../../test/data-step';
import { captureProjectDownload, RENDERED_DOWNLOAD } from '../../test/document-menu';
import { cell, editCell, expectCell } from '../../test/grid';
import { pressChoice } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';

const regionalData = newProject({
  type: 'table',
  columns: [{ key: 'region' }, { key: 'value' }],
  data: [
    { region: 'North', value: 10 },
    { region: 'South', value: 20 },
  ],
  chrome: { title: 'Regional data' },
});
const northFilter = {
  id: 'north',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'region', op: 'equals', value: 'North' }],
} satisfies RecipeStep;

test('JSON refuses interval metadata that would make a filtered project unreadable', async () => {
  const start = newProject({
    ...regionalData.spec,
    data: [
      { region: 'North', value: 10, lower: 9, upper: 11 },
      { region: 'South', value: 20, lower: 22, upper: 21 },
    ],
  });
  const project = prepareProject(start, [northFilter]);
  const studio = await renderStudio({ project });
  await documentAction(studio, 'View JSON');
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document' });
  const editor = dialog.getByRole('textbox', { name: 'JSON spec' });
  const edited = JSON.stringify({
    ...project.spec,
    fields: { value: { type: 'number', interval: { lower: 'lower', upper: 'upper' } } },
  });
  await editor.fill(edited);
  await dialog.getByRole('button', { name: 'Apply document' }).click();
  await expect
    .element(dialog.getByText('The project field metadata is invalid.', { exact: true }))
    .toBeVisible();
  await expect.element(editor).toHaveValue(edited);
});

test.each([
  { recipeActive: 'with', steps: [northFilter] },
  { recipeActive: 'without', steps: [] },
])('JSON accepts reordered row keys $recipeActive a recipe', async ({ steps }) => {
  const project = prepareProject(regionalData, steps);
  const studio = await renderStudio({ project });
  await documentAction(studio, 'View JSON');
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document' });
  await dialog.getByRole('textbox', { name: 'JSON spec' }).fill(
    JSON.stringify({
      ...project.spec,
      data: project.spec.data.map(({ region, value }) => ({ value, region })),
      chrome: { title: 'Regional totals' },
    }),
  );
  await dialog.getByRole('button', { name: 'Apply document' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('link', { name: 'Visualize', exact: true }))
    .toHaveAttribute('aria-current', 'step');
  await expect
    .element(studio.getByRole('button', { name: 'Regional totals, document menu', exact: true }))
    .toBeVisible();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Edit the JSON');
  await undo.click();
  await expect
    .element(studio.getByRole('button', { name: 'Regional data, document menu', exact: true }))
    .toBeVisible();
});

test('applying All rows removes only the visible filter until the author restores all rows', async () => {
  const start = newProject({
    ...regionalData.spec,
    data: [
      { region: 'North', value: 10, status: 'verified' },
      { region: 'North', value: 20, status: 'verified' },
      { region: 'South', value: 10, status: 'verified' },
    ],
  });
  const project = prepareProject(start, [
    northFilter,
    {
      ...northFilter,
      id: 'saved-filter',
      conditions: [
        { column: 'value', op: 'equals', value: '10' },
        { column: 'status', op: 'equals', value: 'verified' },
      ],
    },
  ]);
  const studio = await renderStudio({ hash: '#/data', project });
  await showData(studio, 'Prepared data');
  await expect.poll(() => preparedRows(studio)).toEqual(['North 10 verified']);
  const panel = recipe(studio);
  await choose(studio, 'Filter field', 'All rows', panel);
  await applyButton(studio).click();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Remove the filter');
  await expect.poll(() => preparedRows(studio)).toEqual(['North 10 verified', 'South 10 verified']);

  await panel.getByRole('button', { name: 'Restore all source rows', exact: true }).click();
  await expect.element(undo).toHaveAccessibleDescription('Restore all source rows');
  await expect
    .poll(() => preparedRows(studio))
    .toEqual(['North 10 verified', 'North 20 verified', 'South 10 verified']);
});

async function sourceValues(studio: Studio, column: string): Promise<unknown[]> {
  const project = await downloadProject(studio);
  return project.source.map((row: Record<string, unknown>) => row[column]);
}

test('a value typed in a decimal-comma column is read in that format and shown as written', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Region;Rate\nNorth;2.000,5\nSouth;3,25');
  await expectCell(studio, 'Rate', 1, '2.000,5');
  await editCell(studio, 'Rate', 1, '1.234,5');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Edit Rate, row 1');
  await expectCell(studio, 'Rate', 1, '1.234,5');
  expect(await sourceValues(studio, 'Rate')).toEqual([1234.5, 3.25]);
});

test('a value that does not read in the column format is refused with the format named', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, 'Region;Rate\nNorth;2.000,5\nSouth;3,25');
  const before = await downloadProject(studio);
  await cell(studio, 'Rate', 1).dblClick();
  const input = studio.getByRole('textbox', { name: 'Rate, row 1', exact: true });
  await input.fill('abc');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(input)
    .toHaveAccessibleDescription("“abc” isn't a number. Rate reads numbers like 1.234,5.");
  await expect.element(studio.getByRole('group', { name: 'Rate, row 1 error' })).toBeVisible();
  // A refused value never reaches the table, so no repeat fix is offered anywhere.
  for (const name of ['Sum', 'Average', 'Show a table'])
    await expect.element(studio.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Escape}');
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await goToStep(studio, 'Visualize');
  await goToStep(studio, 'Data');
  await expectCell(studio, 'Rate', 1, '2.000,5');
  expect(await sourceValues(studio, 'Rate')).toEqual([2000.5, 3.25]);
});

test('a month typed in a “Mar 2020” column is stored as that month', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Month,value\nMar 2020,1\nMay 2020,2');
  await editCell(studio, 'Month', 1, 'Apr 2020');
  await expectCell(studio, 'Month', 1, 'Apr 2020');
  expect(await sourceValues(studio, 'Month')).toEqual(['2020-04', '2020-05']);
});

for (const [fix, undoLabel, chartType] of [
  ['Average', 'Average repeated categories', 'line'],
  ['Show a table', 'Show a table', 'table'],
] as const) {
  test(`a Data cell edit that repeats a year shows the notice with the buttons; ${fix} keeps the edit in one undo step`, async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await importData(studio, 'Year,Value\n2023-01-01,10\n2024-01-01,20\n2025-01-01,40');
    const before = await downloadProject(studio);
    await editCell(studio, 'Year', 2, '2023-01-01');
    const notice = studio.getByRole('region', { name: 'Notification', exact: true });
    await expect
      .element(notice.getByRole('status').getByText('1 category repeats.', { exact: true }))
      .toBeVisible();
    await expect
      .element(
        notice
          .getByRole('status')
          .getByText('Sum them, average them, or show a table.', { exact: true }),
      )
      .toBeVisible();
    for (const name of ['Sum', 'Average', 'Show a table'])
      await expect.element(notice.getByRole('button', { name, exact: true })).toBeVisible();
    expect(await downloadProject(studio)).toEqual(before);
    await notice.getByRole('button', { name: fix, exact: true }).click();
    await expect.element(notice).not.toBeInTheDocument();
    const after = await downloadProject(studio);
    expect(after.chartType).toBe(chartType);
    expect(after.source).toEqual([
      before.source[0],
      { ...before.source[1], Year: '2023-01-01' },
      before.source[2],
    ]);
    expect(after.spec.chrome).toEqual(before.spec.chrome);
    expect(
      after.spec.data.map(({ Year, Value }: { Year: string; Value: number }) => ({ Year, Value })),
    ).toEqual(
      fix === 'Average'
        ? [
            { Year: '2023-01-01', Value: 15 },
            { Year: '2025-01-01', Value: 40 },
          ]
        : [
            { Year: '2023-01-01', Value: 10 },
            { Year: '2023-01-01', Value: 20 },
            { Year: '2025-01-01', Value: 40 },
          ],
    );
    expect(after.recipe.map(({ id: _id, ...step }: { id: string }) => step)).toEqual(
      fix === 'Average'
        ? [{ owner: 'data', kind: 'summarize', groupby: ['Year'], field: 'Value', op: 'mean' }]
        : [],
    );
    const undo = studio.getByRole('button', { name: 'Undo', exact: true });
    await expect.element(undo).toHaveAccessibleDescription(undoLabel);
    await undo.click();
    expect(await downloadProject(studio)).toEqual(before);
  });
}

test('a non-repeating year edit commits normally without offering repeat fixes', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Year,Value\n2023-01-01,10\n2024-01-01,20');
  const before = await downloadProject(studio);
  await editCell(studio, 'Year', 2, '2025-01-01');
  const after = await downloadProject(studio);
  expect(after.source).toEqual([before.source[0], { ...before.source[1], Year: '2025-01-01' }]);
  expect(after.spec.data).toEqual(after.source);
  for (const name of ['Sum', 'Average', 'Show a table'])
    await expect.element(studio.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Edit Year, row 2');
});

test('a cell edited on Data leaves the hidden chart and its SVG export at the preview width', async () => {
  const studio = await renderStudio();
  const paper = await studio
    .getByRole('region', { name: 'Chart preview', exact: true })
    .findElement();
  const viewBox = () => paper.querySelector('svg')?.getAttribute('viewBox');
  await expect.poll(viewBox).toMatch(/^0 0 768 [\d.]+$/);
  await goToStep(studio, 'Data');
  await editCell(studio, 'revenue', 1, '281');
  await expectCell(studio, 'revenue', 1, '281');
  expect(viewBox()).toMatch(/^0 0 768 [\d.]+$/);
  await goToStep(studio, 'Publish');
  await pressChoice(studio, 'Format', 'SVG');
  const files = captureProjectDownload();
  await studio
    .getByRole('group', { name: 'Image', exact: true })
    .getByRole('button', { name: 'Export image', exact: true })
    .click();
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(1);
  const svg = new DOMParser().parseFromString(await files[0].text, 'image/svg+xml');
  expect(svg.documentElement.getAttribute('viewBox')).toMatch(/^0 0 768 [\d.]+$/);
  await goToStep(studio, 'Data');
  await expectCell(studio, 'revenue', 1, '281');
});
