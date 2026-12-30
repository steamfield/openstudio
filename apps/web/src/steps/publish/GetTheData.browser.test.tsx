import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { EmbedManifest } from '@openstudio/core/embed-folder';
import { newProject } from '@openstudio/core/project';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from 'vitest';
import { embedAssetURL } from '../../editor/commands/embed-download';
import { choose, columnButton, goToTab, importData, openPublishedData } from '../../test/data-step';
import { captureProjectDownloadBytes, RENDERED_DOWNLOAD } from '../../test/document-menu';
import { renderStudio } from '../../test/studio';
import { values } from '../../test/values-picker';
import { goToStep } from '../../test/visualize-step';
import { generatedChart } from '../steps.test-support';

const chart: ChartSpec = generatedChart('grouped-column', {
  table: dataTable(
    [
      { Year: '2023', Rate: 2, Region: 'North', Secret: 'private' },
      { Year: '2025', Rate: 4, Region: 'South', Secret: 'private' },
    ],
    { roles: { labels: ['Year'], values: ['Rate'], groupBy: ['Region'] } },
  ),
  refine: 0,
  title: 'Rates',
  edits: [{ name: 'layout.setMotion', input: { choice: 'off' } }],
});

test('Get the data selects shipped columns, keeps one selected, and turns off', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const embed = studio.getByRole('group', { name: 'Embed', exact: true });
  const toggle = embed.getByRole('switch', { name: 'Get the data' });
  const list = embed.getByRole('group', { name: 'Columns readers can download' });
  await expect.element(toggle).not.toBeChecked();
  await expect.element(list).not.toBeInTheDocument();
  await embed.getByText('Get the data', { exact: true }).click();
  await expect.element(toggle).toBeChecked();
  const boxes = list.getByRole('checkbox');
  await expect.element(boxes).toHaveLength(4);
  for (const [index, name] of ['Year', 'Rate', 'Region', 'Secret'].entries())
    await expect.element(boxes.nth(index)).toHaveAccessibleName(name);
  for (const name of ['Year', 'Rate', 'Region'])
    await expect.element(list.getByRole('checkbox', { name })).toBeChecked();
  await expect.element(list.getByRole('checkbox', { name: 'Secret' })).not.toBeChecked();
  const reason = list.getByText('Choose at least one column, or turn off Get the data.');
  await expect.element(reason).not.toBeInTheDocument();
  await list.getByText('Region', { exact: true }).click();
  await expect.element(list.getByRole('checkbox', { name: 'Region' })).not.toBeChecked();
  await list.getByText('Rate', { exact: true }).click();
  await expect.element(list.getByRole('checkbox', { name: 'Rate' })).not.toBeChecked();
  await expect.element(list.getByRole('checkbox', { name: 'Year' })).toBeDisabled();
  await expect.element(reason).toBeVisible();
  await expect
    .element(list)
    .toHaveAccessibleDescription('Choose at least one column, or turn off Get the data.');
  for (const name of ['Rate', 'Region', 'Secret'])
    await expect.element(list.getByRole('checkbox', { name })).toBeEnabled();
  await list.getByText('Region', { exact: true }).click();
  await expect.element(reason).not.toBeInTheDocument();
  await expect.element(list.getByRole('checkbox', { name: 'Year' })).toBeEnabled();
  await embed.getByText('Get the data', { exact: true }).click();
  await expect.element(toggle).not.toBeChecked();
  await expect.element(list).not.toBeInTheDocument();
  await embed.getByText('Get the data', { exact: true }).click();
  for (const name of ['Year', 'Rate', 'Region'])
    await expect.element(list.getByRole('checkbox', { name })).toBeChecked();
});

test('The embed download contains only the two selected CSV columns', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const embed = studio.getByRole('group', { name: 'Embed', exact: true });
  await embed.getByText('Get the data', { exact: true }).click();
  const list = embed.getByRole('group', { name: 'Columns readers can download' });
  await list.getByText('Region', { exact: true }).click();
  const downloads = captureProjectDownloadBytes();
  await embed.getByRole('button', { name: 'Download embed' }).click();
  await expect
    .poll(() => downloads.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates.zip']);
  const files = unzipSync(await downloads[0].bytes);
  expect(strFromU8(files['rates/data.csv'])).toBe('Year,Rate\n2023,2\n2025,4');
  await embed.getByText('Get the data', { exact: true }).click();
  await embed.getByRole('button', { name: 'Download embed' }).click();
  await expect
    .poll(() => downloads.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates.zip', 'rates.zip']);
  const offFiles = unzipSync(await downloads[1].bytes);
  const manifest: EmbedManifest = await (await fetch(embedAssetURL('files.json'))).json();
  expect(Object.keys(offFiles).sort()).toEqual(
    [
      'index.html',
      ...manifest.files.filter((file) => !file.sequenceOnly).map(({ path }) => path),
      'fonts/fonts.css',
      'fonts/font-1.woff2',
      'fonts/font-2.woff2',
      'fallback.png',
    ]
      .map((path) => `rates/${path}`)
      .sort(),
  );
});

test('Offering a column survives removing it from the chart', async () => {
  const studio = await renderStudio({
    hash: '#/publish',
    project: newProject(
      generatedChart('line', {
        table: dataTable(chart.data, {
          roles: { labels: ['Year'], values: ['Rate'], groupBy: ['Region'] },
        }),
        title: 'Rates',
        refine: 0,
      }),
    ),
  });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await studio
    .getByRole('group', { name: 'Embed', exact: true })
    .getByText('Get the data', { exact: true })
    .click();
  await goToStep(studio, 'Visualize');
  await goToTab(studio, 'Chart type');
  await choose(studio, 'Group by', 'None');
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const list = studio.getByRole('group', { name: 'Columns readers can download' });
  const boxes = list.getByRole('checkbox');
  await expect.element(boxes).toHaveLength(4);
  for (const [index, name] of ['Year', 'Rate', 'Region', 'Secret'].entries())
    await expect.element(boxes.nth(index)).toHaveAccessibleName(name);
  for (const name of ['Year', 'Rate', 'Region'])
    await expect.element(list.getByRole('checkbox', { name })).toBeChecked();
  await expect.element(list.getByRole('checkbox', { name: 'Secret' })).not.toBeChecked();
  await openPublishedData(studio);
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Published data' })
        .getByText(
          'What leaves with the chart: the Year and Rate columns, 2 rows. The Secret column stays in this project. Get the data also offers the Region column.',
          { exact: true },
        ),
    )
    .toBeVisible();
  await studio.getByRole('link', { name: /^Publish/ }).click();
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const downloads = captureProjectDownloadBytes();
  await studio.getByRole('button', { name: 'Download embed' }).click();
  await expect
    .poll(() => downloads.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates.zip']);
  expect(strFromU8(unzipSync(await downloads[0].bytes)['rates/data.csv'])).toBe(
    'Year,Rate,Region\n2023,2,North\n2025,4,South',
  );
  await list.getByText('Year', { exact: true }).click();
  await list.getByText('Rate', { exact: true }).click();
  await expect.element(list.getByRole('checkbox', { name: 'Region' })).toBeDisabled();
  await expect.element(list.getByRole('checkbox', { name: 'Year' })).toBeEnabled();
});

test('A long column name truncates without scrolling the Publish aside', async () => {
  const name = 'A very long column name '.repeat(4).slice(0, 85);
  const project = newProject({
    ...chart,
    data: chart.data.map((row) => ({ ...row, [name]: 'long' })),
  });
  const studio = await renderStudio({ hash: '#/publish', project });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const aside = studio.getByRole('complementary', { name: 'Publish', exact: true });
  await aside.getByText('Get the data', { exact: true }).click();
  const label = await aside.getByText(name, { exact: true }).findElement();
  expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
  const panel = await aside.findElement();
  expect(panel.scrollWidth).toBe(panel.clientWidth);
});

test('The switch explains how to enable it when no columns are shipped', async () => {
  const project = { ...newProject(chart), published: { columns: [] } };
  const studio = await renderStudio({ hash: '#/publish', project });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const embed = studio.getByRole('group', { name: 'Embed', exact: true });
  const toggle = embed.getByRole('switch', { name: 'Get the data' });
  const reason =
    'Choose fields for the chart in Visualize, or import a project that publishes columns.';
  await expect.element(toggle).toBeDisabled();
  await expect.element(embed.getByText(reason, { exact: true })).toBeVisible();
  await expect.element(toggle).toHaveAccessibleDescription(reason);
});

test('Deleting the only offered column turns the switch off and removes CSV from the folder', async () => {
  const studio = await renderStudio({
    hash: '#/publish',
    project: {
      ...newProject(chart),
      published: { columns: 'chart', getTheData: ['Secret'] },
    },
  });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const embed = studio.getByRole('group', { name: 'Embed', exact: true });
  await expect.element(embed.getByRole('switch', { name: 'Get the data' })).toBeChecked();
  await goToStep(studio, 'Data');
  await columnButton(studio.getByRole('region', { name: 'Data editor' }), 'Secret').click();
  await studio.getByRole('menuitem', { name: /^Delete/ }).click();
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await expect.element(embed.getByRole('switch', { name: 'Get the data' })).not.toBeChecked();
  await expect
    .element(embed.getByRole('group', { name: 'Columns readers can download' }))
    .not.toBeInTheDocument();
  const downloads = captureProjectDownloadBytes();
  await embed.getByRole('button', { name: 'Download embed' }).click();
  await expect
    .poll(() => downloads.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates.zip']);
  const files = unzipSync(await downloads[0].bytes);
  const manifest: EmbedManifest = await (await fetch(embedAssetURL('files.json'))).json();
  expect(Object.keys(files).sort()).toEqual(
    [
      'index.html',
      ...manifest.files.filter((file) => !file.sequenceOnly).map(({ path }) => path),
      'fonts/fonts.css',
      'fonts/font-1.woff2',
      'fonts/font-2.woff2',
      'fallback.png',
    ]
      .map((path) => `rates/${path}`)
      .sort(),
  );
});

test('A configured download with no remaining columns can be repaired, undone or turned off', async () => {
  const studio = await renderStudio({
    hash: '#/publish',
    project: { ...newProject(chart), published: { columns: 'chart', getTheData: ['Former'] } },
  });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const toggle = studio.getByRole('switch', { name: 'Get the data' });
  const empty = studio.getByText(
    'No selected columns are available. Choose a column or turn off Get the data.',
    { exact: true },
  );
  await expect.element(toggle).toBeChecked();
  await expect.element(empty).toBeVisible();
  await studio
    .getByRole('group', { name: 'Columns readers can download' })
    .getByText('Year', { exact: true })
    .click();
  const offer = studio.getByText('Get the data offers the Year column, 2 rows.', { exact: true });
  await expect.element(offer).toBeVisible();
  await expect.element(empty).not.toBeInTheDocument();
  const files = captureProjectDownloadBytes();
  await studio.getByRole('button', { name: 'Download embed' }).click();
  await expect.poll(() => files.map((file) => file.name), RENDERED_DOWNLOAD).toEqual(['rates.zip']);
  expect(strFromU8(unzipSync(await files[0].bytes)['rates/data.csv'])).toBe('Year\n2023\n2025');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(empty).toBeVisible();
  await expect.element(offer).not.toBeInTheDocument();
  await studio
    .getByRole('group', { name: 'Embed', exact: true })
    .getByText('Get the data', { exact: true })
    .click();
  await expect.element(toggle).not.toBeChecked();
  await expect.element(empty).not.toBeInTheDocument();
});

test('folded values are disclosed alongside the actual reader CSV, while unused notes stay private', async () => {
  const studio = await renderStudio();
  await importData(
    studio,
    'Year,Bus,Rail,Bike,Note\n2023-01-01,20,30,40,one\n2024-01-01,21,31,41,two',
  );
  await goToTab(studio, 'Chart type');
  await values(studio).click();
  for (const name of ['Rail', 'Bike'])
    await studio
      .getByRole('listbox', { name: 'Values' })
      .getByRole('option', { name, exact: true })
      .click();
  await studio.userEvent.keyboard('{Escape}');
  await goToStep(studio, 'Data');
  await columnButton(studio, 'Note').click();
  await studio.getByRole('menuitem', { name: /^Hide/ }).click();
  await openPublishedData(studio);
  const scope = studio.getByRole('group', { name: 'Published data' });
  await expect
    .element(scope)
    .toHaveTextContent(
      'What leaves with the chart: the Year, Series and Value columns, 6 rows. Value includes values from Bus, Rail and Bike. The Note column stays in this project.Download data',
    );
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Embed' }).click();
  const embed = studio.getByRole('group', { name: 'Embed', exact: true });
  await expect
    .element(
      embed.getByText('In the embed, Value includes values from Bus, Rail and Bike.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await embed.getByText('Get the data', { exact: true }).click();
  await expect
    .element(
      embed.getByText(
        'Get the data offers the Year, Series and Value columns, 6 rows. Value includes values from Bus, Rail and Bike.',
        { exact: true },
      ),
    )
    .toBeVisible();
  const downloads = captureProjectDownloadBytes();
  await embed.getByRole('button', { name: 'Download embed' }).click();
  await expect.poll(() => downloads.length, RENDERED_DOWNLOAD).toBe(1);
  const zip = unzipSync(await downloads[0].bytes);
  const csv = Object.keys(zip).find((path) => path.endsWith('/data.csv'))!;
  expect(strFromU8(zip[csv])).toBe(
    'Year,Series,Value\n2023-01-01,Bus,20\n2023-01-01,Rail,30\n2023-01-01,Bike,40\n2024-01-01,Bus,21\n2024-01-01,Rail,31\n2024-01-01,Bike,41',
  );
  await embed
    .getByRole('group', { name: 'Columns readers can download' })
    .getByText('Value', { exact: true })
    .click();
  await expect
    .element(embed.getByText(/^Get the data offers/))
    .toMatchTextContent(/^Get the data offers the Year and Series columns, 6 rows\.$/);
});
