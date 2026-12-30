import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
/** Named undo steps for gallery, Columns and suggestion changes. */

import { newProject } from '@openstudio/core/project';
import { rates } from '@openstudio/core/test/fixtures/phase-3-projects';
import { expect, test } from 'vitest';
import { downloadProject, goToTab, importData } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, select } from '../../../test/visualize-step';

test('choosing Line from the gallery leaves a named undo step', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/chart-type',
    project: chartProject('area', {
      table: dataTable(rates.data, {
        roles: { labels: ['Year'], values: ['Rate'], groupBy: ['Company'] },
      }),
      title: 'Rates by year',
      byline: 'Riley',
      refine: 0,
    }),
  });
  const gallery = studio.getByRole('grid', { name: 'Lines and areas', exact: true });
  const line = gallery.getByRole('row', { name: 'Line', exact: true });
  await line.click();
  await expect.element(line).toHaveAttribute('aria-selected', 'true');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Line');
  await undo.click();
  await expect
    .element(gallery.getByRole('row', { name: 'Area', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
});

test('changing Values leaves a named undo step and restores the earlier encoding', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type', project: newProject(rates) });
  const before = await readDocument(studio);
  await select(studio, /\bValues$/, 'Revenue');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Show Revenue as values');
  expect(await readDocument(studio)).toMatchObject({ encoding: { y: { field: 'Revenue' } } });
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
});

test('pressing a suggestion applies the selected Columns with its undo label and moves In use', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type', project: newProject(rates) });
  await select(studio, /\bValues$/, 'Revenue');
  const before = await readDocument(studio);
  const suggestions = studio.getByRole('grid', { name: 'Suggested for your data', exact: true });
  const line = suggestions.getByRole('row', { name: 'Line', exact: true });
  const area = suggestions.getByRole('row', { name: 'Area', exact: true });
  await expect.element(line.getByText('In use', { exact: true })).toBeVisible();
  await area.click();
  await expect.element(area.getByText('In use', { exact: true })).toBeVisible();
  await expect.element(line.getByText('In use', { exact: true })).not.toBeInTheDocument();
  await expect.element(suggestions.getByText('In use', { exact: true })).toHaveLength(1);
  await expect
    .element(
      studio
        .getByRole('grid', { name: 'Lines and areas', exact: true })
        .getByRole('row', { name: 'Area', exact: true }),
    )
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Area chart showing/ }))
    .toBeVisible();
  const after = await readDocument(studio);
  expect(after).toMatchObject({
    mark: 'area',
    encoding: { x: { field: 'Year' }, y: { field: 'Revenue' }, color: { field: 'Company' } },
  });
  expect(after.chrome).toEqual(before.chrome);
  expect(after.data).toEqual(before.data);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Area');
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(line.getByText('In use', { exact: true })).toBeVisible();
});

test('choosing the type already In use records no undo step', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type' });
  const before = await readDocument(studio);
  await studio
    .getByRole('grid', { name: 'Suggested for your data', exact: true })
    .getByRole('row', { name: 'Line', exact: true })
    .click();
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('pressing a narrowed suggestion uses the selected Values, keeps chrome and leaves its named undo step', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type' });
  await importData(studio, JSON.stringify(rates));
  await goToTab(studio, 'Chart type');
  await select(studio, /What do you want to show\?$/, 'Comparison');
  await select(studio, /\bValues$/, 'Revenue');
  const before = await readDocument(studio);
  await studio
    .getByRole('grid', { name: 'Suggested for your data', exact: true })
    .getByRole('row', { name: 'Column', exact: true })
    .click();
  const after = await readDocument(studio);
  expect(after).toMatchObject({
    mark: 'bar',
    encoding: { x: { field: 'Year' }, y: { field: 'Revenue' } },
  });
  expect(after.chrome).toEqual(before.chrome);
  expect(after.data).toEqual(before.data);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Column');
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
});

test('a refused pick on the tab shows the three buttons and Sum applies the summary and the pick as one step', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type' });
  const before = await downloadProject(studio);
  await studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Bar', exact: true })
    .click();
  const alert = studio.getByRole('tabpanel').getByRole('alert');
  await expect
    .element(
      alert.getByText('6 categories repeat. Sum them, average them, or show a table.', {
        exact: true,
      }),
    )
    .toBeVisible();
  const buttons = alert.getByRole('button');
  await expect.element(buttons).toHaveLength(3);
  for (const [index, name] of ['Sum', 'Average', 'Show a table'].entries())
    await expect.element(buttons.nth(index)).toHaveAccessibleName(name);
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await alert.getByRole('button', { name: 'Sum', exact: true }).click();
  await expect.element(alert).not.toBeInTheDocument();
  const after = await downloadProject(studio);
  expect(after.chartType).toBe('bar');
  expect(after.source).toEqual(before.source);
  expect(after.spec.chrome).toEqual(before.spec.chrome);
  expect(
    after.spec.data.map(({ year, revenue }: { year: string; revenue: number }) => ({
      year,
      revenue,
    })),
  ).toEqual([
    { year: '2019-01-01', revenue: 915 },
    { year: '2020-01-01', revenue: 1103 },
    { year: '2021-01-01', revenue: 1408 },
    { year: '2022-01-01', revenue: 1505 },
    { year: '2023-01-01', revenue: 1631 },
    { year: '2024-01-01', revenue: 1810 },
  ]);
  expect(after.recipe.map(({ id: _id, ...step }: { id: string }) => step)).toEqual([
    { owner: 'data', kind: 'summarize', groupby: ['year'], field: 'revenue', op: 'sum' },
  ]);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Sum repeated categories');
  await undo.click();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(undo).toBeDisabled();
});

test('a non-repeats refusal offers no repeat fixes', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type' });
  await importData(studio, 'Year,Value\n2023-01-01,10\n2024-01-01,20');
  await goToTab(studio, 'Chart type');
  const before = await readDocument(studio);
  const small = studio.getByRole('switch', { name: 'Small multiples', exact: true });
  (await small.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  const alert = studio.getByRole('tabpanel').getByRole('alert');
  await expect
    .element(alert)
    .toHaveTextContent('Choose a Group by column or several Values first.');
  for (const name of ['Sum', 'Average', 'Show a table'])
    await expect.element(studio.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
  expect(await readDocument(studio)).toEqual(before);
});

test('a spare date does not suggest connecting regions', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/chart-type',
    project: chartProject('bar', {
      table: dataTable(
        [
          { Region: 'North', Sales: 80, Day: '2024-01-01' },
          { Region: 'South', Sales: 100, Day: '2024-02-01' },
        ],
        { roles: { labels: ['Region'], values: ['Sales'] } },
      ),
      refine: 0,
    }),
  });
  const suggestions = studio.getByRole('grid', { name: 'Suggested for your data' });
  const names = () =>
    suggestions
      .getByRole('row')
      .elements()
      .map((row) => row.textContent);
  await expect.poll(names).toEqual(['BarIn use', 'Column', 'Donut']);
  await select(studio, /What do you want to show\?$/, 'Change over time');
  await expect.poll(names).toEqual(['Column']);
});
