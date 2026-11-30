import type { ChartSpec } from '@opendata-ai/openchart-core';
import { newProject } from '@openstudio/core/project';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from 'vitest';
import { captureProjectDownloadBytes } from '../../test/document-menu';
import { renderStudio } from '../../test/studio';

const chart: ChartSpec = {
  mark: 'bar',
  animation: false,
  chrome: { title: 'Rates' },
  data: [
    { Year: '2023', Rate: 2, Region: 'North', Secret: 'private' },
    { Year: '2025', Rate: 4, Region: 'South', Secret: 'private' },
  ],
  fields: {
    Year: { type: 'text' },
    Rate: { type: 'number' },
    Region: { type: 'text' },
    Secret: { type: 'text' },
  },
  encoding: {
    x: { field: 'Year', type: 'ordinal' },
    y: { field: 'Rate', type: 'quantitative' },
    color: { field: 'Region', type: 'nominal' },
  },
};

test('Get the data selects shipped columns, keeps one selected, and turns off', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  const embed = studio.getByRole('group', { name: 'Embed', exact: true });
  const toggle = embed.getByRole('switch', { name: 'Get the data' });
  const list = embed.getByRole('group', { name: 'Columns readers can download' });
  await expect.element(toggle).not.toBeChecked();
  await expect.element(list).not.toBeInTheDocument();
  await embed.getByText('Get the data', { exact: true }).click();
  await expect.element(toggle).toBeChecked();
  expect(
    list
      .getByRole('checkbox')
      .elements()
      .map((el) => el.closest('label')?.textContent),
  ).toEqual(['Year', 'Rate', 'Region']);
  for (const name of ['Year', 'Rate', 'Region'])
    await expect.element(list.getByRole('checkbox', { name })).toBeChecked();
  await list.getByText('Region', { exact: true }).click();
  await expect.element(list.getByRole('checkbox', { name: 'Region' })).not.toBeChecked();
  await list.getByText('Rate', { exact: true }).click();
  await expect.element(list.getByRole('checkbox', { name: 'Rate' })).not.toBeChecked();
  await expect.element(list.getByRole('checkbox', { name: 'Year' })).toBeDisabled();
  await expect
    .element(embed.getByText('Choose at least one column, or turn off Get the data.'))
    .toBeVisible();
  await embed.getByText('Get the data', { exact: true }).click();
  await expect.element(toggle).not.toBeChecked();
  await expect.element(list).not.toBeInTheDocument();
  await embed.getByText('Get the data', { exact: true }).click();
  for (const name of ['Year', 'Rate', 'Region'])
    await expect.element(list.getByRole('checkbox', { name })).toBeChecked();
});

test('The embed download contains only the two selected CSV columns', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  const embed = studio.getByRole('group', { name: 'Embed', exact: true });
  await embed.getByText('Get the data', { exact: true }).click();
  const list = embed.getByRole('group', { name: 'Columns readers can download' });
  await list.getByText('Region', { exact: true }).click();
  const downloads = captureProjectDownloadBytes();
  await embed.getByRole('button', { name: 'Download embed' }).click();
  await expect.poll(() => downloads.map(({ name }) => name)).toEqual(['rates.zip']);
  const files = unzipSync(await downloads[0].bytes);
  expect(strFromU8(files['rates/data.csv'])).toBe('Year,Rate\n2023,2\n2025,4');
});
